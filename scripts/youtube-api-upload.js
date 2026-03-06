#!/usr/bin/env node
/**
 * YouTube Data API v3 — upload a single video from clip_folder (first clip by number).
 * No browser required. Uses OAuth2 credentials from .env.
 *
 * Setup (one-time):
 *   node scripts/youtube-auth.js
 *
 * Run:
 *   node scripts/youtube-api-upload.js
 *   npm run youtube-api
 *
 * Required .env variables:
 *   YOUTUBE_CLIENT_ID
 *   YOUTUBE_CLIENT_SECRET
 *   YOUTUBE_REFRESH_TOKEN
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
import { readdirSync, readFileSync, existsSync, createReadStream, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLIP_FOLDER = join(__dirname, '..', 'clip_folder');
const VIDEO_EXT = ['.mp4', '.mov', '.webm', '.avi', '.mkv'];

function loadFirstClip() {
  if (!existsSync(CLIP_FOLDER)) {
    throw new Error(`clip_folder not found at: ${CLIP_FOLDER}`);
  }

  const files = readdirSync(CLIP_FOLDER);
  const clips = files
    .filter((f) => VIDEO_EXT.some((ext) => f.toLowerCase().endsWith(ext)) && f.toLowerCase().startsWith('clip'))
    .map((filename) => {
      const match = filename.match(/^clip(\d+)/i);
      if (!match) return null;
      return { filename, number: parseInt(match[1], 10) };
    })
    .filter(Boolean)
    .sort((a, b) => a.number - b.number);

  if (clips.length === 0) {
    throw new Error('No clips found in clip_folder (expected clip1.mp4, clip2.mp4, ...)');
  }

  const { filename } = clips[0];
  const base = filename.replace(/\.[^.]+$/, '');
  const captionPath = join(CLIP_FOLDER, `${base}_caption.txt`);
  const captionPathNoExt = join(CLIP_FOLDER, `${base}_caption`);

  let rawCaption = '';
  if (existsSync(captionPath)) {
    rawCaption = readFileSync(captionPath, 'utf-8').trim();
  } else if (existsSync(captionPathNoExt)) {
    rawCaption = readFileSync(captionPathNoExt, 'utf-8').trim();
  }

  const lines = rawCaption.split('\n');
  const title = (lines[0] || base).slice(0, 100);
  const description = lines.slice(1).join('\n').trim().slice(0, 5000);

  return {
    path: join(CLIP_FOLDER, filename),
    title,
    description,
  };
}

function buildOAuthClient() {
  const clientId = (process.env.YOUTUBE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID)?.trim();
  const clientSecret = (process.env.YOUTUBE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET)?.trim();
  const refreshToken = process.env.YOUTUBE_REFRESH_TOKEN?.trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      'Missing YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, or YOUTUBE_REFRESH_TOKEN in .env\n' +
      'Run: node scripts/youtube-auth.js  to obtain a refresh token.'
    );
  }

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

async function main() {
  const clip = loadFirstClip();
  const oauth2Client = buildOAuthClient();

  console.log('\n=== YouTube API Upload ===\n');
  const video = await uploadToYouTube(oauth2Client, clip);

  console.log('\n=== Upload complete ===');
  console.log(`Video ID:  ${video.id}`);
  console.log(`Title:     ${video.snippet?.title}`);
  console.log(`Privacy:   ${video.status?.privacyStatus}`);
  console.log(`URL:       https://www.youtube.com/watch?v=${video.id}`);
}

main().catch((err) => {
  console.error('\nError:', err.message);
  process.exit(1);
});
