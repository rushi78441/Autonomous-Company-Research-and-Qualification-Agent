"""Lightweight SQLite persistence for saved company research briefs."""

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, Literal, Optional

from app.schemas import BriefHistoryItem, CompanyBrief, WhatsAppMessageRecord

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "brief_history.db"


def get_db_path() -> Path:
    """Resolve the SQLite database path from DATABASE_PATH or default to backend/brief_history.db."""
    configured = os.getenv("DATABASE_PATH", "").strip()
    if not configured:
        return DEFAULT_DB_PATH
    path = Path(configured)
    if not path.is_absolute():
        return Path(__file__).resolve().parent.parent / path
    return path


@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:
    """Open a SQLite connection with Row access, commit on exit, and close cleanly."""
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    """Create the briefs and whatsapp_messages tables if they do not already exist."""
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS briefs (
                id TEXT PRIMARY KEY,
                company_name TEXT NOT NULL,
                created_at TEXT NOT NULL,
                brief_json TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS whatsapp_messages (
                id TEXT PRIMARY KEY,
                direction TEXT NOT NULL,
                phone TEXT NOT NULL,
                message TEXT NOT NULL,
                brief_id TEXT,
                meta_payload_json TEXT,
                timestamp TEXT NOT NULL
            )
            """
        )


def save_brief(brief: CompanyBrief) -> CompanyBrief:
    """Persist a validated CompanyBrief as JSON and return it with id and created_at set."""
    brief_id = brief.id or str(uuid.uuid4())
    created_at = brief.created_at or datetime.now(timezone.utc).isoformat()
    stored = brief.model_copy(update={"id": brief_id, "created_at": created_at})

    with get_connection() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO briefs (id, company_name, created_at, brief_json)
            VALUES (?, ?, ?, ?)
            """,
            (stored.id, stored.company_name, stored.created_at, stored.model_dump_json()),
        )
    return stored


def get_brief(brief_id: str) -> Optional[CompanyBrief]:
    """Retrieve and deserialize a saved CompanyBrief by ID, or None if missing."""
    with get_connection() as conn:
        row = conn.execute(
            "SELECT brief_json FROM briefs WHERE id = ?",
            (brief_id,),
        ).fetchone()

    if row is None:
        return None
    return CompanyBrief.model_validate_json(row["brief_json"])


def list_briefs(limit: int = 50) -> list[BriefHistoryItem]:
    """List saved briefs ordered newest first."""
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT brief_json
            FROM briefs
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()

    items: list[BriefHistoryItem] = []
    for row in rows:
        brief = CompanyBrief.model_validate_json(row["brief_json"])
        items.append(
            BriefHistoryItem(
                id=brief.id or "",
                company_name=brief.company_name,
                company_input=brief.company_input,
                business_model=brief.classification.business_model,
                confidence=brief.classification.confidence,
                created_at=brief.created_at,
            )
        )
    return items


def delete_brief(brief_id: str) -> bool:
    """Delete a saved brief by ID. Returns True if a record was removed."""
    with get_connection() as conn:
        cursor = conn.execute("DELETE FROM briefs WHERE id = ?", (brief_id,))
        return cursor.rowcount > 0


def save_whatsapp_message(
    direction: Literal["inbound", "outbound"],
    phone: str,
    message: str,
    brief_id: Optional[str] = None,
    meta_payload: Optional[dict[str, Any]] = None,
    timestamp: Optional[str] = None,
) -> WhatsAppMessageRecord:
    """Persist an inbound or outbound WhatsApp message for the simulator chat log."""
    record = WhatsAppMessageRecord(
        id=str(uuid.uuid4()),
        direction=direction,
        phone=phone,
        message=message,
        brief_id=brief_id,
        meta_payload_json=json.dumps(meta_payload) if meta_payload is not None else None,
        timestamp=timestamp or datetime.now(timezone.utc).isoformat(),
    )
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO whatsapp_messages (
                id, direction, phone, message, brief_id, meta_payload_json, timestamp
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record.id,
                record.direction,
                record.phone,
                record.message,
                record.brief_id,
                record.meta_payload_json,
                record.timestamp,
            ),
        )
    return record


def list_whatsapp_messages(limit: int = 200) -> list[WhatsAppMessageRecord]:
    """Return logged WhatsApp messages in chronological order."""
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, direction, phone, message, brief_id, meta_payload_json, timestamp
            FROM whatsapp_messages
            ORDER BY timestamp ASC, rowid ASC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()

    return [
        WhatsAppMessageRecord(
            id=row["id"],
            direction=row["direction"],
            phone=row["phone"],
            message=row["message"],
            brief_id=row["brief_id"],
            meta_payload_json=row["meta_payload_json"],
            timestamp=row["timestamp"],
        )
        for row in rows
    ]


def delete_whatsapp_message(message_id: str) -> bool:
    """Delete a logged WhatsApp message by ID. Returns True if a record was removed."""
    with get_connection() as conn:
        cursor = conn.execute("DELETE FROM whatsapp_messages WHERE id = ?", (message_id,))
        return cursor.rowcount > 0
