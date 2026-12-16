"""Meta-compatible WhatsApp Cloud API v21.0 sender and webhook simulator."""

from __future__ import annotations

import logging
import os
from datetime import datetime, timezone
from typing import Any, Literal, Optional

import httpx

from app.schemas import CompanyBrief

logger = logging.getLogger(__name__)


def format_brief_for_whatsapp(brief: CompanyBrief) -> str:
    """Format a CompanyBrief using WhatsApp markdown with key sales talking points."""
    top_evidence = (
        brief.classification.evidence[0].value
        if brief.classification.evidence
        else brief.classification.rationale
    )
    overview = brief.profile.summary.value.splitlines()[0].strip()
    turnover = brief.profile.turnover
    turnover_line = f"{turnover.value} ({turnover.confidence})"
    if brief.profile.turnover_inr_crore is not None:
        turnover_line += f" · ~{brief.profile.turnover_inr_crore:g} Cr INR"
    probability = brief.profile.client_probability or brief.turnover_qualification or "Unknown"

    lines = [
        f"*{brief.company_name}*",
        f"• *Model:* {brief.classification.business_model} ({brief.classification.confidence}) — {top_evidence}",
        f"• *Revenue / Turnover:* {turnover_line}",
        f"• *Client Probability:* *{probability}*",
        f"• *Overview:* {overview}",
    ]

    if brief.meeting_prep.discovery_questions:
        lines.append("")
        lines.append("*Discovery Questions:*")
        for idx, dq in enumerate(brief.meeting_prep.discovery_questions[:3], start=1):
            lines.append(f"• {idx}. {dq.question}")

    if brief.meeting_prep.objections:
        lines.append("")
        lines.append("*Objections & Suggested Responses:*")
        for idx, obj in enumerate(brief.meeting_prep.objections[:2], start=1):
            lines.append(f"• *Obj {idx}:* {obj.objection}")
            lines.append(f"  *Resp:* {obj.suggested_response}")

    return "\n".join(lines)


def build_meta_payload(to_number: str, message_text: str) -> dict[str, Any]:
    """Build the exact Meta WhatsApp Cloud API v21.0 outbound text message JSON payload."""
    cleaned_number = to_number.strip().lstrip("+").replace(" ", "")
    return {
        "messaging_product": "whatsapp",
        "to": cleaned_number,
        "type": "text",
        "text": {"body": message_text[:4096]},
    }


async def send_whatsapp_message(to_number: str, message_text: str) -> dict[str, Any]:
    """Send via WHATSAPP_WEBHOOK_URL if configured, else run in pure simulator mode."""
    payload = build_meta_payload(to_number, message_text)
    webhook_url = os.getenv("WHATSAPP_WEBHOOK_URL", "").strip()
    token = os.getenv("WHATSAPP_TOKEN", "").strip()
    timestamp = datetime.now(timezone.utc).isoformat()
    mode: Literal["simulator", "webhook"] = "simulator"

    if webhook_url.startswith("http"):
        mode = "webhook"
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                response = await client.post(webhook_url, headers=headers, json=payload)
                response.raise_for_status()
        except httpx.HTTPError as exc:
            logger.warning("WhatsApp webhook POST to %s failed: %s", webhook_url, exc)

    return {
        "direction": "outbound",
        "mode": mode,
        "to": to_number,
        "message": message_text,
        "timestamp": timestamp,
        "meta_payload": payload,
    }


def verify_webhook_challenge(
    mode: Optional[str],
    token: Optional[str],
    challenge: Optional[str],
) -> Optional[str]:
    """Validate Meta WhatsApp Cloud API GET webhook verification challenge."""
    expected_token = os.getenv("WHATSAPP_VERIFY_TOKEN", "fuelon_verify_123").strip()
    if mode == "subscribe" and token == expected_token and challenge is not None:
        return challenge
    return None


def extract_incoming_message(payload: dict[str, Any]) -> tuple[Optional[str], Optional[str]]:
    """Extract (sender, company_name) from Meta webhook JSON or simulator payload."""
    # 1. Official Meta WhatsApp Cloud API incoming webhook structure
    try:
        entries = payload.get("entry", [])
        changes = entries[0].get("changes", [])
        value = changes[0].get("value", {})
        messages = value.get("messages", [])
        if messages:
            msg = messages[0]
            sender = str(msg.get("from") or "").strip() or None
            body = str(msg.get("text", {}).get("body") or "").strip() or None
            if sender and body:
                return sender, body
    except (IndexError, KeyError, TypeError, AttributeError):
        pass

    # 2. Simple simulator payload fallback: {"from": "919999999999", "company_name": "Razorpay"}
    sender = str(payload.get("from") or payload.get("from_number") or "").strip() or None
    company = (
        str(
            payload.get("company_name")
            or payload.get("message")
            or payload.get("company")
            or ""
        ).strip()
        or None
    )
    return sender, company
