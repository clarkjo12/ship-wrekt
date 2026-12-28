#!/bin/sh
set -eu
cd /workspace
# The game, with the live sea rules, on the preview.
if ! curl -sf -o /dev/null --max-time 2 http://127.0.0.1:8080/health; then
  HOST=0.0.0.0 PORT=8080 node match/sea.mjs >>/tmp/sea.log 2>&1 &
fi
