#!/bin/sh
set -eu
cd /workspace
# Live page on the preview port, answering both IPv4 and IPv6.
if ! curl -sf -o /dev/null --max-time 2 http://127.0.0.1:8080/health && ! curl -sf -g -o /dev/null --max-time 2 "http://[::1]:8080/health"; then
  HOST=:: PORT=8080 node match/sea.mjs >>/tmp/sea.log 2>&1 &
fi
