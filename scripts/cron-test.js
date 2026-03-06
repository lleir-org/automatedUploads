#!/usr/bin/env node
/**
 * Cron test — no videos, only text. Use this to verify the cron job runs.
 * Run manually: node scripts/cron-test.js
 * Or via cron every 3 hours: 0 0,3,6,9,12,15,18,21 * * * cd /path/to/automateUploads && node scripts/cron-test.js >> cron.log 2>&1
 */

import { appendFileSync } from 'fs';
import { resolve } from 'path';

const now = new Date().toISOString();
const msg = `[${now}] Cron test OK — if you see this, the cron job ran.`;

console.log(msg);

try {
  const logPath = resolve(process.cwd(), 'cron.log');
  appendFileSync(logPath, msg + '\n');
  console.log('Appended to', logPath);
} catch (e) {
  // ignore if fs fails
}
