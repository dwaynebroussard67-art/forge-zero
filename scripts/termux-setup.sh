#!/data/data/com.termux/files/usr/bin/bash
# Forge Zero autopilot on Termux (Android). Run from inside the repo folder:
#   bash scripts/termux-setup.sh
# Safe to re-run. It never prints or stores secrets; you edit .env yourself.

set -euo pipefail

echo "==> Installing Node.js, git, and build tools"
pkg update -y
pkg install -y nodejs-lts git python make clang

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_DIR"

echo "==> Installing npm packages"
npm install

if [ ! -f .env ]; then
  cp .env.example .env
  # Keep data on the phone's storage inside Termux, not a temp folder.
  sed -i 's|^DATA_DIR=.*|DATA_DIR="./data"|' .env
  echo "==> Created .env from .env.example."
  echo "    Open it and fill in your keys:  nano .env"
  echo "    (GEMINI_API_KEY, AUTOPILOT_ADMIN_TOKEN, APP_URL, SHOPIFY_WEBHOOK_SECRET, etc.)"
fi

mkdir -p data

echo "==> Building the web app"
npm run build

echo ""
echo "Setup complete. To start the autopilot:"
echo "  termux-wake-lock          # stops Android from sleeping Termux (needs Termux:API app)"
echo "  npm start                 # serves on http://localhost:3000"
echo ""
echo "Shopify webhooks need a public HTTPS address. Your phone's home-network"
echo "address is not reachable from the internet. See AUTOPILOT.md for tunnel options."
