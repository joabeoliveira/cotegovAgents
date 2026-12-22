import logging
import os
import secrets
import time
from contextlib import asynccontextmanager

import asyncpg
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from cotegov_api.auth import router as auth_router
from cotegov_api.bots import request_correlation_id, router as bots_router
from cotegov_api.config import get_settings
from cotegov_api.connectors import router as connectors_router
from cotegov_api.database import check_database_connection
from cotegov_api.metrics import metrics_collector, router as metrics_router
from cotegov_api.price_map import router as price_map_router
from cotegov_api.scheduler import start_scheduler, stop_scheduler
from cotegov_api.workspace import router as workspace_router

logger = logging.getLogger(__name__)
settings = get_settings()

@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not os.getenv("PYTEST_CURRENT_TEST"):
        await start_scheduler()
    try:
        yield
    finally:
        await stop_scheduler()


app = FastAPI(
    title=settings.app_name,
    version="0.2.0",
    description="API do Cotegov Agents com conectores governados (OAuth 2.0, tokens e HTTP/MCP).",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:53000",
        "http://127.0.0.1:53000",
        settings.web_public_url,
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID"],
)

@app.middleware("http")
async def record_http_metrics(request: Request, call_next):
    incoming_req_id = (request.headers.get("X-Request-ID") or "").strip()
    req_id = incoming_req_id or f"req-{secrets.token_hex(6)}"
    token = request_correlation_id.set(req_id)
    start = time.perf_counter()
    status_code = 500
    try:
        response = await call_next(request)
        response.headers["X-Request-ID"] = req_id
        status_code = response.status_code
        return response
    finally:
        request_correlation_id.reset(token)
        duration_ms = (time.perf_counter() - start) * 1000.0
        if not request.url.path.startswith("/api/v1/metrics"):
            metrics_collector.record(
                method=request.method,
                path=request.url.path,
                status_code=status_code,
                duration_ms=duration_ms,
            )


app.include_router(auth_router)
app.include_router(connectors_router)
app.include_router(bots_router)
app.include_router(workspace_router)
app.include_router(price_map_router)
app.include_router(metrics_router)


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "api"}


@app.get("/ready", tags=["health"])
async def readiness() -> dict[str, str]:
    try:
        await check_database_connection()
    except (asyncpg.PostgresError, OSError, TimeoutError, ValueError) as error:
        logger.warning("Readiness check failed: %s", type(error).__name__)
        raise HTTPException(
            status_code=503,
            detail={"status": "not_ready", "dependency": "database"},
        ) from error

    return {"status": "ready", "database": "ok"}
