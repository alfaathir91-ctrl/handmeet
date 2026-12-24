import mimetypes
import os
import shutil
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.staticfiles import StaticFiles
from starlette.types import Scope

from . import jobs, meetings, models, status, transcription
from .config import Config
from .database import Database
from .downloads import Downloads
from .engine import Engine
from .jobs import Jobs
from .models import ModelStore
from .security import LocalOnlyMiddleware
from .status import DISK_MINIMUM_BYTES
from .transcription import Transcriber

# Windows can map these to text/plain in the registry, and browsers then refuse to run them.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")


class NextStaticFiles(StaticFiles):
    """Serves the Next.js export, where the page /settings is the file settings.html."""

    def lookup_path(self, path: str) -> tuple[str, os.stat_result | None]:
        full_path, stat_result = super().lookup_path(path)
        if stat_result is None and not os.path.splitext(path)[1]:
            return super().lookup_path(f"{path}.html")
        return full_path, stat_result

    async def get_response(self, path: str, scope: Scope):
        response = await super().get_response(path, scope)
        if response.headers.get("content-type", "").startswith("text/html"):
            # Otherwise the browser may keep opening the previous version after an update.
            response.headers["Cache-Control"] = "no-cache"
        return response


def create_app(config: Config) -> FastAPI:
    database = Database(config)
    engine = Engine(config)
    downloads = Downloads(config.data_dir, DISK_MINIMUM_BYTES)
    model_store = ModelStore(config, engine, downloads)
    job_runner = Jobs()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        database.migrate()
        shutil.rmtree(config.incoming_dir, ignore_errors=True)
        yield
        job_runner.stop()
        downloads.stop()

    # No interactive docs: they load scripts from a CDN.
    app = FastAPI(title="HandMeet", lifespan=lifespan, openapi_url=None)
    app.state.config = config
    app.state.database = database
    app.state.engine = engine
    app.state.models = model_store
    app.state.jobs = job_runner
    app.state.transcriber = Transcriber(config, database, engine, model_store, job_runner)
    app.add_middleware(LocalOnlyMiddleware, config=config)
    app.include_router(meetings.router)
    app.include_router(status.router)
    app.include_router(models.router)
    app.include_router(jobs.router)
    app.include_router(transcription.router)

    @app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    def unknown_api(path: str) -> None:
        raise HTTPException(404, "Not found")

    @app.exception_handler(RequestValidationError)
    async def invalid_request(_request: Request, error: RequestValidationError) -> JSONResponse:
        # The default answer repeats the submitted values, which can be meeting text.
        first = error.errors()[0]
        field = ".".join(str(part) for part in first["loc"][1:])
        return JSONResponse({"detail": f"Invalid {field or 'request'}: {first['msg']}"}, 422)

    @app.exception_handler(Exception)
    async def unexpected_error(_request: Request, _error: Exception) -> JSONResponse:
        return JSONResponse({"detail": "HandMeet server error. See the server window."}, 500)

    if config.static_dir.is_dir():
        app.mount("/", NextStaticFiles(directory=config.static_dir, html=True))
    else:

        @app.get("/")
        def not_built() -> JSONResponse:
            return JSONResponse(
                {"detail": "The web app is not built yet. Run `pnpm build` in frontend/."}, 503
            )

    return app
