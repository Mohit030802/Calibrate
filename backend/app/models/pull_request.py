import uuid

from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, PRStatus, TimestampMixin, UUIDPrimaryKeyMixin


class PullRequest(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "pull_requests"

    repo_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("connected_repos.id", ondelete="CASCADE"), index=True
    )
    branch_name: Mapped[str] = mapped_column(String(255))  # calibrate/opt-<run-id>-<slug>
    pr_number: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default=PRStatus.OPEN.value)
    iteration_count: Mapped[int] = mapped_column(Integer, default=0)  # capped at 5 (FR-6.3)
    last_commit_sha: Mapped[str | None] = mapped_column(String(40))

    repo: Mapped["ConnectedRepo"] = relationship(back_populates="pull_requests")  # noqa: F821
    findings: Mapped[list["Finding"]] = relationship(back_populates="pull_request")  # noqa: F821
