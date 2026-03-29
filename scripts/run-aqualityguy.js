#!/usr/bin/env node
/**
 * Orchestrator — aqualityguy.
 *
 * Platforms & zoom:
 *   instagram_*       → Instagram (no zoom)
 *   tiktok_*          → TikTok (with zoom, already in clip)
 *   youtube_shorts_*  → YouTube Shorts (with zoom, already in clip)
 *
 * Run via browser (TikTok support):
 *   node src/run.js scripts/run-aqualityguy.js
 *
 * Run standalone / cron (skips TikTok if pending, does next API platform):
 *   node scripts/run-aqualityguy.js
 *
 * Suggested cron (every 2h):
 *   0 *\/2 * * * cd /path/to/project && node scripts/run-aqualityguy.js >> logs/aqualityguy.log 2>&1
 */

import 'dotenv/config';
import { findNextClip, findPendingJobs } from '../src/processed-folder.js';
import { uploadInstagramReel } from './instagram-api-upload.js';
import { uploadYouTubeShort } from './youtube-api-upload.js';
import runTikTok from './tiktok.js';

const ACCOUNT = 'aqualityguy';
const ALLOWED_PREFIXES = ['instagram_', 'tiktok_', 'youtube_shorts_'];

async function main({ page } = {}) {
  // Determine next platform to run
  const allJobs = findPendingJobs(ACCOUNT, ALLOWED_PREFIXES);
  if (allJobs.length === 0) {
    console.log(`[${ACCOUNT}] No pending jobs. Nothing to do.`);
    return;
  }

  const nextJob = allJobs[0];

  // If TikTok is next but no browser, skip to next non-TikTok job
  if (nextJob.platform === 'tiktok' && !page) {
    console.log(`[${ACCOUNT}] TikTok pending but no browser — skipping to next API job.`);
    const apiJob = allJobs.find((j) => j.platform !== 'tiktok');
    if (!apiJob) { console.log(`[${ACCOUNT}] No API jobs pending.`); return; }
    const clip = findNextClip(ACCOUNT, apiJob.platform);
    if (!clip) { console.log(`[${ACCOUNT}] No clips for ${apiJob.platform}.`); return; }
    console.log(`[${ACCOUNT}] Next: ${apiJob.platform} — ${clip.clipFile}`);
    if (apiJob.platform === 'instagram') {
      await uploadInstagramReel({ ...clip, account: ACCOUNT });
    } else if (apiJob.platform === 'youtube') {
      await uploadYouTubeShort({ ...clip, account: ACCOUNT });
    }
    return;
  }

  if (nextJob.platform === 'tiktok') {
    console.log(`[${ACCOUNT}] Next: tiktok`);
    await runTikTok({ page, account: ACCOUNT }); // handles its own per-clip cleanup
    return;
  }

  const clip = findNextClip(ACCOUNT, nextJob.platform);
  if (!clip) { console.log(`[${ACCOUNT}] No clips for ${nextJob.platform}.`); return; }
  console.log(`[${ACCOUNT}] Next: ${nextJob.platform} — ${clip.clipFile}`);

  if (nextJob.platform === 'instagram') {
    await uploadInstagramReel({ ...clip, account: ACCOUNT });
  } else if (nextJob.platform === 'youtube') {
    await uploadYouTubeShort({ ...clip, account: ACCOUNT });
  }
}

// Playwright export (called by src/run.js when using browser)
export default async function run({ browser, context, page }) {
  await main({ page });
}

// Standalone / cron
const isMain = process.argv[1]?.endsWith('run-aqualityguy.js');
if (isMain) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
