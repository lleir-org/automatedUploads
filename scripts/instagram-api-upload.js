#!/usr/bin/env node
/**
 * Instagram API — upload a single Reel from clip_folder (first clip by enumeration).
 * No browser required. Uses INSTAGRAM_ACCESS_TOKEN and optional INSTAGRAM_IG_USER_ID from .env.
 *
 * Run: node scripts/instagram-api-upload.js
 * Or:  npm run instagram-api
 *
 * Same folder as TikTok: clip_folder/clip*.mp4 and clip*_caption.txt. Uploads only the first clip (e.g. clip1).
 */

import 'dotenv/config';
import { readdirSync, readFileSync, existsSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLIP_FOLDER = join(__dirname, '..', 'clip_folder');

const VIDEO_EXT = ['.mp4', '.mov', '.webm', '.avi', '.mkv'];
const GRAPH_API_VERSION = 'v21.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;

function loadVideoListFromClipFolder() {
  if (!existsSync(CLIP_FOLDER)) {
    return [];
  }
  const files = readdirSync(CLIP_FOLDER);
  const clips = files
    .filter((f) => VIDEO_EXT.some((ext) => f.toLowerCase().endsWith(ext)) && f.toLowerCase().startsWith('clip'))
    .map((filename) => {
      const match = filename.match(/^clip(\d+)/i);
      if (!match) return null;
      const number = parseInt(match[1], 10);
      return { filename, number };
    })
    .filter((item) => item !== null)
    .sort((a, b) => a.number - b.number);

  if (clips.length === 0) return [];

  const lowestNumber = clips[0].number;
  const processedClips = clips.filter((item) => item.number >= lowestNumber);

  return processedClips.map((item) => {
    const filename = item.filename;
    const base = filename.replace(/\.[^.]+$/, '');
    const captionPath = join(CLIP_FOLDER, `${base}_caption`);
    const captionPathTxt = join(CLIP_FOLDER, `${base}_caption.txt`);
    let description = '';
    if (existsSync(captionPathTxt)) {
      description = readFileSync(captionPathTxt, 'utf-8').trim();
    } else if (existsSync(captionPath)) {
      description = readFileSync(captionPath, 'utf-8').trim();
    }
    return {
      path: join(CLIP_FOLDER, filename),
      description,
    };
  });
}

/**
 * Resolve Instagram Business Account ID from token.
 * Supports Page token (me = Page) or User token (me/accounts → first page with IG).
 */
async function getInstagramUserId(accessToken) {
  const url = `${GRAPH_BASE}/me?fields=instagram_business_account&access_token=${encodeURIComponent(accessToken)}`;
  const res = await fetch(url);
  const data = await res.json();
  if (data.instagram_business_account?.id) {
    return data.instagram_business_account.id;
  }
  if (data.error?.code === 190 || data.error?.message?.includes('token')) {
    throw new Error(`Invalid or expired token: ${data.error?.message ?? 'check INSTAGRAM_ACCESS_TOKEN'}`);
  }
  const accountsUrl = `${GRAPH_BASE}/me/accounts?fields=id,instagram_business_account&access_token=${encodeURIComponent(accessToken)}`;
  const accountsRes = await fetch(accountsUrl);
  const accountsData = await accountsRes.json();
  console.log("");
  console.log("");
  console.log(accountsData);
  console.log("");
  console.log("");
  const pageWithIg = accountsData.data?.find((p) => p.instagram_business_account?.id);
  if (pageWithIg?.instagram_business_account?.id) {
    return pageWithIg.instagram_business_account.id;
  }
  throw new Error('Could not get Instagram Business Account ID. Link Instagram to your Page and use a token with instagram_basic and instagram_content_publish.');
}

/**
 * Create Reels container (resumable) and return { id, uri }.
 */
async function createReelsContainer(igUserId, caption, accessToken) {
  const params = new URLSearchParams({
    media_type: 'REELS',
    upload_type: 'resumable',
    access_token: accessToken,
  });
  if (caption) params.set('caption', caption);
  const url = `${GRAPH_BASE}/${igUserId}/media?${params.toString()}`;
  const res = await fetch(url, { method: 'POST' });
  const data = await res.json();
  if (data.error) {
    throw new Error(`Create container failed: ${data.error.message} (code ${data.error.code})`);
  }
  if (!data.id || !data.uri) {
    throw new Error('Create container: missing id or uri in response');
  }
  return { id: data.id, uri: data.uri };
}

/**
 * Upload video binary to rupload.facebook.com.
 */
async function uploadVideoToRupload(uri, filePath, accessToken) {
  const size = statSync(filePath).size;
  const body = readFileSync(filePath);
  const res = await fetch(uri, {
    method: 'POST',
    headers: {
      'Authorization': `OAuth ${accessToken}`,
      'offset': '0',
      'file_size': String(size),
      'Content-Type': 'application/octet-stream',
    },
    body,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Upload response not JSON: ${text.slice(0, 200)}`);
  }
  if (data.debug_info?.type === 'ProcessingFailedError' || (data.success === false && !data.success)) {
    const msg = data.debug_info?.message ?? data.message ?? text;
    throw new Error(`Upload failed: ${msg}`);
  }
  if (data.success !== true) {
    throw new Error(`Upload failed: ${text.slice(0, 300)}`);
  }
  return data;
}

/**
 * Poll container status until FINISHED or ERROR (or timeout).
 */
async function waitForContainerReady(containerId, accessToken, maxWaitMs = 300_000) {
  const url = `${GRAPH_BASE}/${containerId}?fields=status_code,video_status&access_token=${encodeURIComponent(accessToken)}`;
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const res = await fetch(url);
    const data = await res.json();
    if (data.error) {
      throw new Error(`Status check failed: ${data.error.message}`);
    }
    const status = data.status_code;
    if (status === 'FINISHED') return true;
    if (status === 'ERROR' || status === 'EXPIRED') {
      throw new Error(`Container ${status}: ${JSON.stringify(data.video_status || data)}`);
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error('Timeout waiting for video processing');
}

/**
 * Publish the container to Instagram.
 */
async function publishContainer(igUserId, containerId, accessToken) {
  const params = new URLSearchParams({
    creation_id: containerId,
    access_token: accessToken,
  });
  const url = `${GRAPH_BASE}/${igUserId}/media_publish?${params.toString()}`;
  const res = await fetch(url, { method: 'POST' });
  const data = await res.json();
  if (data.error) {
    throw new Error(`Publish failed: ${data.error.message} (code ${data.error.code})`);
  }
  return data;
}

async function main() {
  const accessToken = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  let igUserId = process.env.INSTAGRAM_IG_USER_ID?.trim();

  if (!accessToken) {
    console.error('Missing INSTAGRAM_ACCESS_TOKEN. Add it to .env (see .env.example).');
    process.exit(1);
  }

  const allClips = loadVideoListFromClipFolder();
  if (allClips.length === 0) {
    console.error('No clips found in clip_folder (clip*.mp4 etc. with optional clip*_caption.txt).');
    process.exit(1);
  }

  // Upload only the first clip by enumeration (same idea as cron/next for TikTok).
  const videoList = allClips.slice(0, 1);

  if (!igUserId) {
    console.log('Resolving Instagram Business Account ID from token...');
    igUserId = await getInstagramUserId(accessToken);
    console.log('IG User ID:', igUserId);
  }

  console.log(`Uploading 1 Reel to Instagram (first clip by number)...`);

  for (let i = 0; i < videoList.length; i++) {
    const video = videoList[i];
    const caption = (video.description || '').slice(0, 2200);
    console.log(`Clip: ${video.path}`);

    const { id: containerId, uri } = await createReelsContainer(igUserId, caption, accessToken);
    await uploadVideoToRupload(uri, video.path, accessToken);
    await waitForContainerReady(containerId, accessToken);
    await publishContainer(igUserId, containerId, accessToken);
    console.log(`  Published.`);
  }

  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
