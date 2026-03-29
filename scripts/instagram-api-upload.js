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
import { readFileSync, statSync } from 'fs';
import { findNextClip, deleteClipAndCleanup } from '../src/processed-folder.js';

const account = process.argv.includes('--account')
  ? process.argv[process.argv.indexOf('--account') + 1]
  : 'aqualityguy';

const GRAPH_API_VERSION = 'v21.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;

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

/**
 * Upload a Reel to Instagram. Used by orchestrators and standalone main().
 * @param {{ clipPath: string, caption: string, folderPath?: string, account?: string }} clip
 */
export async function uploadInstagramReel({ clipPath, caption, folderPath, clipBase, account }) {
  const accountKey = account?.toUpperCase();
  const accessToken = (
    (accountKey && process.env[`INSTAGRAM_ACCESS_TOKEN_${accountKey}`]) ??
    process.env.INSTAGRAM_ACCESS_TOKEN_LONG ??
    process.env.INSTAGRAM_ACCESS_TOKEN
  )?.trim();
  if (!accessToken) throw new Error(`Missing INSTAGRAM_ACCESS_TOKEN_${accountKey ?? 'LONG'} in .env`);

  let igUserId = (
    (accountKey && process.env[`INSTAGRAM_IG_USER_ID_${accountKey}`]) ??
    process.env.INSTAGRAM_IG_USER_ID
  )?.trim();
  if (!igUserId) {
    console.log('[IG] Resolving Instagram Business Account ID...');
    igUserId = await getInstagramUserId(accessToken);
    console.log('[IG] IG User ID:', igUserId);
  }

  const trimmedCaption = (caption || '').slice(0, 2200);
  console.log(`[IG] Uploading: ${clipPath}`);
  const { id: containerId, uri } = await createReelsContainer(igUserId, trimmedCaption, accessToken);
  await uploadVideoToRupload(uri, clipPath, accessToken);
  await waitForContainerReady(containerId, accessToken);
  await publishContainer(igUserId, containerId, accessToken);
  if (folderPath && clipBase) {
    deleteClipAndCleanup(folderPath, clipBase);
    console.log(`[IG] Deleted ${clipBase} files.`);
  }
  console.log('[IG] Published.');
}

async function main() {
  const clip = findNextClip(account, 'instagram');
  if (!clip) {
    console.log(`No pending instagram clips for ${account}. Nothing to do.`);
    process.exit(0);
  }
  console.log(`[IG] Account: ${account}`);
  console.log(`[IG] Clip:    ${clip.clipFile} (${clip.remainingClips} remaining)`);
  await uploadInstagramReel({ ...clip, account });
}

const isMain = process.argv[1]?.endsWith('instagram-api-upload.js');
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
