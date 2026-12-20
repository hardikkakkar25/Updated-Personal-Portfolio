#!/usr/bin/env bash
# Starts the Django API (port 8000) and the React dev server (port 5173) together.
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT/backend"
[ -d .venv ] || { python3 -m venv .venv && .venv/bin/pip install -r requirements.txt; }
.venv/bin/python manage.py migrate --noinput >/dev/null
.venv/bin/python manage.py runserver 127.0.0.1:8000 &
API_PID=$!
trap 'kill $API_PID 2>/dev/null' EXIT
cd "$ROOT/frontend"
[ -d node_modules ] || npm install
npm run dev
