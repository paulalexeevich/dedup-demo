#!/usr/bin/env bash
# Run a local single-node OpenSearch (open source, opensearch-project/OpenSearch 2.19.2, "min" distribution)
# with a portable macOS JDK — no Docker/Homebrew needed. See README for the docker-compose alternative.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OS_HOME="$ROOT/vendor/opensearch"
export OPENSEARCH_JAVA_HOME="$ROOT/vendor/jdk/Contents/Home"
export OPENSEARCH_JAVA_OPTS="${OPENSEARCH_JAVA_OPTS:--Xms1g -Xmx1g}"
PIDFILE="$ROOT/vendor/opensearch.pid"
LOG="$ROOT/vendor/opensearch.log"

case "${1:-start}" in
  start)
    if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then echo "already running (pid $(cat "$PIDFILE"))"; exit 0; fi
    nohup "$OS_HOME/bin/opensearch" -E discovery.type=single-node -E cluster.name=dedup-demo \
      -E network.host=127.0.0.1 -E http.port=9200 -E path.data="$ROOT/vendor/data" -E path.logs="$ROOT/vendor/logs" \
      -p "$PIDFILE" > "$LOG" 2>&1 &
    for i in $(seq 1 60); do
      if curl -fs http://127.0.0.1:9200 >/dev/null 2>&1; then echo "OpenSearch up on http://127.0.0.1:9200"; exit 0; fi
      sleep 2
    done
    echo "OpenSearch did not come up; tail of log:"; tail -30 "$LOG"; exit 1 ;;
  stop)
    [ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" && echo stopped || echo "not running" ;;
  status)
    curl -s http://127.0.0.1:9200/_cluster/health?pretty || echo "down" ;;
esac
