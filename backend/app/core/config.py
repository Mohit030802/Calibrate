"""Centralized application settings loaded from environment / `.env`."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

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
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:3000"])
    encryption_key: SecretStr = SecretStr("")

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
        """Return the GitHub App private key PEM from env or file path."""
        inline = self.github_app_private_key.get_secret_value()
        if inline:
            return inline.replace("\\n", "\n")
        if self.github_app_private_key_path:
            p = Path(self.github_app_private_key_path)
            if not p.is_absolute() and not p.exists():
                p = _REPO_ROOT / p
            return p.read_text(encoding="utf-8")
        raise RuntimeError("GitHub App private key is not configured")


@lru_cache
def get_settings() -> Settings:
    return Settings()
