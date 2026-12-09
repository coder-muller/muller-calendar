#!/usr/bin/env bash
# Runs the Maestro flows on a dedicated simulator with the dev build, so a
# person can keep using the other one. E2E_DEVICE picks it (an iOS 18 one by
# default: it also covers the fallback without Liquid Glass).
# Needs: Maestro in ~/.maestro, the API on :3000 and Metro on :8081.
set -euo pipefail
cd "$(dirname "$0")/.."
export MAESTRO_CLI_NO_ANALYTICS=1
export MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
OUT="${OUT:-/tmp/mcal-e2e}"
mkdir -p "$OUT"
DEVICE="${E2E_DEVICE:-3484152F-95A4-4B09-8EAF-4C27D9B76EE3}"
exec "$HOME/.maestro/bin/maestro" --device "$DEVICE" test \
  --test-output-dir "$OUT" \
  -e EMAIL="${E2E_EMAIL:-ios.e2e@example.com}" \
  -e PASSWORD="${E2E_PASSWORD:-Teste12345}" \
  "${@:-.maestro}"
