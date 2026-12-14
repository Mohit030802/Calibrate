"""Pydantic v2 schemas for repositories."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ScanPaths(BaseModel):
    include: list[str] = Field(default_factory=list, examples=[["src/ai/**"]])
    exclude: list[str] = Field(default_factory=list, examples=[["tests/**"]])


class RepoConnectRequest(BaseModel):
    github_repo_id: int
    installation_id: int
    full_name: str
    default_branch: str = "main"
    scan_paths: ScanPaths = Field(default_factory=ScanPaths)


class RepoRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    github_repo_id: int
    installation_id: int
    full_name: str
    default_branch: str
    scan_paths: dict
    created_at: datetime


class AuditTriggerRequest(BaseModel):
    branch: str | None = None  # defaults to repo.default_branch


class AuditTriggerResponse(BaseModel):
    audit_run_id: uuid.UUID
    status: str
