"""Security helpers: GitHub App JWT, webhook signature verification, redaction, encryption."""

import base64
import hashlib
import hmac
import os
import re
import time

import jwt
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import get_settings


def create_github_app_jwt(ttl_seconds: int = 540) -> str:
    """Create an RS256 GitHub App JWT (GitHub max lifetime is 10 minutes)."""
    settings = get_settings()
    now = int(time.time())
    payload = {"iat": now - 60, "exp": now + ttl_seconds, "iss": settings.github_app_id}
    return jwt.encode(payload, settings.load_private_key_pem(), algorithm="RS256")


def verify_webhook_signature(body: bytes, signature_header: str | None, secret: str) -> bool:
    """Validate `X-Hub-Signature-256` (HMAC SHA-256) using constant-time comparison."""
    if not signature_header or not secret or not signature_header.startswith("sha256="):
        return False
    expected = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_header)


# --- Secret redaction (STUB: Phase 4 hardens and extends the pattern set) ---
_REDACTION_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"sk-[A-Za-z0-9_\-]{20,}"),  # OpenAI-style
    re.compile(r"sk-ant-[A-Za-z0-9_\-]{20,}"),  # Anthropic-style
    re.compile(r"gh[pousr]_[A-Za-z0-9]{36,}"),  # GitHub tokens
    re.compile(r"AIza[0-9A-Za-z_\-]{35}"),  # Google API keys
    re.compile(r"\b[a-z][a-z0-9+.\-]*://[^\s:@/]+:[^\s@/]+@[^\s]+"),  # URIs with credentials
]


def redact_secrets(text: str, placeholder: str = "[REDACTED]") -> str:
    """Mask known credential patterns before text is sent to an LLM provider (stub)."""
    for pattern in _REDACTION_PATTERNS:
        text = pattern.sub(placeholder, text)
    return text


# --- AES-256-GCM at-rest encryption (STUB: key management is Phase 4) ---
def _key() -> bytes:
    raw = get_settings().encryption_key.get_secret_value()
    key = hashlib.sha256(raw.encode()).digest() if raw else b""
    if not key:
        raise RuntimeError("ENCRYPTION_KEY is not configured")
    return key


def encrypt_secret(plaintext: str) -> str:
    nonce = os.urandom(12)
    ct = AESGCM(_key()).encrypt(nonce, plaintext.encode(), None)
    return base64.urlsafe_b64encode(nonce + ct).decode()


def decrypt_secret(token: str) -> str:
    raw = base64.urlsafe_b64decode(token.encode())
    return AESGCM(_key()).decrypt(raw[:12], raw[12:], None).decode()
