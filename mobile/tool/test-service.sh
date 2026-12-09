#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export RADIO_SMOKE_CERT_DIR="$(mktemp -d)"
trap 'if [[ -n "${PID:-}" ]]; then kill "$PID" 2>/dev/null || true; fi; rm -rf -- "$RADIO_SMOKE_CERT_DIR"' EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -keyout "$RADIO_SMOKE_CERT_DIR/key" -out "$RADIO_SMOKE_CERT_DIR/crt" -subj '/CN=127.0.0.1' -addext 'subjectAltName=IP:127.0.0.1' >/dev/null 2>&1
node tool/smoke_service.mjs "$RADIO_SMOKE_CERT_DIR" & PID=$!
for i in {1..50}; do [[ -s "$RADIO_SMOKE_CERT_DIR/port" ]] && break; sleep .1; done
flutter test --no-pub --reporter expanded tool/service_smoke.dart
