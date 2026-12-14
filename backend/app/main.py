"""FastAPI entrypoint."""

import logging
from contextlib import asynccontextmanager

from arq import create_pool
from arq.connections import RedisSettings
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import audits, github, health, prs, repos, webhooks
from app.core.config import get_settings
from app.core.database import check_db_connection, dispose_engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    logging.basicConfig(
        level=settings.log_level,
        format="%(asctime)s %(levelname)-7s [%(name)s] %(message)s",
    )
    log = logging.getLogger("calibrate.startup")
    log.info("Starting Calibrate API env=%s", settings.app_env)

    db_ok = await check_db_connection()
    if not db_ok and settings.is_production:
        raise RuntimeError("Database unreachable; refusing to start in production")
    if not db_ok:
        log.warning("Continuing without a database (development mode); DB routes will fail")

    redis_cfg = RedisSettings.from_dsn(settings.redis_url)
    redis_cfg.conn_retries = 2  # fail fast instead of ~10s of retries
    app.state.redis = None
    try:
        app.state.redis = await create_pool(redis_cfg)
        await app.state.redis.ping()
        log.info("Redis connection OK target=%s:%s", redis_cfg.host, redis_cfg.port)
    except Exception as exc:  # noqa: BLE001
        log.error(
            "Redis connection FAILED target=%s:%s error=%s | hint: is Redis running "
            "(`docker compose up -d redis`)? On Windows prefer 127.0.0.1 over localhost in REDIS_URL",
            redis_cfg.host, redis_cfg.port, type(exc).__name__,
        )
        if settings.is_production:
            raise
        log.warning("Continuing without Redis (development mode); queue/webhook routes return 503")
        app.state.redis = None
    try:
        yield
    finally:
        if app.state.redis is not None:
            await app.state.redis.aclose()
        await dispose_engine()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Calibrate API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(health.router)
    for r in (repos.router, audits.router, prs.router, webhooks.router, github.router):
        app.include_router(r, prefix="/api/v1")
    return app


app = create_app()
