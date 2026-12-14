import uuid

from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, UserDecision


class Finding(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "findings"

    audit_run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("audit_runs.id", ondelete="CASCADE"), index=True
    )
    pr_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("pull_requests.id", ondelete="SET NULL"), index=True
    )
    category: Mapped[str] = mapped_column(String(50))
    severity: Mapped[str] = mapped_column(String(20))
    file_path: Mapped[str] = mapped_column(String(1024))
    line_start: Mapped[int] = mapped_column(Integer)
    line_end: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(255), default="")
    root_cause: Mapped[str] = mapped_column(Text, default="")
    potential_failure: Mapped[str] = mapped_column(Text, default="")
    diff_patch: Mapped[str] = mapped_column(Text, default="")  # Unified Diff
    # {"quality": str, "latency_ms": float, "cost_per_1k": float} (FR-3.2)
    predicted_impact: Mapped[dict] = mapped_column(JSONB, default=dict)
    user_decision: Mapped[str] = mapped_column(String(20), default=UserDecision.PENDING.value)
    decision_feedback: Mapped[str | None] = mapped_column(Text)  # free-form reject reason

    audit_run: Mapped["AuditRun"] = relationship(back_populates="findings")  # noqa: F821
    pull_request: Mapped["PullRequest | None"] = relationship(back_populates="findings")  # noqa: F821
