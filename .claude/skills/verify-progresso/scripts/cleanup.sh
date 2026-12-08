#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
set +e
load_run "${1:-}"

if [[ -n "${APP_PGID:-}" ]] && kill -0 "$APP_PGID" 2>/dev/null; then
  if tr '\0' '\n' <"/proc/$APP_PGID/environ" 2>/dev/null | grep -qx "PROGRESSO_VERIFY_RUN=$RUN_ID"; then
    kill -TERM -- "-$APP_PGID" 2>/dev/null
    for _ in $(seq 1 20); do kill -0 "$APP_PGID" 2>/dev/null || break; sleep 0.5; done
    kill -KILL -- "-$APP_PGID" 2>/dev/null || true
    echo "stopped next dev process group $APP_PGID"
  else
    echo "skip: process $APP_PGID does not belong to run $RUN_ID, so it stays"
  fi
fi

label="$(docker inspect -f '{{index .Config.Labels "progresso-verify-run"}}' "$PG_CONTAINER" 2>/dev/null)"
if [[ "$label" == "$RUN_ID" ]]; then
  docker rm -fv "$PG_CONTAINER" >/dev/null && echo "removed container $PG_CONTAINER"
elif [[ -n "$label" ]]; then
  echo "skip: $PG_CONTAINER has label '$label', not $RUN_ID"
fi

rm -rf "$RUN_DIR/browser-profile"
[[ "$(readlink -f "$CURRENT_LINK" 2>/dev/null)" == "$RUN_DIR" ]] && rm -f "$CURRENT_LINK"
echo "evidence kept at $EVIDENCE_DIR"
ls -1 "$EVIDENCE_DIR"
