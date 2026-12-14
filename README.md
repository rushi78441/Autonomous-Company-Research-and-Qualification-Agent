# Autonomous Company Research & Qualification Agent

An end-to-end B2B/B2C sales intelligence and qualification agent built with **FastAPI**, **LangGraph**, **React + Tailwind CSS**, and **live web search**. Given a single company name/URL, a batch CSV (up to 5 companies), or an inbound WhatsApp message, the system searches the live internet, verifies every extracted fact against retrieved URLs, stores briefs in SQLite, and produces tailored meeting prep, PDF/CSV/JSON exports, and Meta-compatible WhatsApp payloads.

---

## Screenshots & Demo Previews

> Drop your `.png` screenshots into `docs/screenshots/` using the filenames below (or update the paths).

### 1. System Overview & Brief Dashboard
![Company Brief Dashboard]


### 2. Batch CSV & LangGraph Live Execution
![Batch Research and Pipeline Progress](docs/screenshots/research-pipeline.png)

### 3. WhatsApp Webhook Simulator & Meta v21.0 Payload
![WhatsApp Webhook Simulator](docs/screenshots/whatsapp-simulator.png)

### 4. LangSmith Agent Trace
![LangSmith Trace](docs/screenshots/langsmith-trace.png)

---

## Detailed System Workflow

The platform connects a React + JavaScript + Tailwind frontend to a FastAPI backend, a 5-node LangGraph research pipeline, SQLite persistence, multi-format exporters, and a Meta-compatible WhatsApp Webhook Simulator.

```mermaid
flowchart TB
    subgraph Client["Frontend (React + JavaScript + Tailwind CSS)"]
        UI1["Single Input / Quick Test"]
        UI2["Batch CSV Upload (Max 5)"]
        UI3["Brief Dashboard & History"]
        UI4["WhatsApp Chat Simulator"]
    end

    subgraph API["FastAPI Backend (backend/app/main.py)"]
        R1["POST /api/research"]
        R2["POST /api/research/batch"]
        R3["GET /api/history & /api/history/{id}"]
        R4["GET /api/export/{id}?format=pdf|csv|json"]
        R5["POST /api/whatsapp/send/{id} & /webhook"]
    end

    subgraph Core["Agent, Storage & Delivery"]
        AG["5-Node LangGraph Pipeline (agent.py)"]
        DB[("SQLite (briefs + whatsapp_messages)")]
        EX["Exporter (fpdf2 / csv / json)"]
        WA["WhatsApp Cloud API v21.0 / Simulator"]
        LS["LangSmith Observability"]
    end

    UI1 --> R1 --> AG
    UI2 --> R2 --> AG
    AG --> DB
    AG -. "traces" .-> LS
    UI3 --> R3 --> DB
    UI3 --> R4 --> EX --> DB
    UI4 --> R5 --> AG
    R5 --> WA --> DB
```

### End-to-End Request Flow

1. **Input Ingestion (`Single`, `Batch CSV`, or `WhatsApp Webhook`):**
   - **Single Lookup:** User submits a company name or URL via `POST /api/research`.
   - **Batch CSV:** User uploads a `.csv` file via `POST /api/research/batch` (`_parse_company_csv` strips optional headers and enforces a strict cap of 5 rows).
   - **Inbound WhatsApp:** A simulated or Meta webhook message arrives at `POST /api/whatsapp/webhook`, logs an `"inbound"` chat bubble to SQLite, and triggers research.
2. **Autonomous Research Execution (`agent.py`):**
   - FastAPI delegates execution to `run_company_research(...)` (via AnyIO threadpool for async routes), running the 5-node LangGraph `StateGraph` with live web search and structured LLM output.
3. **Persistence (`database.py`):**
   - Validated `CompanyBrief` objects are serialized as JSON and stored in SQLite (`briefs` table in `brief_history.db`) with a UUID and UTC timestamp.
   - Inbound and outbound WhatsApp messages are logged chronologically in the `whatsapp_messages` table.
4. **Presentation, Export & Messaging (`exporter.py` & `whatsapp.py`):**
   - **Dashboard:** Renders B2B/B2C classification + evidence, company profile, competitors, decision-makers, discovery questions, objections/responses, and an audited source drawer.
   - **Exports (`GET /api/export/{brief_id}`):** Streams downloadable **PDF** (with clickable `fpdf2` hyperlinks), flattened **CSV**, or raw **JSON**.
   - **WhatsApp Delivery:** Formats concise WhatsApp markdown (`*bold*`, bullet points) and builds the exact Meta Cloud API v21.0 JSON payload—forwarding via `httpx` when `WHATSAPP_WEBHOOK_URL` is configured, or running cleanly in `"simulator"` mode when omitted. Users can also open a pre-filled `https://wa.me/...` link directly from any brief.

---

## Detailed Agent Workflow (5-Node LangGraph `StateGraph`)

> Add an exported PNG of your LangGraph architecture diagram here if desired:
> ![LangGraph Agent Workflow](docs/screenshots/agent-workflow.png)

```mermaid
flowchart LR
    S(["START: company_input"]) --> A["1. plan_queries\n(Pure Python)"]
    A --> B["2. web_search\n(Tavily / DDG Parallel)"]
    B --> C["3. extract_and_classify\n(LLM Structured Output)"]
    C --> D["4. verify_and_guard\n(Pure Python Guard)"]
    D --> E{"should_retry_search?"}
    E -- "retry (core facts missing & retry_count == 1)" --> B
    E -- "continue" --> F["5. generate_meeting_prep\n(LLM Structured Output)"]
    F --> G(["END: CompanyBrief"])
```

### Shared Graph State (`AgentState`)

| Field | Type | Written By | Purpose |
| --- | --- | --- | --- |
| `company_input` | `str` | Initial input | Raw company name or URL from user, CSV row, or webhook |
| `search_queries` | `list[str]` | `plan_queries`, `verify_and_guard` | Targeted queries for search (replaced with 1 fallback query on retry) |
| `raw_sources` | `list[dict[str, str]]` | `web_search` | Deduplicated search snippets (`title`, `url`, `content`) |
| `valid_urls` | `set[str]` | `web_search` | Exact whitelist of retrieved URLs used for hallucination checks |
| `extracted_profile` | `Optional[ExtractedProfile]` | `extract_and_classify`, `verify_and_guard` | Structured classification, evidence, profile, competitors, contacts |
| `retry_count` | `int` | `verify_and_guard` | Tracks fallback search attempts (capped at `1`) |
| `final_brief` | `Optional[CompanyBrief]` | `generate_meeting_prep` | Validated output ready for SQLite, UI, Export, and WhatsApp |

### Node-by-Node Breakdown

1. **`plan_queries` (Pure Python — 0 LLM calls):**
   - Normalizes URLs into clean domains via `_normalize_target` and generates 4 targeted queries covering:
     - Pricing, products, customers & B2B/B2C signals
     - Company overview, headquarters, employee count & recent news
     - Top competitors & alternatives
     - Founders, CEO & leadership team
2. **`web_search` (Parallel Tavily + DuckDuckGo Fallback):**
   - Executes all `search_queries` concurrently via `ThreadPoolExecutor` (`max_results=3` per query).
   - Uses `TavilyClient` (`12s` timeout) when `TAVILY_API_KEY` is configured and falls back gracefully to DuckDuckGo (`DDGS`, `10s` timeout) on missing key, timeout, or error.
   - Deduplicates results by URL, appends snippets to `raw_sources`, and adds every returned URL to `valid_urls`.
3. **`extract_and_classify` (LLM Structured Output -> `ExtractedProfile`):**
   - Sends only `raw_sources` (capped at `12` sources × `550` chars) to Gemini or Groq via `.with_structured_output(ExtractedProfile)`.
   - Automatically retries in `method="json_mode"` if Groq returns `400 tool_use_failed`, and handles `429` rate limits via secondary model/provider fallback (`_invoke_structured_with_retry`).
4. **`verify_and_guard` & `should_retry_search` (Pure Python Hallucination Guard):**
   - Audits every `source_url` across classification evidence, profile fields, news, competitors, and `website_url` against `valid_urls`. Any unwhitelisted URL is stripped (`None`) and `"Verified"` confidence is downgraded to `"Inferred"`.
   - Drops any `DecisionMaker` lacking a whitelisted `source_url`.
   - Forces `classification.confidence = "Not found"` if `business_model == "Unknown"` with no grounded evidence.
   - If core overview or classification evidence is missing and `retry_count == 0`, sets `retry_count = 1`, queues 1 targeted fallback query, and routes `"retry"` back to `web_search` once; otherwise clears `search_queries` and routes `"continue"`.
5. **`generate_meeting_prep` (LLM Structured Output -> `MeetingPrep`):**
   - Reads the verified `extracted_profile` and generates 3 business-model-specific discovery questions (with rationale) plus 2 likely objections (with suggested responses).
   - Combines `extracted_profile`, `meeting_prep`, `sources`, and UTC timestamp into `final_brief: CompanyBrief`.

---

## How the Hallucination Guard Works (5 Layers)

1. **Strict Pydantic Contracts (`schemas.py`):** Every claim uses `CitedFact(value, source_url, confidence)` with `confidence` constrained to `"Verified" | "Inferred" | "Not found"`. Model validators normalize empty/`"N/A"` values to `"Not found"` and auto-downgrade `"Verified"` claims lacking a `source_url` to `"Inferred"`.
2. **Closed-World Source Grounding (`extract_and_classify`):** The LLM sees only live `raw_sources` snippets and is instructed to return `"Not found"` (and an empty `decision_makers` list) rather than guessing contacts or figures.
3. **Deterministic URL Whitelist (`verify_and_guard`):** Pure Python checks every extracted URL against `valid_urls` (the exact set of URLs returned by live search), stripping fabricated URLs and downgrading confidence.
4. **Zero-Tolerance Contact Guard (`verify_and_guard`):** Any `DecisionMaker` without a whitelisted `source_url` is removed before the brief leaves the graph.
5. **Quota-Safe Single Retry (`should_retry_search`):** Caps self-correction at 1 fallback search (`retry_count <= 1`) to avoid infinite loops and protect free-tier API quotas.

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19 (JavaScript), Vite, Tailwind CSS v4, `lucide-react` |
| **API Framework** | FastAPI + Uvicorn (`backend/app/main.py`) |
| **Agent Orchestration** | LangGraph `StateGraph` (`backend/app/agent.py`) |
| **LLM & Structured Output** | Groq (`openai/gpt-oss-120b` with `openai/gpt-oss-20b` fallback) / Google Gemini (`gemini-2.5-flash`) |
| **Live Web Search** | Tavily Search API (`12s` timeout) with DuckDuckGo (`ddgs`) fallback |
| **Persistence** | SQLite (`backend/brief_history.db`) storing `briefs` and `whatsapp_messages` |
| **Exports** | `fpdf2` (PDF with clickable URI hyperlinks), stdlib `csv`, JSON (`backend/app/exporter.py`) |
| **Messaging** | Meta WhatsApp Cloud API v21.0 (`httpx`) + built-in webhook simulator (`backend/app/whatsapp.py`) |
| **Observability** | LangSmith tracing via `LANGCHAIN_TRACING_V2=true` |

---

## Project Layout

```text
.
├── README.md
├── backend/
│   ├── .env                  # Local API keys & config (gitignored)
│   ├── .env.example          # Environment variable template
│   ├── pyproject.toml        # Python dependencies managed with uv
│   ├── requirements.txt      # Pinned dependencies for cloud deployment
│   ├── brief_history.db      # Auto-created SQLite database (gitignored)
│   └── app/
│       ├── __init__.py
│       ├── main.py           # FastAPI app, CORS, and all HTTP endpoints
│       ├── schemas.py        # Pydantic models & CitedFact validators
│       ├── database.py       # SQLite init + briefs & WhatsApp message CRUD
│       ├── agent.py          # 5-node LangGraph workflow & hallucination guard
│       ├── exporter.py       # PDF (clickable links), CSV, and JSON exporters
│       └── whatsapp.py       # Meta Cloud API v21.0 payload builder & simulator
└── frontend/
    ├── .env.example          # VITE_API_URL template
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── api.js            # Fetch client for all backend endpoints
        ├── App.jsx           # 2-column workspace (Sidebar + Research / Brief / Simulator)
        └── components/
            ├── Sidebar.jsx
            ├── ConfidenceBadge.jsx
            ├── ResearchInputView.jsx
            ├── BriefDashboardView.jsx
            └── WhatsAppSimulatorView.jsx
```

---

## Local Setup

### 1. Backend
```bash
uv --directory backend sync
cp backend/.env.example backend/.env
```
Configure at least one LLM key in `backend/.env`:
```env
GOOGLE_API_KEY=                  # Optional if GROQ_API_KEY is set
GROQ_API_KEY=                    # Free-tier Groq API key
LLM_PROVIDER=groq                # groq or gemini
TAVILY_API_KEY=                  # Optional; falls back to DuckDuckGo if omitted

# Meta WhatsApp Cloud API / Webhook Simulator (leave URL & token blank for simulator mode)
WHATSAPP_WEBHOOK_URL=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=verify_token_123

# Optional LangSmith Tracing
LANGCHAIN_TRACING_V2=true
LANGCHAIN_API_KEY=
LANGCHAIN_PROJECT=company-research-agent
```
Start the backend API:
```bash
uv --directory backend run uvicorn app.main:app --reload --port 8000
```
Interactive API docs are available at `http://localhost:8000/docs`.

### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Open `http://localhost:5173`.

---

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
| `POST /api/whatsapp/send/{brief_id}` | Format brief & deliver via `WHATSAPP_WEBHOOK_URL` or simulator (`{"to_number": "..."}`) |
| `GET /api/whatsapp/webhook` | Meta WhatsApp webhook verification challenge (`hub.mode`, `hub.verify_token`, `hub.challenge`) |
| `POST /api/whatsapp/webhook` | Receive Meta or simulator message (`{"from": "...", "company_name": "..."}`), run research, and reply |
| `GET /api/whatsapp/messages` | Return logged WhatsApp simulator chat messages in chronological order |
