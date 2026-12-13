import logging

import asyncpg
from fastapi import FastAPI, HTTPException

from cotegov_api.config import get_settings
from cotegov_api.database import check_database_connection

logger = logging.getLogger(__name__)
settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="API inicial para o desenvolvimento do Cotegov Agents.",
)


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
