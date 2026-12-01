#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"
docker compose up -d --build

echo "Project is running in background."
echo "Dashboard: http://localhost:4000"
echo "Backend:   http://localhost:4001/health"
