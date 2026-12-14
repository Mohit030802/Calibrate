"""Audit reports, findings and triage decisions (FR-3, FR-4.1)."""

import uuid
from collections import Counter

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import AuditRun, Finding
from app.schemas import AuditReport, AuditRunRead, FindingDecisionRequest, FindingRead

router = APIRouter(tags=["audits"])


@router.get("/repos/{repo_id}/audits", response_model=list[AuditRunRead])
async def list_audits(repo_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> list[AuditRun]:
    rows = await db.execute(
        select(AuditRun).where(AuditRun.repo_id == repo_id).order_by(AuditRun.created_at.desc())
    )
    return list(rows.scalars())


@router.get("/audits/{audit_id}", response_model=AuditReport)
async def get_audit_report(audit_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> AuditReport:
    run = await db.get(AuditRun, audit_id)
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Audit run not found")
    findings = list(
        (await db.execute(select(Finding).where(Finding.audit_run_id == audit_id))).scalars()
    )
    return AuditReport(
        run=AuditRunRead.model_validate(run),
        findings=[FindingRead.model_validate(f) for f in findings],
        counts_by_severity=dict(Counter(f.severity for f in findings)),
        counts_by_category=dict(Counter(f.category for f in findings)),
    )


@router.get("/audits/{audit_id}/findings", response_model=list[FindingRead])
async def list_findings(
    audit_id: uuid.UUID, decision: str | None = None, db: AsyncSession = Depends(get_db)
) -> list[Finding]:
    stmt = select(Finding).where(Finding.audit_run_id == audit_id)
    if decision:
        stmt = stmt.where(Finding.user_decision == decision.upper())
    return list((await db.execute(stmt)).scalars())


@router.patch("/findings/{finding_id}/decision", response_model=FindingRead)
async def decide_finding(
    finding_id: uuid.UUID, body: FindingDecisionRequest, db: AsyncSession = Depends(get_db)
) -> Finding:
    """Record Accept / Reject(+feedback) / Defer. Local DB write only; no GitHub side effects."""
    finding = await db.get(Finding, finding_id)
    if finding is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Finding not found")
    finding.user_decision = body.decision
    finding.decision_feedback = body.feedback
    await db.flush()
    return finding
