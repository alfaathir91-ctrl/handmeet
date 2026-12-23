# HandMeet local server

The backend of HandMeet Web: one user, one computer. It stores meetings in SQLite, reports what still needs setting up, and serves the web app built in `frontend/out`. The desktop app does not use it and keeps its own database.

## Run

Needs Python 3.13. The versions in `docs/WEB_PREPARATION.md` (3.11/3.12) no longer get Windows installers.

```powershell
cd server
py -3.13 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
cd ..\frontend; pnpm build; cd ..\server
.venv\Scripts\python -m handmeet_server
```

Then open <http://localhost:5168>. Press Ctrl+C to stop.

| Variable | Default | Purpose |
| --- | --- | --- |
| `HANDMEET_PORT` | `5168` | Port on 127.0.0.1 |
| `HANDMEET_DATA_DIR` | `server/data` | Database, backups and Whisper models |

## Test

```powershell
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest
```

## API

Each call is one method of the web platform adapter (`frontend/src/platform/web.ts`). Errors are `{"detail": "..."}`.

| Call | Port method |
| --- | --- |
| `GET /api/meetings` | `meetings.list` |
| `POST /api/meetings` | `meetings.saveTranscript` |
| `POST /api/meetings/search` | `meetings.searchTranscripts` |
| `GET /api/meetings/{id}` | `meetings.get` |
| `GET /api/meetings/{id}/metadata` | `meetings.getMetadata` |
| `GET /api/meetings/{id}/transcripts?limit&offset` | `meetings.getTranscriptsPage` |
| `PUT /api/meetings/{id}/title` | `meetings.saveMeetingTitle` |
| `DELETE /api/meetings/{id}` | `meetings.deleteMeeting` |
| `GET /api/status` | `system.getServerStatus` |

Search returns the first matching line of each meeting. The desktop command returns every matching line, but the sidebar only shows the first.

## Rules to keep

- Listen on `127.0.0.1` only. `security.py` rejects other `Host` and `Origin` values, for WebSockets too.
- Never log titles, transcripts, search text or request paths. There is no access log.
- Change the schema only by appending to `MIGRATIONS` in `database.py`. An existing database is copied to `data/backups/` before any change.
- `server/data/` holds private meetings and is ignored by Git. This repository is public.
