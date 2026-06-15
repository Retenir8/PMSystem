from __future__ import annotations

import asyncio

from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from app.db.base import Base
from app.db.session import engine

EXTENSION_STATEMENTS = (
    "CREATE EXTENSION IF NOT EXISTS vector",
    "CREATE EXTENSION IF NOT EXISTS postgis",
    'CREATE EXTENSION IF NOT EXISTS "uuid-ossp"',
)


async def create_extensions(connection: AsyncConnection) -> None:
    for statement in EXTENSION_STATEMENTS:
        await connection.execute(text(statement))


async def wait_for_database(
    database_engine: AsyncEngine,
    *,
    max_attempts: int = 15,
    delay_seconds: float = 2.0,
) -> None:
    last_error: OperationalError | None = None

    for attempt in range(1, max_attempts + 1):
        try:
            async with database_engine.connect() as connection:
                await connection.execute(text("SELECT 1"))
            return
        except OperationalError as exc:
            last_error = exc
            if attempt == max_attempts:
                break
            await asyncio.sleep(delay_seconds)

    if last_error is not None:
        raise last_error


async def initialize_database(
    engine_override: AsyncEngine | None = None,
) -> None:
    database_engine = engine_override or engine
    await wait_for_database(database_engine)

    async with database_engine.begin() as connection:
        await create_extensions(connection)
        await connection.run_sync(Base.metadata.create_all)


if __name__ == "__main__":
    asyncio.run(initialize_database())
