"""Meta WhatsApp Cloud API sender and webhook / simulator helpers."""

from __future__ import annotations

import os
from typing import Any, Literal, Optional

import httpx

from app.schemas import CompanyBrief


def format_brief_for_whatsapp(brief: CompanyBrief) -> str:
    """Format a CompanyBrief into concise WhatsApp sales talking points."""
    lines = [
        f"*FuelON Bharat Brief: {brief.company_name}*",
        f"Model: *{brief.classification.business_model}* ({brief.classification.confidence})",
        f"Overview: {brief.profile.summary.value}",
        f"Size: {brief.profile.size.value} | Locations: {brief.profile.locations.value}",
    ]

    if brief.profile.competitors:
        competitors = ", ".join(comp.name for comp in brief.profile.competitors[:3])
        lines.append(f"Competitors: {competitors}")

    if brief.profile.decision_makers:
        contacts = ", ".join(f"{dm.name} ({dm.role})" for dm in brief.profile.decision_makers[:3])
        lines.append(f"Decision-Makers: {contacts}")
    else:
        lines.append("Decision-Makers: Not found")

    if brief.meeting_prep.discovery_questions:
        lines.append("")
        lines.append("*Discovery Questions:*")
        for idx, dq in enumerate(brief.meeting_prep.discovery_questions[:3], start=1):
            lines.append(f"{idx}. {dq.question}")

    if brief.meeting_prep.objections:
        lines.append("")
        lines.append("*Key Objection & Response:*")
        top_obj = brief.meeting_prep.objections[0]
        lines.append(f"- Objection: {top_obj.objection}")
        lines.append(f"- Counter: {top_obj.suggested_response}")

    if brief.sources:
        lines.append("")
        lines.append(f"Source: {brief.sources[0].source_url}")

    return "\n".join(lines)


def build_cloud_api_payload(to_number: str, message_text: str) -> dict[str, Any]:
    """Build the exact Meta WhatsApp Cloud API text message JSON payload."""
    cleaned_number = to_number.strip().lstrip("+").replace(" ", "")
    return {
        "messaging_product": "whatsapp",
        "to": cleaned_number,
        "type": "text",
        "text": {"body": message_text[:4096]},
    }


async def send_whatsapp_message(
    to_number: str,
    message_text: str,
    simulate: bool = False,
) -> tuple[Literal["cloud_api", "simulator"], dict[str, Any]]:
    """Send a message via Meta WhatsApp Cloud API, or return simulated payload."""
    payload = build_cloud_api_payload(to_number, message_text)
    token = os.getenv("WHATSAPP_TOKEN", "").strip()
    phone_number_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip()

    if simulate or not token or not phone_number_id:
        reason = (
            "Requested simulate=true."
            if simulate
            else "WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID not configured."
        )
        return "simulator", {
            "simulated": True,
            "reason": reason,
            "endpoint": f"https://graph.facebook.com/v21.0/{phone_number_id or '<PHONE_NUMBER_ID>'}/messages",
            "payload": payload,
        }

    url = f"https://graph.facebook.com/v21.0/{phone_number_id}/messages"
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }

    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.post(url, headers=headers, json=payload)
        response.raise_for_status()
        return "cloud_api", response.json()


def verify_webhook_challenge(
    mode: Optional[str],
    token: Optional[str],
    challenge: Optional[str],
) -> Optional[str]:
    """Validate Meta WhatsApp Cloud API GET webhook verification challenge."""
    expected_token = os.getenv("WHATSAPP_VERIFY_TOKEN", "fuelon-verify-token").strip()
    if mode == "subscribe" and token == expected_token and challenge is not None:
        return challenge
    return None


def extract_incoming_message(payload: dict[str, Any]) -> tuple[Optional[str], Optional[str], bool]:
    """Extract (sender, message_text, simulate) from either simulator or Meta webhook payload."""
    # 1. Built-in frontend simulator JSON shape: {"from_number": "...", "message": "...", "simulate": true}
    if "message" in payload:
        msg_text = str(payload.get("message") or "").strip()
        sender = str(payload.get("from_number") or "+919999999999").strip()
        simulate = bool(payload.get("simulate", True))
        return (sender or None), (msg_text or None), simulate

    # 2. Official Meta WhatsApp Cloud API webhook payload
    try:
        entries = payload.get("entry", [])
        changes = entries[0].get("changes", [])
        value = changes[0].get("value", {})
        messages = value.get("messages", [])
        if not messages:
            return None, None, False
        msg = messages[0]
        sender = msg.get("from")
        text_body = msg.get("text", {}).get("body")
        return (sender.strip() if sender else None), (text_body.strip() if text_body else None), False
    except (IndexError, KeyError, TypeError, AttributeError):
        return None, None, False
