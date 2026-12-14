"""Pydantic v2 schemas for audit runs and findings."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, model_validator

from app.models.base import FindingCategory, Severity, UserDecision


class FindingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    audit_run_id: uuid.UUID
    pr_id: uuid.UUID | None
    category: FindingCategory
    severity: Severity
    file_path: str
    line_start: int
    line_end: int
    title: str
    root_cause: str
    potential_failure: str
    diff_patch: str
    predicted_impact: dict
    user_decision: UserDecision
    decision_feedback: str | None


class FindingDecisionRequest(BaseModel):
    """FR-4.1: Accept / Reject (optional feedback) / Defer."""

    decision: Literal["ACCEPTED", "REJECTED", "DEFERRED"]
    feedback: str | None = None

    @model_validator(mode="after")
    def _feedback_only_on_reject(self):
        if self.feedback and self.decision != "REJECTED":
            raise ValueError("feedback is only allowed when decision is REJECTED")
        return self


class AuditRunRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    repo_id: uuid.UUID
    run_type: str
    commit_sha: str
    health_score: int | None
    metrics: dict
    status: str
    created_at: datetime


class AuditReport(BaseModel):
    run: AuditRunRead
    findings: list[FindingRead]
    counts_by_severity: dict[str, int]
    counts_by_category: dict[str, int]
