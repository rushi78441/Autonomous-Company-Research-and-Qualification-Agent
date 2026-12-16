"""5-node LangGraph research & qualification agent.

Workflow:
    plan_queries -> web_search -> extract_and_classify -> verify_and_guard
        --("retry")--> web_search (capped at 1 fallback search)
        --("continue")--> generate_meeting_prep -> END
"""

from __future__ import annotations

import json
import logging
import os
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from typing import Any, Literal, Optional, TypedDict, TypeVar
from urllib.parse import urlparse

from ddgs import DDGS
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_groq import ChatGroq
from langgraph.graph import END, StateGraph
from pydantic import BaseModel, SecretStr
from tavily import TavilyClient

from app.schemas import (
    Citation,
    CitedFact,
    ClassificationInfo,
    CompanyBrief,
    CompanyProfile,
    CompetitorInfo,
    DecisionMaker,
    ExtractedProfile,
    MeetingPrep,
)

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


LOW_TURNOVER_MAX_CR = 5.0
HIGH_TURNOVER_MIN_CR = 50.0

def _classify_client_probability(
    turnover_fact: CitedFact,
    turnover_cr: Optional[float],
) -> Literal["High", "Medium", "Low", "Unknown"]:
    # Anti-hallucination guard: never score without a grounded snippet & numeric value
    if turnover_fact.confidence == "Not found" or turnover_cr is None:
        return "Unknown"
    if turnover_cr < LOW_TURNOVER_MAX_CR:
        return "Low"
    if turnover_cr <= HIGH_TURNOVER_MIN_CR:
        return "Medium"
    return "High"

class LLMRateLimitError(RuntimeError):
    """Raised when free-tier LLM rate limits or timeouts persist after retry."""


class AgentState(TypedDict):
    """Shared state passed across all 5 LangGraph nodes."""

    company_input: str
    search_queries: list[str]
    raw_sources: list[dict[str, str]]
    valid_urls: set[str]
    extracted_profile: Optional[ExtractedProfile]
    retry_count: int
    final_brief: Optional[CompanyBrief]


EXTRACT_SYSTEM_PROMPT = """You are a B2B sales research analyst.
Extract a structured company classification and profile strictly from the provided live web search snippets.

STRICT RULES:
1. Classify `classification.business_model` strictly as "B2B", "B2C", "Both", or "Unknown" (use "Unknown" when evidence is missing—never "Not found" for `business_model`), using explicit pricing, product page, or client-type evidence.
2. Tag every fact with `confidence`:
   - "Verified": explicitly stated in a retrieved snippet.
   - "Inferred": logically deduced from retrieved snippets (still attach the supporting `source_url`).
   - "Not found": missing from the retrieved snippets (set `value` to "Not found" and `source_url` to null).
3. Attach a verbatim `source_url` from the Search Sources below to every Verified or Inferred claim.
4. NEVER invent contacts, decision-makers, employee counts, funding figures, turnover figures, or URLs. Return an empty `decision_makers` list if no decision-maker is publicly named in the snippets.
5. Include 2 to 3 competitors if present in the snippets; otherwise return only what is supported.
6. Extract `profile.turnover` strictly from snippets (with `source_url` and `confidence`), normalize numeric value into `profile.turnover_inr_crore` (in INR Crores, e.g., 120.0 for Rs 120 Cr or 0.5 for Rs 50 Lakh; null if unavailable), and leave `profile.client_probability` as "Unknown".
7. If turnover is a range like ₹50 Cr to ₹100 Cr, set turnover_inr_crore to the midpoint (e.g., 75.0)."""

MEETING_PREP_SYSTEM_PROMPT = """You are a senior B2B sales strategist preparing a sales representative for an upcoming discovery call.
Given the verified company profile and B2B/B2C classification below, produce tailored meeting preparation:
1. Exactly 3 discovery questions specific to the prospect's business model, revenue/pricing motion, operational scale, and buying workflow.
2. Exactly 2 likely sales objections tailored to their business model and market stage, each paired with a practical, concise suggested response."""


def _normalize_target(company_input: str) -> str:
    """Convert a company name or URL into a clean search target string."""
    cleaned = company_input.strip()
    if cleaned.startswith(("http://", "https://")):
        domain = urlparse(cleaned).netloc.replace("www.", "").strip()
        return domain or cleaned
    return cleaned


def _build_groq_llm(api_key: str, model_name: Optional[str] = None) -> ChatGroq:
    """Instantiate ChatGroq using model_name or GROQ_MODEL (default openai/gpt-oss-120b)."""
    resolved = (model_name or os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")).strip() or "openai/gpt-oss-120b"
    return ChatGroq(model=resolved, temperature=0, api_key=SecretStr(api_key))


def _build_gemini_llm(api_key: str) -> ChatGoogleGenerativeAI:
    """Instantiate ChatGoogleGenerativeAI using GEMINI_MODEL."""
    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    return ChatGoogleGenerativeAI(model=model_name, temperature=0, google_api_key=api_key)


def _get_llm() -> Any:
    """Instantiate free-tier Gemini or Groq chat model from environment variables."""
    provider = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
    google_key = os.getenv("GOOGLE_API_KEY", "").strip()
    groq_key = os.getenv("GROQ_API_KEY", "").strip()

    if groq_key and (provider == "groq" or not google_key):
        return _build_groq_llm(groq_key)
    if google_key:
        return _build_gemini_llm(google_key)

    raise RuntimeError(
        "No LLM API key configured. Set GOOGLE_API_KEY or GROQ_API_KEY in backend/.env."
    )


def _get_fallback_llm(primary: Any) -> Any:
    """Return an alternate configured LLM provider or secondary Groq model on rate limit."""
    google_key = os.getenv("GOOGLE_API_KEY", "").strip()
    groq_key = os.getenv("GROQ_API_KEY", "").strip()

    if isinstance(primary, ChatGoogleGenerativeAI) and groq_key:
        return _build_groq_llm(groq_key)
    if isinstance(primary, ChatGroq):
        if google_key:
            return _build_gemini_llm(google_key)
        fallback_groq = os.getenv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-20b").strip()
        if groq_key and fallback_groq and getattr(primary, "model_name", "") != fallback_groq:
            return _build_groq_llm(groq_key, model_name=fallback_groq)
    return None


def _is_rate_limit_or_timeout(exc: Exception) -> bool:
    """Detect free-tier HTTP 429, quota exhaustion, or transient timeout errors."""
    msg = str(exc).lower()
    return any(
        token in msg
        for token in ("429", "rate limit", "rate_limit", "resourceexhausted", "quota", "timeout", "timed out")
    )


def _is_tool_schema_error(exc: Exception) -> bool:
    """Detect Groq/OpenAI tool_use_failed schema validation 400 errors."""
    msg = str(exc).lower()
    return "tool_use_failed" in msg or "did not match schema" in msg


def _invoke_on_model(model: Any, schema: type[T], messages: list[Any]) -> T:
    """Invoke structured output on one LLM, falling back to json_mode on tool_use_failed."""
    try:
        return model.with_structured_output(schema).invoke(messages)
    except Exception as exc:
        if not _is_tool_schema_error(exc):
            raise
        logger.warning("LLM tool-call schema validation failed (%s); retrying in json_mode.", exc)
        json_messages = [
            SystemMessage(
                content=(
                    "Respond strictly with valid JSON matching this JSON schema:\n"
                    f"{json.dumps(schema.model_json_schema())}"
                )
            ),
            *messages,
        ]
        try:
            return model.with_structured_output(schema, method="json_mode").invoke(json_messages)
        except TypeError:
            # Providers like ChatGoogleGenerativeAI do not accept method="json_mode".
            return model.with_structured_output(schema).invoke(json_messages)


def _invoke_structured_with_retry(schema: type[T], messages: list[Any]) -> T:
    """Invoke structured LLM output with tool-schema fallback and rate-limit retry."""
    primary = _get_llm()
    try:
        return _invoke_on_model(primary, schema, messages)
    except Exception as exc:
        if not _is_rate_limit_or_timeout(exc):
            raise
        logger.warning("Primary LLM hit rate limit or timeout (%s); retrying.", exc)

        fallback = _get_fallback_llm(primary)
        if fallback is not None:
            try:
                return _invoke_on_model(fallback, schema, messages)
            except Exception as fb_exc:
                logger.warning("Fallback LLM failed (%s).", fb_exc)

        time.sleep(1.5)
        try:
            return _invoke_on_model(primary, schema, messages)
        except Exception as retry_exc:
            if _is_rate_limit_or_timeout(retry_exc):
                raise LLMRateLimitError(
                    "LLM rate limit or timeout exceeded; please retry shortly."
                ) from retry_exc
            raise


def _search_single_query(query: str, max_results: int = 3) -> list[dict[str, str]]:
    """Run one search query via Tavily (12s timeout), falling back to DuckDuckGo."""
    tavily_key = os.getenv("TAVILY_API_KEY", "").strip()
    hits: list[dict[str, str]] = []

    if tavily_key:
        try:
            client = TavilyClient(api_key=tavily_key, timeout=12)
            response = client.search(query=query, max_results=max_results, search_depth="basic")
            for item in response.get("results", []):
                url = (item.get("url") or "").strip()
                if url:
                    hits.append(
                        {
                            "title": (item.get("title") or "").strip(),
                            "url": url,
                            "content": (item.get("content") or "").strip()[:800],
                        }
                    )
            if hits:
                return hits
        except TimeoutError as exc:
            logger.warning("Tavily search timed out for query %r: %s", query, exc)
        except Exception as exc:
            logger.warning("Tavily search failed for query %r: %s", query, exc)

    try:
        with DDGS(timeout=10) as ddgs:
            for item in ddgs.text(query, max_results=max_results):
                url = (item.get("href") or item.get("url") or "").strip()
                if url:
                    hits.append(
                        {
                            "title": (item.get("title") or "").strip(),
                            "url": url,
                            "content": (item.get("body") or item.get("snippet") or "").strip()[:800],
                        }
                    )
    except Exception as exc:
        logger.warning("DuckDuckGo fallback search failed for query %r: %s", query, exc)
        return []

    return hits


def plan_queries(state: AgentState) -> dict[str, Any]:
    """Node 1 (Pure Python): Build 4 deterministic queries covering all brief sections."""
    target = _normalize_target(state["company_input"])
    queries = [
        f"{target} Official Website Pricing products customers B2B B2C",
        f"{target} company overview headquarters employee count recent news",
        f"{target} top competitors alternatives",
        f"{target} founders CEO leadership team",
        f"{target} annual revenue turnover financial results (site:tofler.in OR site:tracxn.com OR site:screener.in OR site:entrackr.com)"
    ]
    return {"search_queries": queries}


def web_search(state: AgentState) -> dict[str, Any]:
    """Node 2 (Tavily Parallel Search): Execute queries in parallel and whitelist URLs."""
    queries = state.get("search_queries", [])
    existing_sources = list(state.get("raw_sources", []))
    valid_urls = set(state.get("valid_urls", set()))

    if not queries:
        return {"raw_sources": existing_sources, "valid_urls": valid_urls}

    ordered_results: list[list[dict[str, str]]] = [[] for _ in queries]
    with ThreadPoolExecutor(max_workers=min(5, len(queries))) as executor:
        future_to_idx = {
            executor.submit(_search_single_query, query, 3): idx
            for idx, query in enumerate(queries)
        }
        for future in as_completed(future_to_idx):
            idx = future_to_idx[future]
            try:
                ordered_results[idx] = future.result()
            except Exception:
                ordered_results[idx] = []

    for batch in ordered_results:
        for item in batch:
            url = item.get("url", "").strip()
            if url and url not in valid_urls:
                valid_urls.add(url)
                existing_sources.append(item)

    return {"raw_sources": existing_sources, "valid_urls": valid_urls}


def _empty_extracted_profile(company_input: str) -> ExtractedProfile:
    """Build a safe fallback ExtractedProfile when no live search sources are returned."""
    not_found = CitedFact(value="Not found", source_url=None, confidence="Not found")
    website = company_input.strip() if company_input.strip().startswith(("http://", "https://")) else None
    return ExtractedProfile(
        company_name=_normalize_target(company_input),
        website_url=website,
        classification=ClassificationInfo(
            business_model="Unknown",
            confidence="Not found",
            rationale="No live web sources were retrieved to classify the business model.",
            evidence=[],
        ),
        profile=CompanyProfile(
            summary=not_found,
            size=not_found,
            locations=not_found,
            recent_news=[],
            competitors=[],
            decision_makers=[],
            turnover=not_found,
            turnover_inr_crore=None,
            client_probability="Unknown"
        ),
    )


def extract_and_classify(state: AgentState) -> dict[str, Any]:
    """Node 3 (LLM Structured Output): Extract B2B/B2C classification & profile from raw_sources."""
    sources = state.get("raw_sources", [])
    company_input = state["company_input"]

    if not sources:
        return {"extracted_profile": _empty_extracted_profile(company_input)}

    formatted_sources = "\n\n".join(
        f"[{idx + 1}] Title: {src.get('title') or 'Untitled'}\n"
        f"URL: {src.get('url', '')}\n"
        f"Content: {src.get('content', '')[:480]}"
        for idx, src in enumerate(sources[:15])
    )

    extracted: ExtractedProfile = _invoke_structured_with_retry(
        ExtractedProfile,
        [
            SystemMessage(content=EXTRACT_SYSTEM_PROMPT),
            HumanMessage(
                content=(
                    f"Target company: {company_input}\n\n"
                    f"Search Sources:\n{formatted_sources}\n\n"
                    "Extract the structured classification and company profile strictly from these sources."
                )
            ),
        ],
    )
    return {"extracted_profile": extracted}


def _audit_fact(fact: CitedFact, valid_urls: set[str]) -> CitedFact:
    """Strip any non-whitelisted URL and downgrade Verified confidence if unverified."""
    if fact.confidence == "Not found" or fact.value.strip().lower() in {"", "not found", "n/a", "unknown"}:
        return CitedFact(value="Not found", source_url=None, confidence="Not found")

    if fact.source_url and fact.source_url in valid_urls:
        return fact

    return CitedFact(
        value=fact.value,
        source_url=None,
        confidence="Inferred" if fact.confidence == "Verified" else fact.confidence,
    )


def _core_facts_missing(profile: ExtractedProfile) -> bool:
    """Check whether key company overview or B2B/B2C evidence is missing."""
    summary_missing = profile.profile.summary.confidence == "Not found"
    classification_missing = (
        profile.classification.business_model == "Unknown"
        or len(profile.classification.evidence) == 0
    )
    return summary_missing or classification_missing


def verify_and_guard(state: AgentState) -> dict[str, Any]:
    """Node 4 (Pure Python Hallucination Guard): Enforce URL whitelist and trigger 1 fallback retry."""
    profile = state.get("extracted_profile")
    if profile is None:
        profile = _empty_extracted_profile(state["company_input"])

    valid_urls = state.get("valid_urls", set())

    guarded_evidence = [_audit_fact(ev, valid_urls) for ev in profile.classification.evidence]
    guarded_news = [_audit_fact(item, valid_urls) for item in profile.profile.recent_news]
    guarded_turnover = _audit_fact(profile.profile.turnover, valid_urls)
    guarded_turnover_cr = (
        None if guarded_turnover.confidence == "Not found" else profile.profile.turnover_inr_crore
    )
    client_probability = _classify_client_probability(guarded_turnover, guarded_turnover_cr)

    guarded_competitors: list[CompetitorInfo] = []
    for comp in profile.profile.competitors[:3]:
        valid_url = comp.source_url if comp.source_url in valid_urls else None
        confidence = comp.confidence if valid_url else ("Inferred" if comp.confidence == "Verified" else comp.confidence)
        guarded_competitors.append(
            CompetitorInfo(
                name=comp.name,
                reason=comp.reason,
                source_url=valid_url,
                confidence=confidence,
            )
        )

    # Strict contact guard: drop any decision-maker without a whitelisted source URL.
    guarded_contacts: list[DecisionMaker] = []
    for dm in profile.profile.decision_makers:
        if (
            dm.source_url
            and dm.source_url in valid_urls
            and dm.name.strip().lower() not in {"", "not found", "unknown"}
        ):
            guarded_contacts.append(dm)

    classification_conf = profile.classification.confidence
    if profile.classification.business_model == "Unknown" and not guarded_evidence:
        classification_conf = "Not found"
    elif classification_conf == "Verified" and not any(ev.source_url for ev in guarded_evidence):
        classification_conf = "Inferred"

    raw_input_url = state["company_input"].strip()
    candidate_website = (profile.website_url or "").strip()
    guarded_website = (
        candidate_website
        if candidate_website and (candidate_website in valid_urls or candidate_website == raw_input_url)
        else None
    )

    guarded_profile = ExtractedProfile(
        company_name=profile.company_name,
        website_url=guarded_website,
        classification=ClassificationInfo(
            business_model=profile.classification.business_model,
            confidence=classification_conf,
            rationale=profile.classification.rationale,
            evidence=guarded_evidence,
        ),
        profile=CompanyProfile(
            summary=_audit_fact(profile.profile.summary, valid_urls),
            size=_audit_fact(profile.profile.size, valid_urls),
            locations=_audit_fact(profile.profile.locations, valid_urls),
            recent_news=guarded_news,
            competitors=guarded_competitors,
            decision_makers=guarded_contacts,
            turnover=guarded_turnover,
            turnover_inr_crore=guarded_turnover_cr,
            client_probability=client_probability,
        ),
    )

    current_retries = state.get("retry_count", 0)
    if _core_facts_missing(guarded_profile) and current_retries == 0:
        target = _normalize_target(state["company_input"])
        fallback_query = f'"{target}" about products services pricing clients'
        return {
            "extracted_profile": guarded_profile,
            "retry_count": 1,
            "search_queries": [fallback_query],
        }

    return {
        "extracted_profile": guarded_profile,
        "search_queries": [],
    }


def should_retry_search(state: AgentState) -> Literal["retry", "continue"]:
    """Conditional router: retry web_search once if verify_and_guard queued a fallback query."""
    profile = state.get("extracted_profile")
    if (
        profile is not None
        and _core_facts_missing(profile)
        and state.get("retry_count", 0) == 1
        and len(state.get("search_queries", [])) > 0
    ):
        return "retry"
    return "continue"


def generate_meeting_prep(state: AgentState) -> dict[str, Any]:
    """Node 5 (LLM Structured Output): Generate 3 discovery questions & 2 objection handlers."""
    profile = state.get("extracted_profile") or _empty_extracted_profile(state["company_input"])
    sources = [
        Citation(
            source_url=src.get("url", ""),
            title=src.get("title") or None,
            snippet=src.get("content") or None,
        )
        for src in state.get("raw_sources", [])
        if src.get("url")
    ]

    meeting_prep: MeetingPrep = _invoke_structured_with_retry(
        MeetingPrep,
        [
            SystemMessage(content=MEETING_PREP_SYSTEM_PROMPT),
            HumanMessage(
                content=(
                    f"Company: {profile.company_name}\n"
                    f"Business Model: {profile.classification.business_model} "
                    f"({profile.classification.confidence})\n"
                    f"Classification Rationale: {profile.classification.rationale}\n"
                    f"Summary: {profile.profile.summary.value}\n"
                    f"Size: {profile.profile.size.value}\n"
                    f"Locations: {profile.profile.locations.value}\n"
                    f"Annual Turnover: {profile.profile.turnover.value} (Client Probability: {profile.profile.client_probability})\n"
                    f"Competitors: {', '.join(c.name for c in profile.profile.competitors) or 'Not found'}\n\n"
                    "Generate 3 tailored discovery questions and 2 likely objections with suggested responses."
                )
            ),
        ],
    )

    final_brief = CompanyBrief(
        company_input=state["company_input"],
        company_name=profile.company_name,
        website_url=profile.website_url,
        classification=profile.classification,
        profile=profile.profile,
        meeting_prep=MeetingPrep(
            discovery_questions=meeting_prep.discovery_questions[:3],
            objections=meeting_prep.objections[:2],
        ),
        sources=sources,
        created_at=datetime.now(timezone.utc).isoformat(),
        turnover_qualification=_classify_client_probability(profile.profile.turnover, profile.profile.turnover_inr_crore)
    )
    return {"final_brief": final_brief}


def build_research_workflow() -> Any:
    """Compile the 5-node LangGraph StateGraph with 1 conditional retry loop."""
    workflow = StateGraph(AgentState)

    workflow.add_node("plan_queries", plan_queries)
    workflow.add_node("web_search", web_search)
    workflow.add_node("extract_and_classify", extract_and_classify)
    workflow.add_node("verify_and_guard", verify_and_guard)
    workflow.add_node("generate_meeting_prep", generate_meeting_prep)

    workflow.set_entry_point("plan_queries")
    workflow.add_edge("plan_queries", "web_search")
    workflow.add_edge("web_search", "extract_and_classify")
    workflow.add_edge("extract_and_classify", "verify_and_guard")

    workflow.add_conditional_edges(
        "verify_and_guard",
        should_retry_search,
        {
            "retry": "web_search",
            "continue": "generate_meeting_prep",
        },
    )

    workflow.add_edge("generate_meeting_prep", END)
    return workflow.compile()


research_graph = build_research_workflow()


def run_company_research(company_input: str) -> CompanyBrief:
    """Execute the full 5-node LangGraph pipeline for a single company name or URL."""
    result = research_graph.invoke(
        {
            "company_input": company_input.strip(),
            "search_queries": [],
            "raw_sources": [],
            "valid_urls": set(),
            "extracted_profile": None,
            "retry_count": 0,
            "final_brief": None,
        }
    )
    final_brief = result.get("final_brief")
    if final_brief is None:
        raise RuntimeError("Research workflow completed without producing a final_brief.")
    return final_brief
