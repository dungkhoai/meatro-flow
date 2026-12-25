#!/usr/bin/env bash
# Mở thử app bằng cấu hình tạm: cổng MCP phải trả lời đúng version và app còn sống sau vài giây.
# Dùng: packaging/smoke.sh [file chạy]
set -euo pipefail
cd "$(dirname "$0")/.."
. packaging/version.sh
BIN=${1:-target/release/meatro-flow-r}
export MFLOW_CONFIG_DIR=$(mktemp -d) MFLOW_APP_PORT=4790
"$BIN" < /dev/null > "$MFLOW_CONFIG_DIR/log" 2>&1 & PID=$!
trap 'kill $PID 2>/dev/null || true; cat "$MFLOW_CONFIG_DIR/log"' EXIT
for _ in $(seq 60); do INFO=$(curl -s -m 2 http://127.0.0.1:4790/api/info || true); [ -n "$INFO" ] && break; sleep .5; done
echo "$INFO"
grep -q "\"version\":\"$VERSION\"" <<< "$INFO"
sleep 5
kill -0 $PID || { echo "App đã thoát sau khi mở"; exit 1; }
echo "OK"
