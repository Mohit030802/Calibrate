import uuid

from sqlalchemy import BigInteger, ForeignKey, String
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ConnectedRepo(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "connected_repos"

    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), index=True
    )
    github_repo_id: Mapped[int] = mapped_column(BigInteger, unique=True, index=True)
    installation_id: Mapped[int] = mapped_column(BigInteger, index=True)
    full_name: Mapped[str] = mapped_column(String(255))
    default_branch: Mapped[str] = mapped_column(String(100), default="main")
    # FR-1.2: {"include": ["src/ai/**"], "exclude": ["tests/**"]}
    scan_paths: Mapped[dict] = mapped_column(JSONB, default=dict)

    organization: Mapped["Organization"] = relationship(back_populates="repos")  # noqa: F821
    audit_runs: Mapped[list["AuditRun"]] = relationship(back_populates="repo")  # noqa: F821
    pull_requests: Mapped[list["PullRequest"]] = relationship(back_populates="repo")  # noqa: F821
