# Autonomous Company Research & Qualification Agent

B2B/B2C sales intelligence agent built for **FuelON Bharat** using FastAPI, LangGraph, live web search, and zero-budget free-tier APIs. Given a single company name/URL or a batch CSV (up to 5 companies), it researches the live web and outputs a cited qualification brief with B2B/B2C evidence, company profile, competitors, decision-makers, tailored meeting prep, PDF/CSV/JSON exports, and WhatsApp integration.

## LangGraph Workflow

```mermaid
flowchart LR
    S(["company_input"]) --> A["1. plan_queries (Pure Python)"]
    A --> B["2. web_search (Tavily / DDG Parallel)"]
    B --> C["3. extract_and_classify (LLM Structured Output)"]
    C --> D["4. verify_and_guard (Pure Python Guard)"]
    D --> E{"should_retry_search?"}
    E -- "retry (missing core facts & retry_count == 1)" --> B
    E -- "continue" --> F["5. generate_meeting_prep (LLM Structured Output)"]
    F --> G(["CompanyBrief -> SQLite / Export / WhatsApp"])
```

## How the Hallucination Guard Works (5 Layers)

1. **Strict Pydantic Contracts (`schemas.py`):** Every claim uses `CitedFact(value, source_url, confidence)` where `confidence` is constrained to `"Verified" | "Inferred" | "Not found"`. Model validators normalize missing/`"N/A"` values to `"Not found"` and auto-downgrade `"Verified"` claims lacking a `source_url` to `"Inferred"`.
2. **Closed-World Source Grounding (`extract_and_classify`):** The LLM receives only live `raw_sources` snippets returned by Tavily/DuckDuckGo and is instructed to return `"Not found"` (and an empty `decision_makers` list) rather than guessing contacts or figures from memory.
3. **Deterministic URL Whitelist (`verify_and_guard`):** Every retrieved URL is recorded in `valid_urls` during `web_search`. Pure Python audits every extracted `source_url` against `valid_urls`, stripping any fabricated URL (`None`) and downgrading `"Verified"` to `"Inferred"`.
4. **Zero-Tolerance Contact Guard (`verify_and_guard`):** Any `DecisionMaker` entry without a whitelisted `source_url` (or with blank/`"Not found"` name) is dropped before output so unverified contacts never reach the user.
5. **Quota-Safe Single Self-Correction Loop (`should_retry_search`):** If core overview or B2B/B2C evidence is still missing after the first pass, `verify_and_guard` queues 1 targeted fallback query and routes back to `web_search` once (`retry_count` capped at `1`), then proceeds cleanly to `generate_meeting_prep`.

## Zero-Budget Tech Stack

| Layer | Technology |
| --- | --- |
| **API Framework** | FastAPI + Uvicorn (`backend/app/main.py`) |
| **Agent Orchestration** | LangGraph `StateGraph` (`backend/app/agent.py`) |
| **LLM & Structured Output** | Google Gemini (`gemini-2.5-flash`) / Groq (`llama-3.3-70b-versatile`) with automatic rate-limit retry & provider fallback |
| **Live Web Search** | Tavily Search API (`12s` timeout) with DuckDuckGo (`ddgs`) fallback |
| **Persistence** | SQLite (`backend/brief_history.db`) storing validated `CompanyBrief` JSON |
| **Exports** | `fpdf2` (PDF with clickable source links), stdlib `csv`, JSON (`backend/app/exporter.py`) |
| **Messaging** | Meta WhatsApp Cloud API (`httpx`) + built-in webhook simulator (`backend/app/whatsapp.py`) |
| **Observability** | LangSmith tracing via `LANGCHAIN_TRACING_V2=true` |

## Backend Layout

```text
backend/
├── .env                  # API keys & configuration
├── pyproject.toml        # Dependencies managed with uv
├── brief_history.db      # Auto-created SQLite history database
└── app/
    ├── __init__.py
    ├── main.py           # FastAPI app, CORS, and HTTP endpoints
    ├── schemas.py        # Pydantic models & CitedFact validators
    ├── database.py       # SQLite init, save, get, list, delete
    ├── agent.py          # 5-node LangGraph workflow & hallucination guard
    ├── exporter.py       # PDF, CSV, and JSON exporters
    └── whatsapp.py       # Meta Cloud API sender & webhook simulator
```

## Local Setup

1. **Install dependencies with `uv`:**
   ```bash
   uv --directory backend sync
   ```
2. **Configure `backend/.env`:**
   ```env
   GOOGLE_API_KEY=          # or GROQ_API_KEY
   GROQ_API_KEY=
   LLM_PROVIDER=gemini      # gemini or groq
   TAVILY_API_KEY=          # optional; falls back to DuckDuckGo if omitted

   # Optional Meta WhatsApp Cloud API (simulator works without these)
   WHATSAPP_TOKEN=
   WHATSAPP_PHONE_NUMBER_ID=
   WHATSAPP_VERIFY_TOKEN=fuelon-verify-token

   # Optional LangSmith Tracing
   LANGCHAIN_TRACING_V2=true
   LANGCHAIN_API_KEY=
   LANGCHAIN_PROJECT=fuelon-bharat-research-agent
   ```
3. **Run the API server:**
   ```bash
   uv --directory backend run uvicorn app.main:app --reload --port 8000
   ```
   Open interactive Swagger docs at `http://localhost:8000/docs`.

## API Endpoints

| Method & Path | Purpose |
| --- | --- |
| `GET /` & `GET /health` | Liveness check |
| `POST /api/research` | Research a single company (`{"company": "..."}`), persist, and return `CompanyBrief` |
| `POST /api/research/batch` | Upload a `.csv` file (max 5 companies) and return batch results |
| `GET /api/history` | List saved briefs newest first |
| `GET /api/history/{brief_id}` | Fetch a full saved `CompanyBrief` |
| `DELETE /api/history/{brief_id}` | Delete a saved brief |
| `GET /api/export/{brief_id}?format=pdf\|csv\|json` | Download brief as PDF (clickable links), CSV, or JSON |
| `POST /api/whatsapp/send/{brief_id}` | Format & send brief talking points via Meta Cloud API (supports `?simulate=true`) |
| `GET /api/whatsapp/webhook` | Meta WhatsApp webhook verification challenge |
| `POST /api/whatsapp/webhook` | Receive incoming WhatsApp or simulator message and reply with a researched brief |
