#!/usr/bin/env bash
# Wrapper for cron. Set PROJECT_ROOT to your automateUploads directory.
# Usage in crontab:
#   0 */3 * * * /path/to/automateUploads/scripts/cron-run.sh test
#   0 */3 * * * /path/to/automateUploads/scripts/cron-run.sh tiktok

set -e
PROJECT_ROOT="${AUTOMATE_UPLOADS_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
cd "$PROJECT_ROOT"

case "${1:-test}" in
  test)
    node scripts/cron-test.js
    ;;
  tiktok)
    node scripts/run-next-tiktok.js
    ;;
  *)
    echo "Usage: $0 test|tiktok"
    exit 1
    ;;
esac
