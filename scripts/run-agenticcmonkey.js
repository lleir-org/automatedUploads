#!/usr/bin/env node
/**
 * Orchestrator — agenticcmonkey.
 *
 * Platforms & zoom:
 *   instagram_*       → Instagram (no zoom)
 *   tiktok_*          → TikTok
 *   youtube_shorts_*  → YouTube Shorts (no zoom)
 *
 * Run via browser (TikTok support):
 *   node src/run.js scripts/run-agenticcmonkey.js
 *
 * Run standalone / cron (skips TikTok if pending, does next API platform):
 *   node scripts/run-agenticcmonkey.js
 *
 * Suggested cron (every 2h):
 *   0 */2 * * * cd /path/to/project && node scripts/run-agenticcmonkey.js >> logs/agenticcmonkey.log 2>&1
 */

import 'dotenv/config';
import { findNextJob, findPendingJobs, markUploadedAndDelete } from '../src/processed-folder.js';
import { uploadInstagramReel } from './instagram-api-upload.js';
import { uploadYouTubeShort } from './youtube-api-upload.js';
import { uploadTikTok } from './tiktok.js';

const ACCOUNT = 'agenticcmonkey';
const ALLOWED_PREFIXES = ['instagram_', 'tiktok_', 'youtube_shorts_'];

async function main({ page } = {}) {
  let job = findNextJob(ACCOUNT, ALLOWED_PREFIXES);

  // If TikTok is next but no browser, skip to next API job
  if (job?.platform === 'tiktok' && !page) {
    console.log(`[${ACCOUNT}] TikTok pending but no browser — skipping to next API job.`);
    const allJobs = findPendingJobs(ACCOUNT, ALLOWED_PREFIXES);
    job = allJobs.find((j) => j.platform !== 'tiktok') ?? null;
  }

  if (!job) {
    console.log(`[${ACCOUNT}] No pending jobs. Nothing to do.`);
    return;
  }

  console.log(`[${ACCOUNT}] Next job: ${job.platform} — ${job.folderPath}`);

  if (job.platform === 'tiktok') {
    await uploadTikTok({ page, clipPath: job.clipPath, description: job.caption, folderPath: job.folderPath });
  } else if (job.platform === 'instagram') {
    await uploadInstagramReel({ clipPath: job.clipPath, caption: job.caption, folderPath: job.folderPath, account: ACCOUNT });
  } else if (job.platform === 'youtube') {
    await uploadYouTubeShort({ clipPath: job.clipPath, caption: job.caption, socialTitle: job.socialTitle, account: ACCOUNT, folderPath: job.folderPath });
  }

  markUploadedAndDelete(job.folderPath);
}

// Playwright export (called by src/run.js when using browser)
export default async function run({ browser, context, page }) {
  await main({ page });
}

// Standalone / cron
const isMain = process.argv[1]?.endsWith('run-agenticcmonkey.js');
if (isMain) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
