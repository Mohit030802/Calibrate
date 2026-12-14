import uuid

from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, RunStatus, RunType, TimestampMixin, UUIDPrimaryKeyMixin


class AuditRun(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "audit_runs"

    repo_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("connected_repos.id", ondelete="CASCADE"), index=True
    )
    run_type: Mapped[str] = mapped_column(String(20), default=RunType.PRE_MERGE.value)
    commit_sha: Mapped[str] = mapped_column(String(40))
    health_score: Mapped[int | None] = mapped_column(Integer)  # 0-100 (FR-7.1)
    # {"antipattern_count": int, "cost_per_1k": float, "context_packing_efficiency": float, ...}
    metrics: Mapped[dict] = mapped_column(JSONB, default=dict)
    status: Mapped[str] = mapped_column(String(20), default=RunStatus.QUEUED.value)

    repo: Mapped["ConnectedRepo"] = relationship(back_populates="audit_runs")  # noqa: F821
    findings: Mapped[list["Finding"]] = relationship(  # noqa: F821
        back_populates="audit_run", cascade="all, delete-orphan"
    )
