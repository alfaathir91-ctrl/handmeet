"""Meeting storage. Response shapes match the desktop commands in src-tauri/src/api/api.rs."""

import uuid
from datetime import datetime, timezone
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from .database import Database

router = APIRouter(prefix="/api/meetings")

CONTEXT_CHARS = 100
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class TranscriptSegment(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    text: str
    timestamp: str
    audio_start_time: float | None = None
    audio_end_time: float | None = None
    duration: float | None = None


class CreateMeeting(BaseModel):
    title: Title
    transcripts: list[TranscriptSegment] = []


class RenameMeeting(BaseModel):
    title: Title


class SearchMeetings(BaseModel):
    query: str = Field(max_length=500)


def _database(request: Request) -> Database:
    return request.app.state.database


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _not_found(meeting_id: str) -> HTTPException:
    return HTTPException(404, f"Meeting not found: {meeting_id}")


def _segment(row: Any) -> dict[str, Any]:
    segment = {"id": row["id"], "text": row["transcript"], "timestamp": row["timestamp"]}
    for key in ("audio_start_time", "audio_end_time", "duration"):
        if row[key] is not None:
            segment[key] = row[key]
    return segment


def _match_context(transcript: str, query: str) -> str:
    index = max(transcript.lower().find(query.lower()), 0)
    start = max(index - CONTEXT_CHARS, 0)
    end = min(index + len(query) + CONTEXT_CHARS, len(transcript))
    return ("..." if start else "") + transcript[start:end] + ("..." if end < len(transcript) else "")


@router.get("")
def list_meetings(request: Request) -> list[dict[str, Any]]:
    with _database(request).connect() as db:
        rows = db.execute("SELECT id, title FROM meetings ORDER BY created_at DESC, rowid DESC")
        return [dict(row) for row in rows]


@router.post("", status_code=201)
def create_meeting(request: Request, body: CreateMeeting) -> dict[str, str]:
    meeting_id = f"meeting-{uuid.uuid4()}"
    now = _now()
    with _database(request).transaction() as db:
        db.execute(
            "INSERT INTO meetings (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
            (meeting_id, body.title, now, now),
        )
        db.executemany(
            "INSERT INTO transcripts (id, meeting_id, transcript, timestamp, audio_start_time,"
            " audio_end_time, duration) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [
                (
                    f"transcript-{uuid.uuid4()}",
                    meeting_id,
                    segment.text,
                    segment.timestamp,
                    segment.audio_start_time,
                    segment.audio_end_time,
                    segment.duration,
                )
                for segment in body.transcripts
            ],
        )
    return {"meeting_id": meeting_id}


# POST, so the search text never appears in a URL, the browser history or a log.
@router.post("/search")
def search_meetings(request: Request, body: SearchMeetings) -> list[dict[str, str]]:
    """Returns the first matching line of each meeting, newest meeting first."""
    query = body.query.strip()
    if not query:
        return []
    results: dict[str, dict[str, str]] = {}
    with _database(request).connect() as db:
        rows = db.execute(
            "SELECT m.id, m.title, t.transcript, t.timestamp"
            " FROM meetings m JOIN transcripts t ON t.meeting_id = m.id"
            " WHERE instr(LOWER_UNICODE(t.transcript), ?) > 0"
            " ORDER BY m.created_at DESC, m.rowid DESC, t.audio_start_time, t.rowid",
            (query.lower(),),
        )
        for row in rows:
            if row["id"] not in results:
                results[row["id"]] = {
                    "id": row["id"],
                    "title": row["title"],
                    "matchContext": _match_context(row["transcript"], query),
                    "timestamp": row["timestamp"],
                }
    return list(results.values())


@router.get("/{meeting_id}")
def get_meeting(request: Request, meeting_id: str) -> dict[str, Any]:
    with _database(request).connect() as db:
        meeting = db.execute("SELECT * FROM meetings WHERE id = ?", (meeting_id,)).fetchone()
        if meeting is None:
            raise _not_found(meeting_id)
        rows = db.execute(
            "SELECT * FROM transcripts WHERE meeting_id = ? ORDER BY audio_start_time, rowid",
            (meeting_id,),
        )
        return {**dict(meeting), "transcripts": [_segment(row) for row in rows]}


@router.get("/{meeting_id}/metadata")
def get_metadata(request: Request, meeting_id: str) -> dict[str, Any]:
    with _database(request).connect() as db:
        meeting = db.execute("SELECT * FROM meetings WHERE id = ?", (meeting_id,)).fetchone()
    if meeting is None:
        raise _not_found(meeting_id)
    return dict(meeting)


@router.get("/{meeting_id}/transcripts")
def get_transcripts(
    request: Request,
    meeting_id: str,
    limit: Annotated[int, Query(ge=0, le=1_000_000)] = 100,
    offset: Annotated[int, Query(ge=0, le=1_000_000_000)] = 0,
) -> dict[str, Any]:
    with _database(request).connect() as db:
        total = db.execute(
            "SELECT COUNT(*) FROM transcripts WHERE meeting_id = ?", (meeting_id,)
        ).fetchone()[0]
        rows = db.execute(
            "SELECT * FROM transcripts WHERE meeting_id = ?"
            " ORDER BY audio_start_time, rowid LIMIT ? OFFSET ?",
            (meeting_id, limit, offset),
        ).fetchall()
    return {
        "transcripts": [_segment(row) for row in rows],
        "total_count": total,
        "has_more": offset + len(rows) < total,
    }


@router.put("/{meeting_id}/title", status_code=204)
def rename_meeting(request: Request, meeting_id: str, body: RenameMeeting) -> None:
    with _database(request).transaction() as db:
        updated = db.execute(
            "UPDATE meetings SET title = ?, updated_at = ? WHERE id = ?",
            (body.title, _now(), meeting_id),
        )
        if updated.rowcount == 0:
            raise _not_found(meeting_id)


@router.delete("/{meeting_id}", status_code=204)
def delete_meeting(request: Request, meeting_id: str) -> None:
    with _database(request).transaction() as db:
        # Transcripts go with it through ON DELETE CASCADE.
        if db.execute("DELETE FROM meetings WHERE id = ?", (meeting_id,)).rowcount == 0:
            raise _not_found(meeting_id)
