#!/usr/bin/env node
/**
 * YouTube Data API v3 — upload a single video from clip_folder (first clip by number).
 * No browser required. Uses OAuth2 credentials from .env.
 *
 * Setup (one-time):
 *   node scripts/youtube-auth.js
 *
 * Run:
 *   node scripts/youtube-api-upload.js           (uses account A by default)
 *   node scripts/youtube-api-upload.js --account=B
 *   npm run youtube-api
 *
 * Required .env variables:
 *   YOUTUBE_CLIENT_ID
 *   YOUTUBE_CLIENT_SECRET
 *   YOUTUBE_REFRESH_TOKEN_A            (or YOUTUBE_REFRESH_TOKEN_LONG / YOUTUBE_REFRESH_TOKEN as fallback)
 *   YOUTUBE_REFRESH_TOKEN_AGENTICCMONKEY
 *
 * Optional .env variables:
 *   YOUTUBE_PRIVACY   - public | unlisted | private (default: private)
 *   YOUTUBE_CATEGORY  - numeric category ID (default: 22 = People & Blogs)
 *
 * Reads from clip_folder/:
 *   clip1.mp4, clip1_caption.txt  (same structure as TikTok / Instagram scripts)
 *   The caption file's first line is used as the title (max 100 chars).
 *   The rest of the caption is used as the description (max 5000 chars).
 */

import 'dotenv/config';
import { google } from 'googleapis';
import { createReadStream, statSync, existsSync, unlinkSync } from 'fs';
import { execSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { findNextClip, deleteClipAndCleanup } from '../src/processed-folder.js';

/**
 * Ensure the video is vertical (9:16) for YouTube Shorts classification.
 * If horizontal, transcode to 1080x1920. Returns { path, temp }.
 */
function ensureVertical(clipPath) {
  const info = execSync(`ffprobe -v quiet -print_format json -show_streams "${clipPath}"`, { encoding: 'utf-8' });
  const video = JSON.parse(info).streams.find((s) => s.codec_type === 'video');
  if (!video || video.height >= video.width) return { path: clipPath, temp: null };

  const tempPath = join(tmpdir(), `yt_shorts_${Date.now()}.mp4`);
  console.log(`[YT] Transcoding ${video.width}x${video.height} → 1080x1920 (9:16) for Shorts...`);
  execSync(
    `ffmpeg -y -i "${clipPath}" ` +
    `-vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1" ` +
    `-c:v libx264 -preset fast -crf 23 -c:a aac -b:a 128k -r 30 "${tempPath}"`,
    { stdio: 'inherit' }
  );
  return { path: tempPath, temp: tempPath };
}

const account = process.argv.includes('--account')
  ? process.argv[process.argv.indexOf('--account') + 1]
  : 'aqualityguy';

function buildOAuthClient(account) {
  const clientId = (process.env.YOUTUBE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID)?.trim();
  const clientSecret = (process.env.YOUTUBE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET)?.trim();
  const refreshToken = (
    process.env[`YOUTUBE_REFRESH_TOKEN_${account}`] ??
    process.env.YOUTUBE_REFRESH_TOKEN_LONG ??
    process.env.YOUTUBE_REFRESH_TOKEN
  )?.trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      `Missing YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, or YOUTUBE_REFRESH_TOKEN_${account} in .env\n` +
      'Run: node scripts/youtube-auth.js  to obtain a refresh token.'
    );
  }
  console.log(`[YT] Account: ${account}`);

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, 'urn:ietf:wg:oauth:2.0:oob');
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  return oauth2Client;
}

async function uploadToYouTube(oauth2Client, clip) {
  const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
  const privacy = process.env.YOUTUBE_PRIVACY?.trim() || 'private';
  const categoryId = process.env.YOUTUBE_CATEGORY?.trim() || '22';
  const fileSize = statSync(clip.path).size;

  console.log(`Title:       ${clip.title}`);
  console.log(`Description: ${clip.description ? clip.description.slice(0, 80) + '...' : '(none)'}`);
  console.log(`Privacy:     ${privacy}`);
  console.log(`File:        ${clip.path} (${(fileSize / 1024 / 1024).toFixed(1)} MB)`);
  console.log('Uploading...');

  // Log the authenticated channel
  try {
    const channelRes = await youtube.channels.list({ part: ['snippet'], mine: true });
    const channel = channelRes.data.items?.[0];
    if (channel) {
      console.log(`[YT] Canal: ${channel.snippet.title} (ID: ${channel.id})`);
      console.log(`[YT] URL: https://www.youtube.com/channel/${channel.id}`);
    } else {
      console.warn('[YT] No se encontró ningún canal asociado a esta cuenta.');
    }
  } catch (e) {
    console.warn('[YT] No se pudo obtener info del canal:', e.message);
  }

  console.log('[YT] Iniciando petición a YouTube Data API v3...');
  let res;
  try {
    res = await youtube.videos.insert(
      {
        part: ['snippet', 'status'],
        requestBody: {
          snippet: {
            title: clip.title,
            description: clip.description,
            categoryId,
          },
          status: {
            privacyStatus: privacy,
            selfDeclaredMadeForKids: false,
          },
        },
        media: {
          body: createReadStream(clip.path),
        },
      },
      {
        onUploadProgress: (evt) => {
          const pct = Math.round((evt.bytesRead / fileSize) * 100);
          process.stdout.write(`\r  Progress: ${pct}% (${(evt.bytesRead / 1024 / 1024).toFixed(1)} MB / ${(fileSize / 1024 / 1024).toFixed(1)} MB)   `);
        },
      }
    );
  } catch (err) {
    process.stdout.write('\n');
    console.error('[YT] Error en la llamada API:', err.message);
    if (err.response) {
      console.error('[YT] HTTP status:', err.response.status);
      console.error('[YT] Response data:', JSON.stringify(err.response.data, null, 2));
    }
    throw err;
  }

  process.stdout.write('\n');
  console.log('[YT] Respuesta completa de la API:');
  console.log(JSON.stringify(res.data, null, 2));
  return res.data;
}

function buildTitle(socialTitle, caption) {
  const rawTitle = socialTitle || caption.split('\n')[0] || 'Untitled';
  const shorts = ' #Shorts';
  return rawTitle.length + shorts.length <= 100
    ? rawTitle + shorts
    : rawTitle.slice(0, 100 - shorts.length) + shorts;
}

/**
 * Upload a Short to YouTube. Used by orchestrators and standalone main().
 * @param {{ clipPath: string, caption: string, socialTitle: string, account: string, folderPath?: string }} opts
 */
export async function uploadYouTubeShort({ clipPath, caption, socialTitle, account, folderPath, clipBase }) {
  const accountKey = account.toUpperCase();
  const oauth2Client = buildOAuthClient(accountKey);
  const title = buildTitle(socialTitle, caption);
  const description = (socialTitle ? caption : caption.split('\n').slice(1).join('\n').trim()).slice(0, 5000);

  console.log('\n[YT] === YouTube API Upload ===');
  const { path: uploadPath, temp: tempPath } = ensureVertical(clipPath);
  let video;
  try {
    video = await uploadToYouTube(oauth2Client, { path: uploadPath, title, description });
  } finally {
    if (tempPath && existsSync(tempPath)) unlinkSync(tempPath);
  }

  if (folderPath && clipBase) {
    deleteClipAndCleanup(folderPath, clipBase);
    console.log(`[YT] Deleted ${clipBase} files.`);
  }

  console.log(`[YT] Video ID: ${video.id}`);
  console.log(`[YT] URL: https://www.youtube.com/watch?v=${video.id}`);
  return video;
}

async function main() {
  const clip = findNextClip(account, 'youtube');
  if (!clip) {
    console.log(`No pending youtube clips for ${account}. Nothing to do.`);
    process.exit(0);
  }
  console.log(`[YT] Account: ${account}`);
  console.log(`[YT] Clip:    ${clip.clipFile} (${clip.remainingClips} remaining)`);
  await uploadYouTubeShort({ ...clip, account });
}

const isMain = process.argv[1]?.endsWith('youtube-api-upload.js');
if (isMain) {
  main().catch((err) => {
    console.error('\nError:', err.message);
    process.exit(1);
  });
}
