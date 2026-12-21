"""Centralized application settings loaded from environment / `.env`."""

import base64
from functools import lru_cache
import json
from pathlib import Path
import re
from typing import Annotated

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

# Repo root (backend/app/core/config.py -> parents[3] == repo root)
_REPO_ROOT = Path(__file__).resolve().parents[3]
_ROOT_ENV = _REPO_ROOT / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(_ROOT_ENV), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # App
    app_env: str = "development"
    log_level: str = "INFO"
    cors_origins: Annotated[list[str], NoDecode] = Field(default_factory=lambda: ["http://localhost:3000"])
    encryption_key: SecretStr = SecretStr("")

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _parse_cors_origins(cls, v: object) -> list[str]:
        if v is None:
            return ["http://localhost:3000"]
        if isinstance(v, list):
            return [str(x).strip().rstrip("/") for x in v if str(x).strip()]
        if isinstance(v, str):
            raw = v.strip()
            if not raw:
                return ["http://localhost:3000"]
            if raw.startswith("["):
                try:
                    parsed = json.loads(raw)
                    if isinstance(parsed, list):
                        return [str(x).strip().rstrip("/") for x in parsed if str(x).strip()]
                except json.JSONDecodeError:
                    pass
            return [part.strip().rstrip("/") for part in raw.split(",") if part.strip()]
        return ["http://localhost:3000"]

    # Infrastructure
    database_url: str = "postgresql+asyncpg://calibrate:calibrate@localhost:5432/calibrate"
    redis_url: str = "redis://localhost:6379/0"
    worker_poll_delay_seconds: float = 3.0
    worker_health_check_interval: int = 3600

    # GitHub App
    github_app_id: str = ""
    github_app_slug: str = ""  # the app's URL name: github.com/apps/<slug>
    github_app_client_id: str = ""
    github_app_client_secret: SecretStr = SecretStr("")
    github_app_webhook_secret: SecretStr = SecretStr("")
    github_app_private_key_path: str = ""
    github_app_private_key: SecretStr = SecretStr("")
    github_api_url: str = "https://api.github.com"

    # GitHub MCP server (Streamable HTTP)
    github_mcp_url: str = "http://localhost:8082/mcp"

    # LLM provider (Google Gemini only, for now)
    google_api_key: SecretStr = SecretStr("")
    # Tiered inference (SRS 4.3): cheap model for triage/formatting, stronger for patching
    gemini_fast_model: str = "gemini-3.5-flash-lite"
    gemini_reasoning_model: str = "gemini-3.5-flash"

    # Guardrail constants (see SRS 4.2 / FR-6.3 / 4.2 idempotency)
    branch_prefix: str = "calibrate/opt-"
    max_revision_rounds: int = 5
    max_code_loss_ratio: float = 0.20
    webhook_idempotency_ttl_seconds: int = 24 * 60 * 60

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    def load_private_key_pem(self) -> str:
        """Return the GitHub App private key PEM from env or file path.

        Handles raw multi-line PEMs, `\\n`-escaped single-line PEMs, quoted strings,
        space-collapsed PEMs (common when pasting into Render's env UI), and base64-encoded PEMs.
        """
        inline = self.github_app_private_key.get_secret_value().strip()
        if inline:
            if len(inline) >= 2 and inline[0] == inline[-1] and inline[0] in ("'", '"'):
                inline = inline[1:-1].strip()
            # Base64-encoded PEM (starts with base64("-----BEGIN"))
            if inline.startswith("LS0tLS1CRUdJTi"):
                try:
                    inline = base64.b64decode(inline).decode("utf-8").strip()
                except Exception:
                    pass
            pem = inline.replace("\\r\\n", "\n").replace("\\n", "\n").replace("\r\n", "\n").strip()
            # Reconstruct PEM if newlines were flattened into spaces on paste
            m = re.match(
                r"^(-----BEGIN [A-Z0-9 ]+-----)\s+([A-Za-z0-9+/=\s]+?)\s+(-----END [A-Z0-9 ]+-----)$",
                pem,
                re.DOTALL,
            )
            if m:
                header, body, footer = m.groups()
                clean_body = re.sub(r"\s+", "", body)
                wrapped = "\n".join(clean_body[i : i + 64] for i in range(0, len(clean_body), 64))
                return f"{header}\n{wrapped}\n{footer}\n"
            return pem + ("\n" if not pem.endswith("\n") else "")
        if self.github_app_private_key_path:
            p = Path(self.github_app_private_key_path)
            if not p.is_absolute() and not p.exists():
                p = _REPO_ROOT / p
            return p.read_text(encoding="utf-8")
        raise RuntimeError("GitHub App private key is not configured")


@lru_cache
def get_settings() -> Settings:
    return Settings()


def build_redis_settings(raw_url: str | None = None):
    """Build arq RedisSettings, auto-enabling TLS for Upstash even if `redis://` was pasted."""
    from arq.connections import RedisSettings

    dsn = (raw_url if raw_url is not None else get_settings().redis_url).strip()
    cfg = RedisSettings.from_dsn(dsn)
    if cfg.host.endswith(".upstash.io"):
        cfg.ssl = True
    return cfg
