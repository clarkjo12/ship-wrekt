#!/bin/sh
set -eu
cd /workspace
# Same package the live site serves: one process, page and sea together.
if ! curl -sf -o /dev/null --max-time 2 http://127.0.0.1:8080/health; then
  PORT=8080 node match/sea.mjs >>/tmp/sea.log 2>&1 &
fi
