"""Pydantic v2 schemas for pull requests and impact snapshots."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class PRCreateRequest(BaseModel):
    """FR-4.2 / FR-4.3: explicit confirmation is required before any GitHub write."""

    audit_run_id: uuid.UUID
    strategy: Literal["UNIFIED", "PER_FINDING"] = "UNIFIED"
    confirm: bool = Field(description="Must be true; guards against accidental side effects")


class PRCreateResponse(BaseModel):
    job_id: str
    strategy: str
    finding_count: int


class PullRequestRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    repo_id: uuid.UUID
    branch_name: str
    pr_number: int | None
    status: str
    iteration_count: int
    last_commit_sha: str | None
    created_at: datetime


class ImpactSnapshotRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    repo_id: uuid.UUID
    pre_run_id: uuid.UUID
    post_run_id: uuid.UUID
    delta_health_score: int
    delta_cost_per_k: float
    delta_latency_ms: float
    created_at: datetime
