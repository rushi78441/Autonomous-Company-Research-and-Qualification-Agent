"""Strict Pydantic data contracts for the Company Research & Qualification Agent.

Separates `CompanyBriefExtraction` (passed directly to LLM structured output) from
`CompanyBrief` (the persisted master record enriched with `id`, `company_input`,
`sources`, and `created_at`).
"""

from __future__ import annotations

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, model_validator

ConfidenceTag = Literal["Verified", "Inferred", "Not found"]
BusinessModelType = Literal["B2B", "B2C", "Both", "Unknown", "Not found"]
ClientProbability = Literal["Low", "Medium", "High", "Unknown"]

_NOT_FOUND_VALUES = {"", "not found", "n/a", "na", "none", "unknown"}


class Citation(BaseModel):
    """A retrieved live web source used to ground extracted facts."""

    source_url: str = Field(..., description="Canonical URL returned by live web search.")
    title: Optional[str] = Field(default=None, description="Page title from search result.")
    snippet: Optional[str] = Field(default=None, description="Relevant excerpt from search result.")


class CitedFact(BaseModel):
    """Reusable fact container enforcing a source URL and confidence tag."""

    value: str = Field(..., description="Extracted fact, or 'Not found' if unavailable in sources.")
    source_url: Optional[str] = Field(
        default=None,
        description="Verbatim source URL from retrieved search results, or null if Not found.",
    )
    confidence: ConfidenceTag = Field(
        ...,
        description="Verified (explicitly stated in source), Inferred (deduced from source), or Not found.",
    )

    @model_validator(mode="after")
    def _enforce_citation_consistency(self) -> "CitedFact":
        cleaned_value = self.value.strip()
        cleaned_url = self.source_url.strip() if self.source_url else None

        if self.confidence == "Not found" or cleaned_value.lower() in _NOT_FOUND_VALUES:
            self.value = "Not found"
            self.source_url = None
            self.confidence = "Not found"
            return self

        self.value = cleaned_value
        self.source_url = cleaned_url or None

        # A fact marked Verified without any source URL cannot be treated as Verified.
        if self.confidence == "Verified" and not self.source_url:
            self.confidence = "Inferred"

        return self


class ClassificationInfo(BaseModel):
    """B2B / B2C / Both classification backed by concrete web evidence."""

    business_model: Literal["B2B", "B2C", "Both", "Unknown", "Not found"] = Field(
        ...,
        description="Classified business model: B2B, B2C, Both, or Unknown (never use Not found).",
    )
    confidence: ConfidenceTag = Field(..., description="Overall confidence in the classification.")
    rationale: str = Field(
        ...,
        description="Concise explanation referencing pricing model, product pages, or client types.",
    )
    evidence: list[CitedFact] = Field(
        default_factory=list,
        description="Concrete evidence items supporting the B2B/B2C classification.",
    )

    @model_validator(mode="after")
    def _normalize_business_model(self) -> "ClassificationInfo":
        if self.business_model == "Not found":
            self.business_model = "Unknown"
        return self


class CompetitorInfo(BaseModel):
    """Key competitor identified from live search results."""

    name: str = Field(..., description="Competitor company name.")
    reason: str = Field(..., description="Why this company is a direct or adjacent competitor.")
    source_url: Optional[str] = Field(default=None, description="Supporting source URL.")
    confidence: ConfidenceTag = Field(..., description="Citation confidence tag.")

    @model_validator(mode="after")
    def _enforce_citation_consistency(self) -> "CompetitorInfo":
        self.source_url = self.source_url.strip() if self.source_url else None
        if self.confidence == "Verified" and not self.source_url:
            self.confidence = "Inferred"
        return self


class DecisionMaker(BaseModel):
    """Publicly listed decision-maker or contact. Never invent names or details."""

    name: str = Field(..., description="Full name as publicly listed in retrieved sources.")
    role: str = Field(..., description="Title or role as publicly listed.")
    contact_info: Optional[str] = Field(
        default=None,
        description="Publicly listed email, phone, or LinkedIn URL if found; otherwise null.",
    )
    source_url: Optional[str] = Field(default=None, description="Supporting source URL.")
    confidence: ConfidenceTag = Field(..., description="Citation confidence tag.")

    @model_validator(mode="after")
    def _enforce_citation_consistency(self) -> "DecisionMaker":
        self.source_url = self.source_url.strip() if self.source_url else None
        if self.confidence == "Verified" and not self.source_url:
            self.confidence = "Inferred"
        return self


class CompanyProfile(BaseModel):
    """Core company profile, recent news, competitors, and decision-makers."""

    summary: CitedFact = Field(..., description="What the company does.")
    size: CitedFact = Field(..., description="Employee count, fleet size, or scale if publicly stated.")
    locations: CitedFact = Field(..., description="Headquarters and key operating locations.")
    recent_news: list[CitedFact] = Field(
        default_factory=list,
        description="Recent announcements, funding, partnerships, or expansions.",
    )
    competitors: list[CompetitorInfo] = Field(
        default_factory=list,
        description="2 to 3 key competitors.",
    )
    decision_makers: list[DecisionMaker] = Field(
        default_factory=list,
        description="Publicly listed decision-makers/contacts; empty list if none found.",
    )

    turnover: CitedFact = Field(
        default_factory=lambda: CitedFact(value="Not found", source_url=None, confidence="Not found"),
        description="Annual revenue or turnover if stated, else Not found.",
    )
    turnover_inr_crore: Optional[float] = Field(
        default=None,
        description="Numeric annual turnover normalized to INR Crores, or null if Not found.",
    )
    client_probability: ClientProbability = Field(
        default="Unknown",
        description="Computed deterministically from turnover threshold.",
    )

class DiscoveryQuestion(BaseModel):
    """Business-model-specific discovery question for the sales meeting."""

    question: str = Field(..., description="Tailored discovery question for the prospect.")
    rationale: str = Field(..., description="Why this question matters for the pitch.")


class SalesObjection(BaseModel):
    """Likely prospect objection paired with a suggested response."""

    objection: str = Field(..., description="Likely sales objection based on their business model.")
    suggested_response: str = Field(..., description="Practical response tailored to the company.")


class MeetingPrep(BaseModel):
    """Tailored meeting preparation: 3 discovery questions and 2 objection handlers."""

    discovery_questions: list[DiscoveryQuestion] = Field(
        default_factory=list,
        description="Exactly 3 business-model-specific discovery questions.",
    )
    objections: list[SalesObjection] = Field(
        default_factory=list,
        description="Exactly 2 likely sales objections with suggested responses.",
    )


class ExtractedProfile(BaseModel):
    """Structured company classification and profile extracted from live search sources."""

    company_name: str = Field(..., description="Canonical company name.")
    website_url: Optional[str] = Field(default=None, description="Official website URL if found.")
    classification: ClassificationInfo
    profile: CompanyProfile


class CompanyBriefExtraction(ExtractedProfile):
    """Combined extraction schema including meeting prep."""

    meeting_prep: MeetingPrep


class CompanyBrief(CompanyBriefExtraction):
    """Master persisted brief returned by the API and used for exports/history."""

    id: Optional[str] = None
    company_input: str = Field(..., description="Original company name or URL submitted by the user.")
    sources: list[Citation] = Field(default_factory=list)
    created_at: str = ""
    turnover_qualification: ClientProbability = "Unknown"



class ResearchRequest(BaseModel):
    """Single-company research request payload."""

    company: str = Field(..., min_length=1, max_length=300, description="Company name or website URL.")


class BatchItemResult(BaseModel):
    """Outcome for one company row in a batch CSV upload."""

    company_input: str
    status: Literal["success", "error"]
    brief: Optional[CompanyBrief] = None
    error: Optional[str] = None


class BatchResearchResponse(BaseModel):
    """Batch CSV research response payload (up to 5 companies)."""

    total: int
    succeeded: int
    failed: int
    results: list[BatchItemResult]


class BriefHistoryItem(BaseModel):
    """Summary item for listing saved briefs in history view."""

    id: str
    company_name: str
    company_input: str
    business_model: BusinessModelType
    confidence: ConfidenceTag
    created_at: str


class WhatsAppSendBody(BaseModel):
    """Request body for sending a saved brief summary to a WhatsApp number."""

    to_number: str = Field(..., min_length=6, max_length=30)


class WhatsAppMessageRecord(BaseModel):
    """Persisted inbound or outbound WhatsApp simulator chat bubble."""

    id: str
    direction: Literal["inbound", "outbound"]
    phone: str
    message: str
    brief_id: Optional[str] = None
    meta_payload_json: Optional[str] = None
    timestamp: str


class WhatsAppSendResponse(BaseModel):
    """Outbound WhatsApp simulator or webhook delivery response."""

    direction: Literal["outbound"]
    mode: Literal["simulator", "webhook"]
    to: str
    message: str
    timestamp: str
    meta_payload: dict[str, Any]


class WhatsAppWebhookResponse(BaseModel):
    """Response returned by the Meta-compatible incoming WhatsApp webhook."""

    brief_id: Optional[str] = None
    inbound: Optional[WhatsAppMessageRecord] = None
    outbound: Optional[dict[str, Any]] = None
    status: Optional[str] = None
