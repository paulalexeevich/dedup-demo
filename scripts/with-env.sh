#!/usr/bin/env bash
# Load OPENAI_API_KEY from (in order): already-exported env, repo-local .env, or the Dedup_K launch.sh, without echoing it.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -z "${OPENAI_API_KEY:-}" ] && [ -f "$ROOT/.env" ]; then
  eval "$(grep -E '^OPENAI_API_KEY=' "$ROOT/.env" | sed 's/^/export /')"
fi
SRC="${DEDUP_ENV_FILE:-$HOME/Desktop/ClaudeVibeCode/Dedup_K/launch.sh}"
if [ -z "${OPENAI_API_KEY:-}" ] && [ -f "$SRC" ]; then
  eval "$(grep -E '^export OPENAI_API_KEY=' "$SRC")"
fi
[ -n "${OPENAI_API_KEY:-}" ] || { echo "OPENAI_API_KEY not set"; exit 1; }
exec "$@"
