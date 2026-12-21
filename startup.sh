#!/bin/sh
set -eu
cd /workspace
if ! curl -sf -o /dev/null --max-time 2 http://127.0.0.1:8090/health; then
  HOST=127.0.0.1 DEV_PAGE=1 WORLD_R=947 node match/sea.mjs >>/tmp/sea.log 2>&1 &
fi
node scripts/preview.mjs stop || true
if curl -sf -o /dev/null --max-time 2 http://127.0.0.1:8080/; then
  exit 0
fi
npm run dev >>/tmp/app-startup.log 2>&1 &