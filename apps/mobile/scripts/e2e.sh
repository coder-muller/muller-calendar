#!/usr/bin/env bash
# Runs the Maestro flows against the booted simulator with the dev build.
# Needs: Maestro in ~/.maestro, the API on :3000 and Metro on :8081.
set -euo pipefail
cd "$(dirname "$0")/.."
export MAESTRO_CLI_NO_ANALYTICS=1
export MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
OUT="${OUT:-/tmp/mcal-e2e}"
mkdir -p "$OUT"
exec "$HOME/.maestro/bin/maestro" test \
  -e EMAIL="${E2E_EMAIL:-ios.e2e@example.com}" \
  -e PASSWORD="${E2E_PASSWORD:-Teste12345}" \
  -e OUT="$OUT" \
  "${@:-.maestro}"
