#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

echo "=== Cai dat Vuon Xoai Chu Bay tren Ubuntu VPS ==="

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  echo "Phat hien Docker Compose -> Dang build va chay container..."
  docker compose up -d --build
  echo "Xong! Mo http://$(hostname -I | awk '{print $1}'):3000/?obs=1"
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Dang cai Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

echo "Dang cai dependencies..."
npm install --omit=dev

if ! command -v pm2 >/dev/null 2>&1; then
  echo "Dang cai PM2..."
  sudo npm install -g pm2
fi

pm2 start ecosystem.config.cjs
pm2 save
echo "Da chay thanh cong tren port 3000! Kiem tra: pm2 status"
