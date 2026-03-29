/**
 * Utility to scan clip_folder/ and find pending upload jobs.
 *
 * Structure:
 *   clip_folder/
 *     <account>/
 *       <platform_prefix>_<timestamp>/   ← one upload job
 *         clip.mp4
 *         clip_caption.txt
 *         clip_social_title.txt
 *         uploaded.txt                   ← created after upload, then folder is deleted
 *
 * Platform prefix → platform:
 *   instagram_*         → 'instagram'
 *   instagram_zoom_*    → 'instagram'
 *   tiktok_*            → 'tiktok'
 *   youtube_shorts_*    → 'youtube'
 *   youtube_shorts_zoom_* → 'youtube'
 */

import { existsSync, readdirSync, readFileSync, writeFileSync, statSync, rmSync, unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const CLIP_FOLDER = join(__dirname, '..', 'clip_folder');

const VIDEO_EXT = ['.mp4', '.mov', '.webm', '.avi', '.mkv'];

const PREFIX_TO_PLATFORM = {
  'instagram_zoom_': 'instagram',
  'instagram_':      'instagram',
  'tiktok_':         'tiktok',
  'youtube_shorts_zoom_': 'youtube',
  'youtube_shorts_': 'youtube',
};

function isDir(p) {
  try { return statSync(p).isDirectory(); } catch { return false; }
}

function readText(p) {
  return existsSync(p) ? readFileSync(p, 'utf-8').trim() : '';
}

function detectPlatform(folderName) {
  for (const [prefix, platform] of Object.entries(PREFIX_TO_PLATFORM)) {
    if (folderName.startsWith(prefix)) return platform;
  }
  return null;
}

function findVideoFile(folderPath) {
  return readdirSync(folderPath).find((f) =>
    VIDEO_EXT.some((ext) => f.toLowerCase().endsWith(ext))
  ) ?? null;
}

/**
 * Find all pending upload jobs for an account, filtered by allowed prefixes.
 * Sorted oldest-first by folder birthtime.
 *
 * @param {string} account - e.g. 'aqualityguy'
 * @param {string[]} allowedPrefixes - e.g. ['instagram_', 'tiktok_', 'youtube_shorts_']
 * @returns {{ folderPath, platform, clipPath, caption, socialTitle }[]}
 */
export function findPendingJobs(account, allowedPrefixes) {
  const accountDir = join(CLIP_FOLDER, account);
  if (!existsSync(accountDir)) return [];

  const results = [];

  for (const folder of readdirSync(accountDir)) {
    const folderPath = join(accountDir, folder);
    if (!isDir(folderPath)) continue;
    if (existsSync(join(folderPath, 'uploaded.txt'))) continue;

    const matchedPrefix = allowedPrefixes.find((p) => folder.startsWith(p));
    if (!matchedPrefix) continue;

    const platform = detectPlatform(folder);
    if (!platform) continue;

    const videoFile = findVideoFile(folderPath);
    if (!videoFile) continue;

    results.push({
      folder,
      folderPath,
      platform,
      clipPath: join(folderPath, videoFile),
      caption: readText(join(folderPath, 'clip_caption.txt')),
      socialTitle: readText(join(folderPath, 'clip_social_title.txt')),
    });
  }

  return results.sort((a, b) => {
    const ta = statSync(join(CLIP_FOLDER, account, a.folder)).birthtime;
    const tb = statSync(join(CLIP_FOLDER, account, b.folder)).birthtime;
    return ta - tb;
  });
}

/**
 * Find the next (oldest) pending job for an account.
 */
export function findNextJob(account, allowedPrefixes) {
  return findPendingJobs(account, allowedPrefixes)[0] ?? null;
}

/**
 * Mark a folder as uploaded and delete it.
 */
export function markUploadedAndDelete(folderPath) {
  rmSync(folderPath, { recursive: true, force: true });
  console.log(`Deleted: ${folderPath}`);
}

// --- Clip-level helpers (multi-clip folders) ---

function extractClipNumber(filename) {
  const m = filename.match(/^clip(\d+)/i);
  return m ? parseInt(m[1], 10) : Infinity;
}

/**
 * List all video clips in a folder, sorted by clip number (clip1, clip2, … clip10, …).
 */
export function findClipsInFolder(folderPath) {
  if (!existsSync(folderPath)) return [];
  return readdirSync(folderPath)
    .filter((f) => VIDEO_EXT.some((ext) => f.toLowerCase().endsWith(ext)) && /^clip\d+/i.test(f))
    .sort((a, b) => extractClipNumber(a) - extractClipNumber(b));
}

/**
 * Find the next single clip to upload for a given account + platform.
 * Returns the first clip (by number) in the oldest pending folder, or null.
 */
export function findNextClip(account, platform) {
  const prefixes = Object.entries(PREFIX_TO_PLATFORM)
    .filter(([, p]) => p === platform)
    .map(([prefix]) => prefix);

  const jobs = findPendingJobs(account, prefixes);
  for (const job of jobs) {
    const clips = findClipsInFolder(job.folderPath);
    if (clips.length === 0) continue;
    const clipFile = clips[0];
    const base = clipFile.replace(/\.[^.]+$/, '');
    return {
      ...job,
      clipFile,
      clipPath: join(job.folderPath, clipFile),
      clipBase: base,
      caption: readText(join(job.folderPath, `${base}_caption.txt`)),
      socialTitle: readText(join(job.folderPath, `${base}_social_title.txt`)),
      remainingClips: clips.length,
    };
  }
  return null;
}

/**
 * Delete a clip and all its associated files (srt, txt, vtt, caption, summary, etc.).
 * If no video files remain in the folder, delete the folder entirely.
 */
export function deleteClipAndCleanup(folderPath, clipBase) {
  const files = readdirSync(folderPath);
  const pattern = new RegExp(`^${clipBase}([._]|$)`, 'i');
  for (const f of files) {
    if (pattern.test(f)) {
      const p = join(folderPath, f);
      try { unlinkSync(p); } catch { /* ignore */ }
    }
  }

  const remaining = readdirSync(folderPath).filter((f) =>
    VIDEO_EXT.some((ext) => f.toLowerCase().endsWith(ext))
  );
  if (remaining.length === 0) {
    rmSync(folderPath, { recursive: true, force: true });
    console.log(`Folder empty → deleted: ${folderPath}`);
  }
}

// --- Legacy helpers used by standalone upload scripts ---

export function findNextFolder(platform) {
  const prefixes = Object.entries(PREFIX_TO_PLATFORM)
    .filter(([, p]) => p === platform)
    .map(([prefix]) => prefix);

  if (!existsSync(CLIP_FOLDER)) return null;

  const candidates = [];
  for (const account of readdirSync(CLIP_FOLDER)) {
    const jobs = findPendingJobs(account, prefixes);
    candidates.push(...jobs.map((j) => ({ ...j, account })));
  }

  return candidates.sort((a, b) => {
    const ta = statSync(join(CLIP_FOLDER, a.account, a.folder)).birthtime;
    const tb = statSync(join(CLIP_FOLDER, b.account, b.folder)).birthtime;
    return ta - tb;
  })[0] ?? null;
}

export function markPlatformUploaded(folderPath, _platform) {
  writeFileSync(join(folderPath, 'uploaded.txt'), new Date().toISOString() + '\n');
}

export function markAsUploaded(folderPath) {
  writeFileSync(join(folderPath, 'uploaded.txt'), new Date().toISOString() + '\n');
}
