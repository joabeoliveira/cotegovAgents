import asyncpg

from cotegov_api.config import get_settings


async def check_database_connection() -> None:
    connection = await asyncpg.connect(
        get_settings().database_url,
        timeout=2,
    )
    try:
        await connection.fetchval("SELECT 1")
    finally:
        await connection.close()
