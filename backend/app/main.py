"""FastAPI application entrypoint, CORS configuration, and research/history endpoints."""

from __future__ import annotations

import csv
import io
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, Query, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from app.agent import LLMRateLimitError, run_company_research
from app.database import delete_brief, get_brief, init_db, list_briefs, save_brief
from app.exporter import export_brief_csv, export_brief_json, export_brief_pdf
from app.schemas import (
    BatchItemResult,
    BatchResearchResponse,
    BriefHistoryItem,
    CompanyBrief,
    ResearchRequest,
    WhatsAppActionResponse,
    WhatsAppSendBody,
)
from app.whatsapp import (
    extract_incoming_message,
    format_brief_for_whatsapp,
    send_whatsapp_message,
    verify_webhook_challenge,
)

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

MAX_BATCH_COMPANIES = 5
_CSV_HEADERS = {"company", "company_name", "name", "url", "website", "domain"}


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Initialize SQLite tables on application startup."""
    init_db()
    yield


app = FastAPI(
    title="FuelON Bharat Research Agent API",
    version="0.1.0",
    description="Autonomous Company Research & Qualification Agent API.",
    lifespan=lifespan,
)

raw_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000")
allowed_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
@app.get("/health")
def health_check() -> dict[str, str]:
    """Liveness check endpoint."""
    return {"status": "ok", "service": "fuelon-bharat-research-agent"}


@app.post("/api/research", response_model=CompanyBrief)
def research_single_company(payload: ResearchRequest) -> CompanyBrief:
    """Research a single company by name or URL, persist to SQLite, and return the brief."""
    try:
        brief = run_company_research(payload.company)
    except LLMRateLimitError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Research failed: {exc}") from exc

    return save_brief(brief)


def _parse_company_csv(raw_bytes: bytes) -> list[str]:
    """Extract up to MAX_BATCH_COMPANIES company inputs from an uploaded CSV."""
    text = raw_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.reader(io.StringIO(text))
    rows = [row for row in reader if any(cell.strip() for cell in row)]
    if not rows:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty.")

    if rows[0][0].strip().lower() in _CSV_HEADERS:
        rows = rows[1:]

    companies = [row[0].strip() for row in rows if row[0].strip()]
    if not companies:
        raise HTTPException(status_code=400, detail="No company names or URLs found in CSV.")
    if len(companies) > MAX_BATCH_COMPANIES:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum {MAX_BATCH_COMPANIES} companies allowed per batch CSV (received {len(companies)}).",
        )
    return companies


@app.post("/api/research/batch", response_model=BatchResearchResponse)
async def research_batch_csv(file: UploadFile = File(...)) -> BatchResearchResponse:
    """Upload a CSV (max 5 companies), research each company, save briefs, and return results."""
    filename = (file.filename or "").lower()
    if not filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv file.")

    companies = _parse_company_csv(await file.read())
    results: list[BatchItemResult] = []
    succeeded = 0
    failed = 0

    for company in companies:
        try:
            brief = await run_in_threadpool(run_company_research, company)
            saved = save_brief(brief)
            results.append(BatchItemResult(company_input=company, status="success", brief=saved))
            succeeded += 1
        except Exception as exc:
            results.append(BatchItemResult(company_input=company, status="error", error=str(exc)))
            failed += 1

    return BatchResearchResponse(
        total=len(companies),
        succeeded=succeeded,
        failed=failed,
        results=results,
    )


@app.get("/api/history", response_model=list[BriefHistoryItem])
def get_history(limit: int = Query(default=50, ge=1, le=200)) -> list[BriefHistoryItem]:
    """Return saved briefs ordered newest first for the history view."""
    return list_briefs(limit=limit)


@app.get("/api/history/{brief_id}", response_model=CompanyBrief)
def get_history_detail(brief_id: str) -> CompanyBrief:
    """Return a single full CompanyBrief by ID."""
    brief = get_brief(brief_id)
    if brief is None:
        raise HTTPException(status_code=404, detail="Brief not found.")
    return brief


@app.delete("/api/history/{brief_id}")
def delete_history_item(brief_id: str) -> dict[str, str]:
    """Delete a saved brief by ID."""
    if not delete_brief(brief_id):
        raise HTTPException(status_code=404, detail="Brief not found.")
    return {"status": "deleted", "id": brief_id}


@app.get("/api/export/{brief_id}")
@app.get("/api/briefs/{brief_id}/export")
@app.get("/api/history/{brief_id}/export")
def export_saved_brief(
    brief_id: str,
    format: Literal["pdf", "csv", "json"] = Query(default="pdf"),
) -> Response:
    """Export a saved brief as PDF, CSV, or JSON."""
    brief = get_brief(brief_id)
    if brief is None:
        raise HTTPException(status_code=404, detail="Brief not found.")

    slug = "".join(c if c.isalnum() or c in "-_" else "_" for c in brief.company_name.lower()).strip("_") or "brief"

    if format == "json":
        return Response(
            content=export_brief_json(brief),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{slug}.json"'},
        )
    if format == "csv":
        return Response(
            content=export_brief_csv(brief),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{slug}.csv"'},
        )

    return Response(
        content=export_brief_pdf(brief),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{slug}.pdf"'},
    )


@app.post("/api/whatsapp/send/{brief_id}", response_model=WhatsAppActionResponse)
async def send_brief_to_whatsapp(
    brief_id: str,
    payload: WhatsAppSendBody,
    simulate: bool = Query(default=False, description="Force simulator mode without calling Meta API."),
) -> WhatsAppActionResponse:
    """Format a saved brief into WhatsApp talking points and send via Cloud API or simulator."""
    brief = get_brief(brief_id)
    if brief is None:
        raise HTTPException(status_code=404, detail="Brief not found.")

    message_text = format_brief_for_whatsapp(brief)
    use_simulator = simulate or payload.simulate

    try:
        mode, raw = await send_whatsapp_message(
            to_number=payload.phone_number,
            message_text=message_text,
            simulate=use_simulator,
        )
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Meta WhatsApp API error ({exc.response.status_code}): {exc.response.text}",
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"WhatsApp network error: {exc}") from exc

    return WhatsAppActionResponse(
        mode=mode,
        status="sent" if mode == "cloud_api" else "simulated",
        to_number=payload.phone_number,
        reply_text=message_text,
        brief_id=brief.id,
        raw_response=raw,
    )


@app.get("/api/whatsapp/webhook")
def whatsapp_webhook_verify(
    hub_mode: Optional[str] = Query(default=None, alias="hub.mode"),
    hub_verify_token: Optional[str] = Query(default=None, alias="hub.verify_token"),
    hub_challenge: Optional[str] = Query(default=None, alias="hub.challenge"),
) -> PlainTextResponse:
    """Handle Meta WhatsApp Cloud API webhook verification challenge."""
    challenge = verify_webhook_challenge(hub_mode, hub_verify_token, hub_challenge)
    if challenge is None:
        raise HTTPException(status_code=403, detail="Invalid WhatsApp webhook verify token.")
    return PlainTextResponse(content=challenge)


@app.post("/api/whatsapp/webhook", response_model=WhatsAppActionResponse)
async def whatsapp_webhook_receive(
    request: Request,
    simulate: bool = Query(default=False, description="Force simulator mode for outbound reply."),
) -> WhatsAppActionResponse:
    """Handle incoming WhatsApp message (Meta Cloud API or frontend simulator) and reply with a brief."""
    try:
        payload = await request.json()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON webhook payload.") from exc

    sender, company_text, payload_simulate = extract_incoming_message(payload)

    if not sender or not company_text:
        return WhatsAppActionResponse(
            mode="simulator" if simulate else "cloud_api",
            status="ignored",
            to_number=sender,
            reply_text="No incoming text message found in webhook payload.",
            brief_id=None,
            raw_response={"ignored": True},
        )

    try:
        brief = await run_in_threadpool(run_company_research, company_text)
        saved_brief = save_brief(brief)
        reply_text = format_brief_for_whatsapp(saved_brief)
    except LLMRateLimitError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Research failed: {exc}") from exc

    try:
        mode, raw = await send_whatsapp_message(
            to_number=sender,
            message_text=reply_text,
            simulate=simulate or payload_simulate,
        )
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Meta WhatsApp API error ({exc.response.status_code}): {exc.response.text}",
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"WhatsApp network error: {exc}") from exc

    return WhatsAppActionResponse(
        mode=mode,
        status="replied" if mode == "cloud_api" else "simulated",
        to_number=sender,
        reply_text=reply_text,
        brief_id=saved_brief.id,
        raw_response=raw,
    )
