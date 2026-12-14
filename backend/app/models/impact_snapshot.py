import uuid

from sqlalchemy import Float, ForeignKey, Integer
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ImpactSnapshot(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "impact_snapshots"

    repo_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("connected_repos.id", ondelete="CASCADE"), index=True
    )
    pre_run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("audit_runs.id", ondelete="CASCADE")
    )
    post_run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("audit_runs.id", ondelete="CASCADE")
    )
    delta_health_score: Mapped[int] = mapped_column(Integer, default=0)
    delta_cost_per_k: Mapped[float] = mapped_column(Float, default=0.0)
    delta_latency_ms: Mapped[float] = mapped_column(Float, default=0.0)
