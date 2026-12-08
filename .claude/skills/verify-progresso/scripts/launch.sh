#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

cd "$REPO_ROOT"

LOCK=".next/dev/lock"
if [[ -f "$LOCK" ]] && command -v flock >/dev/null && ! flock -n "$LOCK" true 2>/dev/null; then
  die "a next dev server already holds $LOCK in this checkout. Next allows one dev server for each checkout. Ask the user to stop it, or verify in a separate worktree."
fi
if pgrep -f "$REPO_ROOT/node_modules/.*next (dev|build)" >/dev/null; then
  die "a next dev or next build process runs from this checkout. Do not start a second one."
fi
docker version --format '{{.Server.Version}}' >/dev/null 2>&1 || die "Docker is not available. The run needs Docker for a throwaway Postgres."

RUN_ID="$(date +%Y%m%d-%H%M%S)-$$"
RUN_DIR="$RUNS_DIR/$RUN_ID"
EVIDENCE_DIR="$RUN_DIR/evidence"
mkdir -p "$EVIDENCE_DIR"
ln -sfn "$RUN_DIR" "$CURRENT_LINK"

PG_PORT="$(pick_port "${VERIFY_PG_PORT:-5450}")"
APP_PORT="$(pick_port "${VERIFY_APP_PORT:-3300}")"
PG_CONTAINER="progresso-verify-pg-$RUN_ID"
APP_URL="http://localhost:$APP_PORT"
DATABASE_URL="postgresql://postgres:postgres@localhost:$PG_PORT/progresso_verify"

cat >"$RUN_DIR/run.env" <<ENV
RUN_ID=$RUN_ID
RUN_DIR=$RUN_DIR
EVIDENCE_DIR=$EVIDENCE_DIR
REPO_ROOT=$REPO_ROOT
GIT_HEAD=$(git rev-parse HEAD)
PG_CONTAINER=$PG_CONTAINER
PG_PORT=$PG_PORT
APP_PORT=$APP_PORT
APP_URL=$APP_URL
DATABASE_URL=$DATABASE_URL
ENV

echo "→ run $RUN_ID: Postgres on $PG_PORT, app on $APP_PORT"
docker run --detach --name "$PG_CONTAINER" \
  --label progresso-verify-run="$RUN_ID" \
  --publish "127.0.0.1:$PG_PORT:5432" \
  --env POSTGRES_PASSWORD=postgres --env POSTGRES_DB=progresso_verify \
  postgres:16-alpine >/dev/null

for i in $(seq 1 60); do
  if docker exec "$PG_CONTAINER" pg_isready --host=127.0.0.1 --username=postgres --dbname=progresso_verify >/dev/null 2>&1; then
    break
  fi
  [[ $i -eq 60 ]] && { docker logs --tail 40 "$PG_CONTAINER"; die "Postgres did not become ready in 60 s"; }
  sleep 1
done

export PROGRESSO_VERIFY_RUN="$RUN_ID"
export NODE_ENV=development
export DATABASE_URL
export BETTER_AUTH_URL="$APP_URL"
export BETTER_AUTH_SECRET="verify-secret-0123456789abcdefghijkl"
export ADMIN_EMAIL="admin@progresso.io"
export ENABLE_TEST_OUTBOX=true
export RESEND_API_KEY=""
export LLM_API_KEY=""
export LLM_PROVIDER=stub
export LLM_DEBUG_PROMPTS=""
export NEXT_PUBLIC_TURNSTILE_SITE_KEY=""
export TURNSTILE_SECRET_KEY=""
export WHATSAPP_PROVIDER=handoff
export WHATSAPP_ALLOW_SIMULATE=""
export CRON_SECRET="verify-cron-secret"
export R2_ACCOUNT_ID="" R2_ACCESS_KEY_ID="" R2_SECRET_ACCESS_KEY="" R2_BUCKET=""
export NEXT_PUBLIC_SENTRY_DSN="" SENTRY_DSN="" NEXT_PUBLIC_GA_ID=""

echo "→ migrate and seed (log: $EVIDENCE_DIR/seed.log)"
if ! pnpm run db:seed >"$EVIDENCE_DIR/seed.log" 2>&1; then
  tail -30 "$EVIDENCE_DIR/seed.log"
  die "the seed failed. Run cleanup.sh $RUN_ID."
fi

echo "→ next dev (log: $EVIDENCE_DIR/server.log)"
setsid pnpm exec next dev --port "$APP_PORT" >"$EVIDENCE_DIR/server.log" 2>&1 < /dev/null &
APP_PGID=$!
echo "APP_PGID=$APP_PGID" >>"$RUN_DIR/run.env"

for i in $(seq 1 180); do
  if ! kill -0 "$APP_PGID" 2>/dev/null; then
    tail -30 "$EVIDENCE_DIR/server.log"
    die "next dev exited. Run cleanup.sh $RUN_ID."
  fi
  if curl -fsS "$APP_URL/login" -o "$RUN_DIR/login.html" 2>/dev/null && grep -q 'Entrar' "$RUN_DIR/login.html" \
     && curl -fsS "$APP_URL/api/test/outbox" >/dev/null 2>&1; then
    break
  fi
  [[ $i -eq 180 ]] && die "the app did not render /login in 180 s. Run cleanup.sh $RUN_ID."
  sleep 1
done
rm -f "$RUN_DIR/login.html"

echo "→ warm up: compile the main routes once for each seeded role"
warm() {
  local email="$1"; shift
  local jar="$RUN_DIR/warm-$email.jar"
  curl -fsS -c "$jar" -H "Origin: $APP_URL" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"password\":\"progresso123\"}" "$APP_URL/api/auth/sign-in/email" -o /dev/null \
    || die "warm-up sign-in failed for $email. Run cleanup.sh $RUN_ID."
  for path in "$@"; do
    curl -sS -b "$jar" -o /dev/null --max-time 180 "$APP_URL$path" || true
  done
  rm -f "$jar"
}
warm coach@progresso.io /coach /coach/students /coach/students/new /api/students /api/notifications \
  /coach/workouts /coach/workouts/new /coach/diets /coach/diets/new /coach/calendar /coach/settings
warm aluno@progresso.io /student
warm admin@progresso.io /admin /admin/students

echo "READY run=$RUN_ID url=$APP_URL evidence=$EVIDENCE_DIR"
