# Calibrate

Autonomous AI Pipeline Optimizer — "Dependabot for LLM, RAG, and Agentic AI codebases". See [docs/SRS.md](docs/SRS.md).

## Quick start

```bash
cp .env.example .env          # fill in GitHub App values
docker compose up -d          # Postgres 16, Redis 7, GitHub MCP server

# Backend (Python 3.12+, uv)
cd backend
uv sync
uv run alembic revision --autogenerate -m "initial" && uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8000
uv run arq app.workers.arq_worker.WorkerSettings   # separate shell
uv run pytest

# Frontend (JavaScript only, no TypeScript)
cd frontend
npm install
npm run dev
```

## Safety guardrails (non-negotiable)
- MCP wrapper (`backend/app/services/github_mcp.py`) uses an explicit tool allowlist; `merge_pull_request` and branch deletion are blocked; all write calls require a `calibrate/opt-*` branch.
- Webhooks: HMAC SHA-256 verification + Redis idempotency on `X-GitHub-Delivery` (24h TTL).
- Secrets live only in `.env` / `secrets/` (git-ignored).
