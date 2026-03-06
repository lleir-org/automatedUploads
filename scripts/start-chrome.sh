#!/usr/bin/env bash
# Start Chrome with remote debugging on a dedicated profile.
# This ensures the process on port 9222 is the same window you see (and where you open tabs).
# Usage: ./scripts/start-chrome.sh   or   npm run chrome

set -e
PORT="${CDP_PORT:-9222}"
USER_DATA_DIR="${CHROME_USER_DATA_DIR:-/tmp/chrome-automate-9222}"

CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
if [[ ! -x "$CHROME" ]]; then
  echo "Chrome not found at $CHROME. Set CHROME env to your Chrome executable."
  exit 1
fi

echo "Starting Chrome with remote debugging on port $PORT"
echo "Profile (user data): $USER_DATA_DIR"
echo "→ Open your site in this window, then run: node src/run.js scripts/your-script.js"
echo ""

exec "$CHROME" --remote-debugging-port="$PORT" --user-data-dir="$USER_DATA_DIR"
