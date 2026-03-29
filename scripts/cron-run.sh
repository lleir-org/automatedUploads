#!/usr/bin/env bash
# Wrapper for cron. Set PROJECT_ROOT to your automateUploads directory.
# Usage in crontab:
#   0 */3 * * * /path/to/automateUploads/scripts/cron-run.sh test
#   0 */3 * * * /path/to/automateUploads/scripts/cron-run.sh tiktok
#   0 */3 * * * /path/to/automateUploads/scripts/cron-run.sh tiktok agenticmonkey

set -e
PROJECT_ROOT="${AUTOMATE_UPLOADS_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
cd "$PROJECT_ROOT"

ACCOUNT_FLAG=""
if [[ -n "$2" ]]; then
  ACCOUNT_FLAG="--account $2"
fi

case "${1:-test}" in
  test)
    node scripts/cron-test.js
    ;;
  tiktok)
    node scripts/run-next-tiktok.js $ACCOUNT_FLAG
    ;;
  *)
    echo "Usage: $0 test|tiktok [aqualityguy|agenticmonkey]"
    exit 1
    ;;
esac
