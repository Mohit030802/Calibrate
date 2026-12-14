from sqlalchemy import BigInteger, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Organization(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "organizations"

    github_org_id: Mapped[int] = mapped_column(BigInteger, unique=True, index=True)
    name: Mapped[str] = mapped_column(String(255))
    billing_plan: Mapped[str] = mapped_column(String(50), default="free")

    users: Mapped[list["User"]] = relationship(back_populates="organization")  # noqa: F821
    repos: Mapped[list["ConnectedRepo"]] = relationship(back_populates="organization")  # noqa: F821
