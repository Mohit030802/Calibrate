"""Async SQLAlchemy engine, session dependency and connection health logging."""

import asyncio
import logging
import time
from collections.abc import AsyncIterator

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings

logger = logging.getLogger("calibrate.db")

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def safe_db_target() -> str:
    """`user@host:port/db` with the password never included (safe to log)."""
    url = make_url(get_settings().database_url)
    return f"{url.username}@{url.host}:{url.port}/{url.database}"


def get_engine() -> AsyncEngine:
    global _engine, _session_factory
    if _engine is None:
        _engine = create_async_engine(get_settings().database_url, pool_pre_ping=True)
        _session_factory = async_sessionmaker(_engine, expire_on_commit=False)
        logger.info("DB engine created target=%s driver=asyncpg", safe_db_target())
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    get_engine()
    assert _session_factory is not None
    return _session_factory


async def get_db() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency yielding a request-scoped session."""
    async with get_session_factory()() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            logger.exception("DB session rolled back target=%s", safe_db_target())
            await session.rollback()
            raise


async def check_db_connection(retries: int = 3, base_delay: float = 1.0) -> bool:
    """Run `SELECT 1` with retries, logging each attempt. Never logs the password.

    Returns True on success, False if all attempts fail.
    """
    target = safe_db_target()
    engine = get_engine()
    for attempt in range(1, retries + 1):
        started = time.perf_counter()
        try:
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
                version = (await conn.execute(text("SHOW server_version"))).scalar_one()
            elapsed_ms = (time.perf_counter() - started) * 1000
            logger.info("DB connection OK target=%s postgres=%s latency=%.0fms", target, version, elapsed_ms)
            return True
        except Exception as exc:  # noqa: BLE001
            logger.error(
                "DB connection FAILED attempt=%d/%d target=%s error=%s: %s%s",
                attempt,
                retries,
                target,
                type(exc).__name__,
                str(exc).splitlines()[0] if str(exc) else "",
                f" | hint: {_hint(exc)}" if _hint(exc) else "",
            )
            if attempt < retries:
                await asyncio.sleep(base_delay * 2 ** (attempt - 1))
    return False


def _hint(exc: Exception) -> str:
    name = type(exc).__name__
    msg = str(exc).lower()
    if "password authentication failed" in msg or name == "InvalidPasswordError":
        return "check POSTGRES_USER/POSTGRES_PASSWORD and that DATABASE_URL uses the same user/password"
    if "does not exist" in msg:
        return "database/role missing; check POSTGRES_DB and DATABASE_URL"
    if isinstance(exc, (ConnectionRefusedError, OSError)) or "connect call failed" in msg:
        return "is Postgres running? try `docker compose up -d postgres`"
    return ""


async def dispose_engine() -> None:
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
        logger.info("DB engine disposed")
    _engine = None
    _session_factory = None
