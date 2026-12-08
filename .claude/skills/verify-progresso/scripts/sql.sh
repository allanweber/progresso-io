#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
[[ $# -ge 1 ]] || die "usage: sql.sh \"<select ...>\" [run-id]"
load_run "${2:-}"
docker exec "$PG_CONTAINER" psql -U postgres -d progresso_verify -v ON_ERROR_STOP=1 \
  -c "begin transaction read only" -c "$1" -c "rollback"
