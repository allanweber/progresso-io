#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
set +e
load_run "${1:-}"

fail=0
ok() { echo "ok    $*"; }
bad() { echo "FAIL  $*"; fail=1; }

echo "run $RUN_ID  url $APP_URL  evidence $EVIDENCE_DIR"

if kill -0 "$APP_PGID" 2>/dev/null && tr '\0' '\n' <"/proc/$APP_PGID/environ" 2>/dev/null | grep -qx "PROGRESSO_VERIFY_RUN=$RUN_ID"; then
  ok "next dev process group $APP_PGID belongs to this run"
else
  bad "process $APP_PGID is gone or does not belong to run $RUN_ID"
fi

listener="$(ss -ltnpH "( sport = :$APP_PORT )" 2>/dev/null | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2)"
if [[ -n "$listener" ]] && [[ "$(ps -o pgid= -p "$listener" | tr -d ' ')" == "$APP_PGID" ]]; then
  ok "port $APP_PORT is owned by process group $APP_PGID"
else
  bad "port $APP_PORT is not owned by this run (listener pid: ${listener:-none})"
fi

if [[ "$(docker inspect -f '{{.State.Running}} {{index .Config.Labels "progresso-verify-run"}}' "$PG_CONTAINER" 2>/dev/null)" == "true $RUN_ID" ]]; then
  ok "Postgres container $PG_CONTAINER runs with the label of this run"
else
  bad "Postgres container $PG_CONTAINER is not running or has a different label"
fi

if curl -fsS "$APP_URL/api/health" >/dev/null 2>&1; then ok "GET /api/health answers 2xx"; else bad "GET /api/health failed"; fi
if curl -fsS "$APP_URL/api/test/outbox" >/dev/null 2>&1; then
  ok "the test outbox is on, so e-mail and WhatsApp stay captured in memory"
else
  bad "GET /api/test/outbox failed. This server is not the verification server."
fi

coach="$(docker exec "$PG_CONTAINER" psql -U postgres -d progresso_verify -tAc "select count(*) from \"user\" where email='coach@progresso.io'" 2>/dev/null)"
if [[ "$coach" == "1" ]]; then ok "the seeded coach exists in the throwaway database"; else bad "the seeded coach is missing (got '${coach:-error}')"; fi

head_now="$(git -C "$REPO_ROOT" rev-parse HEAD)"
if [[ "$head_now" == "$GIT_HEAD" ]]; then
  ok "HEAD is $GIT_HEAD, as at launch"
else
  echo "warn  HEAD moved from $GIT_HEAD to $head_now. next dev hot-reloads, but a new migration needs a new run."
fi
if git -C "$REPO_ROOT" status --porcelain | grep -q .; then
  echo "info  the working tree has uncommitted changes. next dev serves them."
fi

exit "$fail"
