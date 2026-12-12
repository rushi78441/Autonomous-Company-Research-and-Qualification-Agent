"""Lightweight SQLite persistence for saved company research briefs."""

from __future__ import annotations

import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator, Optional

from app.schemas import BriefHistoryItem, CompanyBrief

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
    """Create the briefs table if it does not already exist."""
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
