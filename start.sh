#!/usr/bin/env bash
set -e

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "🚀 FastEditX başlatılıyor..."

# Backend (port 4010)
(
  cd "$ROOT_DIR/backend"
  npm run start:dev
) &
BACKEND_PID=$!

# Frontend (port 3020)
(
  cd "$ROOT_DIR/frontend"
  npm run dev -- -p 3020
) &
FRONTEND_PID=$!

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null || true" EXIT

echo "✅ Backend:  http://localhost:4010/api"
echo "✅ Frontend: http://localhost:3020"
wait
