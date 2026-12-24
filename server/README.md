# HandMeet local server

The backend of HandMeet Web: one user, one computer. It stores meetings in SQLite, downloads and runs the transcription models, reports what still needs setting up, and serves the web app built in `frontend/out`. The desktop app does not use it and keeps its own database.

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
| `HANDMEET_DATA_DIR` | `server/data` | Database, backups, imported audio, models and the transcription programs |

## Test

```powershell
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest
```

`tests/test_real_engine.py` downloads the real programs and the smallest model (about 260 MB), so it only runs when `HANDMEET_REAL_ENGINE=1`. CI runs it on every push.

## Transcription

- `models.py` holds the list of models. A model is downloaded in the app, under Settings > Transcription. The first download also gets [whisper.cpp](https://github.com/ggml-org/whisper.cpp), a speech detector and FFmpeg. All URLs, sizes and checksums are fixed in the code.
- `downloads.py` continues a broken download, checks every file before it is used and keeps 2 GB of the disk free. It knows nothing about Whisper, so other kinds of models can use it.
- `jobs.py` runs one transcription at a time. FFmpeg and Whisper are separate programs that end after each job, which frees their memory.
- Models the desktop app downloaded to `%APPDATA%\com.meetily.ai\models` are used from there. That folder is never changed.
- Imported audio is kept in `data/recordings/`. Retranscribing only reads it.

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
| `GET /api/models/whisper` | `models.whisper.getAvailableModels` |
| `POST /api/models/whisper/{name}/download` | `models.whisper.downloadModel` |
| `DELETE /api/models/whisper/{name}/download` | `models.whisper.cancelDownload` |
| `DELETE /api/models/whisper/{name}` | `models.whisper.deleteCorruptedModel` |
| `GET`, `PUT /api/settings/transcription` | `settings.getTranscriptConfig`, `saveTranscriptConfig` |
| `POST /api/import`, then `PUT /api/import/{job_id}/audio` | `audioImport.startImport` |
| `POST /api/meetings/{id}/retranscribe` | `transcripts.startRetranscription` |
| `GET /api/jobs/current` | Events of imports and retranscriptions |
| `DELETE /api/jobs/{id}` | `audioImport.cancelImport`, `transcripts.cancelRetranscription` |

Search returns the first matching line of each meeting. The desktop command returns every matching line, but the sidebar only shows the first.

## Rules to keep

- Listen on `127.0.0.1` only. `security.py` rejects other `Host` and `Origin` values, for WebSockets too.
- Never log titles, transcripts, search text or request paths. There is no access log.
- The output of FFmpeg and Whisper can hold meeting text. Do not print it.
- Change the schema only by appending to `MIGRATIONS` in `database.py`. An existing database is copied to `data/backups/` before any change.
- `server/data/` holds private meetings and is ignored by Git. This repository is public.
