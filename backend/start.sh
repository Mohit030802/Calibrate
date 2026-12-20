#!/usr/bin/env bash
set -euo pipefail

# 1. Apply Alembic migrations against Postgres (e.g. Neon) before serving traffic.
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[start.sh] Running alembic upgrade head..."
  alembic upgrade head
fi

WORKER_PID=""
cleanup() {
  if [ -n "$WORKER_PID" ] && kill -0 "$WORKER_PID" 2>/dev/null; then
    echo "[start.sh] Stopping arq worker (pid=$WORKER_PID)..."
    kill -TERM "$WORKER_PID" 2>/dev/null || true
    wait "$WORKER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT TERM INT

# 2. Run arq worker alongside the API inside the same container (free-tier friendly).
if [ "${RUN_WORKER:-true}" = "true" ]; then
  echo "[start.sh] Starting arq worker..."
  arq app.workers.arq_worker.WorkerSettings &
  WORKER_PID=$!
fi

# 3. Start FastAPI on the platform-assigned PORT (Render sets PORT=10000).
echo "[start.sh] Starting uvicorn on 0.0.0.0:${PORT:-8000}..."
uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
