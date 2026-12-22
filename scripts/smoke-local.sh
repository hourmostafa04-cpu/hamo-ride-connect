#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Only run against a clean development checkout. Never reuse actual provider secrets.
if find . -maxdepth 1 -type f -name '.env*' ! -name '.env.example' -print -quit | grep -q .; then
  echo "Use a separate checkout without real .env files." >&2
  exit 1
fi
if curl --silent --max-time 1 http://127.0.0.1:4178/ >/dev/null 2>&1; then
  echo "Port 4178 is in use; stop the other local process first." >&2
  exit 1
fi
log=$(mktemp)
trap 'kill "$server" 2>/dev/null || true; rm -f "$log"' EXIT
env -i PATH="$PATH" HOME="$HOME" VITE_SUPABASE_URL=http://127.0.0.1:47999 \
  VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_mock_test_key \
  SUPABASE_URL=http://127.0.0.1:47999 SUPABASE_PUBLISHABLE_KEY=sb_publishable_mock_test_key \
  VITE_DEMO_LOGIN=false npm run dev -- --host 127.0.0.1 --port 4178 >"$log" 2>&1 &
server=$!
ready=0
for _ in $(seq 1 35); do
  if curl --silent --fail --max-time 3 --output /dev/null http://127.0.0.1:4178/; then
    ready=1; break
  fi
  sleep 1
done
if [ "$ready" != 1 ]; then cat "$log" >&2; exit 1; fi
node scripts/smoke-auth.mjs
node scripts/smoke-roles.mjs
node scripts/smoke-trip.mjs
node scripts/smoke-voice.mjs
node scripts/smoke-audio-capture.mjs
