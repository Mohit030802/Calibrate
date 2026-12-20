"""GitHub App webhook receiver.

Order of operations (do not reorder):
  1. Verify HMAC SHA-256 signature over the RAW body.
  2. Redis idempotency on X-GitHub-Delivery (SET NX EX 24h).
  3. Route by event type and enqueue background work. No heavy work in the request.
"""

import json
import logging

from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status

from app.api.deps import get_redis
from app.core.config import Settings, get_settings
from app.core.security import verify_webhook_signature
from app.schemas import WebhookAck

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/webhooks", tags=["webhooks"])

HANDLED_EVENTS = {
    "installation",
    "push",
    "pull_request",
    "pull_request_review",
    "pull_request_review_comment",
    "issue_comment",
}


@router.post("/github", response_model=WebhookAck)
async def github_webhook(
    request: Request,
    x_github_event: str = Header(...),
    x_github_delivery: str = Header(...),
    x_hub_signature_256: str | None = Header(default=None),
    redis: ArqRedis = Depends(get_redis),
    settings: Settings = Depends(get_settings),
) -> WebhookAck:
    body = await request.body()

    if not verify_webhook_signature(
        body, x_hub_signature_256, settings.github_app_webhook_secret.get_secret_value()
    ):
        logger.warning("Webhook signature rejected event=%s delivery=%s", x_github_event, x_github_delivery)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid webhook signature")

    first_seen = await redis.set(
        f"webhook:delivery:{x_github_delivery}", "1", nx=True, ex=settings.webhook_idempotency_ttl_seconds
    )
    if not first_seen:
        logger.info("Webhook duplicate delivery=%s event=%s", x_github_delivery, x_github_event)
        return WebhookAck(status="duplicate", delivery_id=x_github_delivery, event=x_github_event)

    if x_github_event not in HANDLED_EVENTS:
        logger.info("Webhook ignored unhandled event=%s delivery=%s", x_github_event, x_github_delivery)
        return WebhookAck(status="ignored", delivery_id=x_github_delivery, event=x_github_event)

    payload = json.loads(body)
    action = payload.get("action")
    logger.info("Webhook received event=%s action=%s delivery=%s", x_github_event, action, x_github_delivery)

    if x_github_event == "pull_request" and action == "closed":
        # FR-7.2: mark PR MERGED/CLOSED, and if merged trigger post-merge re-scan + ImpactSnapshot
        await redis.enqueue_job("post_merge_rescan", payload)
    elif x_github_event in {"pull_request_review", "pull_request_review_comment", "issue_comment"}:
        # FR-6.1: only Calibrate-managed branches are iterated (re-checked inside the job)
        await redis.enqueue_job("iterate_pr", x_github_event, payload)
    # installation / push: TODO(Phase 1) sync repos, invalidate caches.

    return WebhookAck(status="accepted", delivery_id=x_github_delivery, event=x_github_event)
