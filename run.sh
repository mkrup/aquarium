#!/bin/sh
# Starts the aquarium on http://localhost:8000 (the camera needs localhost or https).
cd "$(dirname "$0")" || exit 1
PORT="${1:-8000}"
( sleep 1; open "http://localhost:$PORT" 2>/dev/null ) &
exec python3 -m http.server "$PORT" --bind 127.0.0.1
