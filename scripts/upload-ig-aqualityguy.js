#!/usr/bin/env node
/**
 * Standalone Instagram upload — aqualityguy.
 * Auto-resolves IG Business Account ID from the long-lived token (ignores .env IG_USER_ID).
 *
 * Run: node scripts/upload-ig-aqualityguy.js
 *
 * Uploads the next pending clip from clip_folder/aqualityguy/instagram_* and deletes it.
 */

import 'dotenv/config';
import { readFileSync, statSync, existsSync, unlinkSync } from 'fs';
import { execSync } from 'child_process';
import { join, dirname } from 'path';
import { tmpdir } from 'os';
import { findNextClip, deleteClipAndCleanup } from '../src/processed-folder.js';

/**
 * Transcode to 9:16 1080x1920 H.264/AAC if the video is not already vertical.
 * Returns path to use (original or temp file).
 */
function ensureVertical(clipPath) {
  const info = execSync(`ffprobe -v quiet -print_format json -show_streams "${clipPath}"`, { encoding: 'utf-8' });
  const streams = JSON.parse(info).streams;
  const video = streams.find((s) => s.codec_type === 'video');
  if (!video) return { path: clipPath, temp: null };

  const { width, height } = video;
  if (height >= width) return { path: clipPath, temp: null }; // already vertical

  const tempPath = join(tmpdir(), `ig_reels_${Date.now()}.mp4`);
  console.log(`[IG] Transcoding ${width}x${height} → 1080x1920 (9:16)...`);
  execSync(
    `ffmpeg -y -i "${clipPath}" ` +
    `-vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1" ` +
    `-c:v libx264 -preset fast -crf 23 -c:a aac -b:a 128k -r 30 "${tempPath}"`,
    { stdio: 'inherit' }
  );
  console.log(`[IG] Transcoded → ${tempPath}`);
  return { path: tempPath, temp: tempPath };
}

const ACCOUNT = 'aqualityguy';
const GRAPH_API_VERSION = 'v21.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;

const accessToken = (
  process.env.INSTAGRAM_ACCESS_TOKEN_AQUALITYGUY ??
  process.env.INSTAGRAM_ACCESS_TOKEN_LONG ??
  process.env.INSTAGRAM_ACCESS_TOKEN
)?.trim();

if (!accessToken) {
  console.error('Missing INSTAGRAM_ACCESS_TOKEN_AQUALITYGUY in .env');
  process.exit(1);
}

async function resolveIgUserId() {
  // Try User token path: me → instagram_business_account
  const r1 = await fetch(`${GRAPH_BASE}/me?fields=id,name,instagram_business_account&access_token=${encodeURIComponent(accessToken)}`);
  const d1 = await r1.json();
  if (d1.error?.code === 190) throw new Error(`Token expired or invalid: ${d1.error.message}`);
  if (d1.instagram_business_account?.id) return d1.instagram_business_account.id;

  // Try Page token path: me/accounts → find page with IG linked
  const r2 = await fetch(`${GRAPH_BASE}/me/accounts?fields=id,name,instagram_business_account&access_token=${encodeURIComponent(accessToken)}`);
  const d2 = await r2.json();
  if (d2.error) throw new Error(`Could not list accounts: ${d2.error.message}`);
  const page = d2.data?.find((p) => p.instagram_business_account?.id);
  if (page) return page.instagram_business_account.id;

  console.error('API response:', JSON.stringify(d1, null, 2));
  console.error('Accounts response:', JSON.stringify(d2, null, 2));
  throw new Error('Could not resolve IG Business Account ID. Make sure instagram_content_publish permission is granted.');
}

async function createContainer(igUserId, caption) {
  const params = new URLSearchParams({
    media_type: 'REELS',
    upload_type: 'resumable',
    access_token: accessToken,
  });
  if (caption) params.set('caption', caption);
  const res = await fetch(`${GRAPH_BASE}/${igUserId}/media?${params}`, { method: 'POST' });
  const data = await res.json();
  if (data.error) throw new Error(`Create container: ${data.error.message} (code ${data.error.code})`);
  if (!data.id || !data.uri) throw new Error(`Create container: missing id or uri — ${JSON.stringify(data)}`);
  return { id: data.id, uri: data.uri };
}

async function uploadBinary(uri, filePath) {
  const size = statSync(filePath).size;
  const body = readFileSync(filePath);
  const res = await fetch(uri, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${accessToken}`,
      offset: '0',
      file_size: String(size),
      'Content-Type': 'application/octet-stream',
    },
    body,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`Upload response not JSON: ${text.slice(0, 200)}`); }
  if (data.success !== true) throw new Error(`Upload failed: ${text.slice(0, 300)}`);
}

async function waitReady(containerId, maxMs = 300_000) {
  const url = `${GRAPH_BASE}/${containerId}?fields=status_code,video_status&access_token=${encodeURIComponent(accessToken)}`;
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    const data = await fetch(url).then((r) => r.json());
    if (data.error) throw new Error(`Status check: ${data.error.message}`);
    const s = data.status_code;
    if (s === 'FINISHED') return;
    if (s === 'ERROR' || s === 'EXPIRED') throw new Error(`Container ${s}: ${JSON.stringify(data.video_status ?? data)}`);
    process.stdout.write('.');
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error('Timeout waiting for video processing');
}

async function publish(igUserId, containerId) {
  const params = new URLSearchParams({ creation_id: containerId, access_token: accessToken });
  const res = await fetch(`${GRAPH_BASE}/${igUserId}/media_publish?${params}`, { method: 'POST' });
  const data = await res.json();
  if (data.error) throw new Error(`Publish: ${data.error.message} (code ${data.error.code})`);
  return data.id;
}

async function main() {
  const clip = findNextClip(ACCOUNT, 'instagram');
  if (!clip) {
    console.log(`[IG] No pending instagram clips for ${ACCOUNT}. Nothing to do.`);
    return;
  }

  console.log(`[IG] Clip:    ${clip.clipFile} (${clip.remainingClips} in folder)`);
  console.log(`[IG] Caption: ${clip.caption || '(none)'}`);
  console.log('[IG] Resolving IG Business Account ID...');

  const igUserId = await resolveIgUserId();
  console.log(`[IG] IG User ID: ${igUserId}`);

  const { path: uploadPath, temp: tempPath } = ensureVertical(clip.clipPath);
  console.log(`[IG] Uploading: ${uploadPath}`);

  try {
    const { id: containerId, uri } = await createContainer(igUserId, clip.caption);
    console.log(`[IG] Container: ${containerId}`);

    await uploadBinary(uri, uploadPath);
    console.log('[IG] Binary uploaded. Waiting for processing...');

    await waitReady(containerId);
    console.log('\n[IG] Processing done. Publishing...');

    const mediaId = await publish(igUserId, containerId);
    console.log(`[IG] Published! Media ID: ${mediaId}`);

    deleteClipAndCleanup(clip.folderPath, clip.clipBase);
    console.log(`[IG] Deleted ${clip.clipBase} files. Done.`);
  } finally {
    if (tempPath && existsSync(tempPath)) unlinkSync(tempPath);
  }
}

main().catch((err) => {
  console.error('\n[IG] Error:', err.message);
  process.exit(1);
});
