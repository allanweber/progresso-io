#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
VERIFY_HOME="${PROGRESSO_VERIFY_HOME:-$HOME/.local/state/progresso-verify}"
RUNS_DIR="$VERIFY_HOME/runs"
CURRENT_LINK="$VERIFY_HOME/current"

die() { echo "verify-progresso: $*" >&2; exit 1; }

port_free() { ! ss -ltnH "( sport = :$1 )" | grep -q .; }

pick_port() {
  local p="$1"
  while ! port_free "$p"; do p=$((p + 1)); done
  echo "$p"
}

resolve_run_dir() {
  local id="${1:-}"
  if [[ -n "$id" ]]; then
    [[ -d "$RUNS_DIR/$id" ]] || die "no run with id $id in $RUNS_DIR"
    echo "$RUNS_DIR/$id"
  else
    [[ -L "$CURRENT_LINK" ]] || die "no current run. Start one with launch.sh."
    readlink -f "$CURRENT_LINK"
  fi
}

load_run() {
  local dir
  dir="$(resolve_run_dir "${1:-}")"
  [[ -f "$dir/run.env" ]] || die "$dir/run.env is missing"
  # shellcheck disable=SC1091
  source "$dir/run.env"
}
