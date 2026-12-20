import logging

import asyncpg
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from cotegov_api.auth import router as auth_router
from cotegov_api.bots import router as bots_router
from cotegov_api.config import get_settings
from cotegov_api.connectors import router as connectors_router
from cotegov_api.database import check_database_connection
from cotegov_api.workspace import router as workspace_router

logger = logging.getLogger(__name__)
settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="0.2.0",
    description="API do Cotegov Agents com conectores governados (OAuth 2.0, tokens e HTTP/MCP).",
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
)

app.include_router(auth_router)
app.include_router(connectors_router)
app.include_router(bots_router)
app.include_router(workspace_router)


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
