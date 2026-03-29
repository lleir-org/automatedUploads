#!/usr/bin/env node
/**
 * Run next TikTok upload — picks the clip with the smallest number (clip1, clip2, …),
 * uploads it, then moves it to clip_folder/done/ so the next run picks the next clip.
 * For cron: run every 3 hours. Chrome must be running with: npm run chrome (or LaunchAgent).
 */

import 'dotenv/config';
import { readdirSync, readFileSync, existsSync, mkdirSync, renameSync } from 'fs';
import { join, resolve } from 'path';
import { connectToBrowser } from '../src/connect.js';

const account = process.argv.includes('--account')
  ? process.argv[process.argv.indexOf('--account') + 1]
  : null;

const CLIP_FOLDER = resolve(process.cwd(), 'clip_folder');
const DONE_FOLDER = join(CLIP_FOLDER, 'done');
const VIDEO_EXT = ['.mp4', '.mov', '.webm', '.avi', '.mkv'];

function extractNumber(filename) {
  const base = filename.replace(/\.[^.]+$/, '');
  const m = base.match(/clip(\d+)/i);
  return m ? parseInt(m[1], 10) : 0;
}

/**
 * Get the next clip to upload (smallest number). Excludes clip_folder/done/.
 */
function getNextClip() {
  if (!existsSync(CLIP_FOLDER)) return null;
  const files = readdirSync(CLIP_FOLDER);
  const clips = files.filter(
    (f) =>
      VIDEO_EXT.some((ext) => f.toLowerCase().endsWith(ext)) &&
      f.toLowerCase().startsWith('clip') &&
      !f.includes('/')
  );
  if (clips.length === 0) return null;
  clips.sort((a, b) => extractNumber(a) - extractNumber(b));
  const filename = clips[0];
  const base = filename.replace(/\.[^.]+$/, '');
  const path = join(CLIP_FOLDER, filename);
  const captionPath = join(CLIP_FOLDER, `${base}_caption`);
  const captionPathTxt = join(CLIP_FOLDER, `${base}_caption.txt`);
  let description = '';
  if (existsSync(captionPathTxt)) description = readFileSync(captionPathTxt, 'utf-8').trim();
  else if (existsSync(captionPath)) description = readFileSync(captionPath, 'utf-8').trim();
  return { path, description, base, filename, captionPath, captionPathTxt };
}

function moveToDone(video) {
  if (!existsSync(DONE_FOLDER)) mkdirSync(DONE_FOLDER, { recursive: true });
  const base = video.base;
  const filesToMove = [
    [video.path, join(DONE_FOLDER, video.filename)],
    [video.captionPathTxt, join(DONE_FOLDER, `${base}_caption.txt`)],
    [video.captionPath, join(DONE_FOLDER, `${base}_caption`)],
  ];
  for (const [src, dest] of filesToMove) {
    if (existsSync(src)) {
      try {
        renameSync(src, dest);
        console.log('Moved to done:', dest);
      } catch (e) {
        console.warn('Could not move', src, e.message);
      }
    }
  }
}

async function uploadOneVideo(page, video) {
  const url = 'https://www.tiktok.com/tiktokstudio/upload?from=creator_center';
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  console.log('Opened TikTok Studio upload.');

  const fileInput = page.locator('input[type="file"]').first();
  await fileInput.setInputFiles(video.path, { timeout: 5000 });
  console.log('Selected:', video.path);
  await new Promise((r) => setTimeout(r, 1500));

  const buttonByTextActivar = page.getByText('Activar', { exact: true });
  if (await buttonByTextActivar.isVisible().catch(() => false)) {
    await buttonByTextActivar.click({ timeout: 5000 });
    console.log('Clicked "Activar".');
  }

  if (video.description) {
    const descriptionEditor = page.getByRole('combobox').first();
    await descriptionEditor.click({ timeout: 5000 });
    await descriptionEditor.fill(video.description);
    console.log('Filled description.');
  }

  await page.getByRole('radio', { name: 'Ahora' }).click({ timeout: 5000 });
  console.log('Selected "Ahora".');

  // Uncomment when ready to publish:
  // await page.getByRole('button', { name: 'Publicar' }).click({ timeout: 10000 });
  // console.log('Clicked "Publicar".');
}

async function main() {
  const video = getNextClip();
  if (!video) {
    console.log('No clip to upload. Add clip1.mp4, clip2.mp4, … to clip_folder.');
    process.exit(0);
  }

  console.log('Next clip:', video.path);

  let browser;
  try {
    const { browser: b, defaultPage: page } = await connectToBrowser({ account });
    browser = b;
    if (!page) {
      console.error('No open tab. Start Chrome with: npm run chrome');
      process.exit(1);
    }
    await uploadOneVideo(page, video);
    moveToDone(video);
    console.log('Done. Next run will pick the following clip.');
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  } finally {
    if (browser) await browser.close();
  }
}

main();
