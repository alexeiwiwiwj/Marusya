#!/bin/bash
set -euo pipefail
SOURCE_ROOT="${1:?Usage: smoke-test-bundled-ai.sh <source-root>}"
SERVER="$SOURCE_ROOT/vendor/bundled-ai/runtime/llama-server"
MODEL="$SOURCE_ROOT/vendor/bundled-ai/models/qwen2.5-0.5b-instruct-q4_k_m.gguf"
[[ -x "$SERVER" && -s "$MODEL" ]] || { echo "Native server or Qwen model is missing." >&2; exit 1; }
"$SERVER" --version
PORT=18765
KEY="$(openssl rand -hex 32)"
LOG="$(mktemp -t marusya-llama-smoke.XXXXXX)"
LLAMA_API_KEY="$KEY" DYLD_LIBRARY_PATH="$SOURCE_ROOT/vendor/bundled-ai/runtime" \
  "$SERVER" --model "$MODEL" --host 127.0.0.1 --port "$PORT" \
  --ctx-size 1024 --threads 2 --n-gpu-layers 99 --parallel 1 --no-webui >"$LOG" 2>&1 &
PID=$!
cleanup() {
  kill "$PID" >/dev/null 2>&1 || true
  wait "$PID" >/dev/null 2>&1 || true
  rm -f "$LOG"
}
trap cleanup EXIT

ready=false
for _ in $(seq 1 180); do
  # The server's log host label varies by llama.cpp revision (localhost vs
  # 127.0.0.1). A successful health response on IPv4 loopback is authoritative.
  if curl --fail --silent --max-time 2 "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    ready=true
    break
  fi
  if ! kill -0 "$PID" >/dev/null 2>&1; then
    cat "$LOG" >&2
    echo "llama-server exited before its health endpoint became ready." >&2
    exit 1
  fi
  sleep 1
done
if [[ "$ready" != true ]]; then
  cat "$LOG" >&2
  echo "llama-server health endpoint did not become ready within 180 seconds." >&2
  exit 1
fi

RESPONSE="$(curl --fail --silent --show-error \
  -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' \
  --data '{"model":"qwen2.5-0.5b-instruct-q4_k_m.gguf","messages":[{"role":"user","content":"Reply with exactly: MARUSYA_AI_OK"}],"temperature":0,"max_tokens":24}' \
  "http://127.0.0.1:$PORT/v1/chat/completions")"
node -e 'const r=JSON.parse(process.argv[1]); const text=r?.choices?.[0]?.message?.content || ""; if (!text.includes("MARUSYA_AI_OK")) { console.error(r); process.exit(1); } console.log("Qwen model API smoke test passed.");' "$RESPONSE"
