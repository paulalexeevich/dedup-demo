#!/usr/bin/env bash
# Load OPENAI_API_KEY from the existing Dedup_K launch.sh (git-ignored there) without echoing it, then run the command.
SRC="${DEDUP_ENV_FILE:-$HOME/Desktop/ClaudeVibeCode/Dedup_K/launch.sh}"
if [ -z "${OPENAI_API_KEY:-}" ] && [ -f "$SRC" ]; then
  eval "$(grep -E '^export OPENAI_API_KEY=' "$SRC")"
fi
[ -n "${OPENAI_API_KEY:-}" ] || { echo "OPENAI_API_KEY not set"; exit 1; }
exec "$@"
