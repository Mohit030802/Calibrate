"""SQLAlchemy 2.0 declarative base, shared mixins and domain enums."""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class UUIDPrimaryKeyMixin:
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class RunType(enum.StrEnum):
    PRE_MERGE = "PRE_MERGE"
    POST_MERGE = "POST_MERGE"


class RunStatus(enum.StrEnum):
    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    BLOCKED = "BLOCKED"  # e.g. exposed secrets found in pre-flight (FR-2.2)


class Severity(enum.StrEnum):
    CRITICAL = "CRITICAL"
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"


class FindingCategory(enum.StrEnum):
    """Five audit domains (FR-3.1)."""

    PROMPT_ENGINEERING = "PROMPT_ENGINEERING"
    CONTEXT_TOKEN_OPTIMIZATION = "CONTEXT_TOKEN_OPTIMIZATION"
    RAG_RETRIEVAL_INTEGRITY = "RAG_RETRIEVAL_INTEGRITY"
    AGENTIC_ROUTING_TOOL_SCHEMAS = "AGENTIC_ROUTING_TOOL_SCHEMAS"
    AI_SECURITY_COST_GOVERNANCE = "AI_SECURITY_COST_GOVERNANCE"


class UserDecision(enum.StrEnum):
    PENDING = "PENDING"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"
    DEFERRED = "DEFERRED"


class PRStatus(enum.StrEnum):
    OPEN = "OPEN"
    MERGED = "MERGED"
    CLOSED = "CLOSED"
