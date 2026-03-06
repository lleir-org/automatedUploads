/**
 * TikTok — upload list of videos from clip_folder, schedule each every 2 hours.
 * Run: node src/run.js scripts/tiktok.js
 *
 * Videos: clip_folder/clip*, descriptions: clip_folder/clip*_caption
 */

import { readdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLIP_FOLDER = join(__dirname, '..', 'clip_folder');

const VIDEO_EXT = ['.mp4', '.mov', '.webm', '.avi', '.mkv'];

/**
 * Build VIDEO_LIST from clip_folder: each clip file + matching clip*_caption as description.
 * Always picks clips starting from the lowest available number (clip1, clip2, clip3...).
 * If clip1 and clip2 don't exist, starts from clip3, etc.
 * @returns {{ path: string, description: string }[]}
 */
function loadVideoListFromClipFolder() {
  if (!existsSync(CLIP_FOLDER)) {
    return [];
  }
  const files = readdirSync(CLIP_FOLDER);
  const clips = files
    .filter((f) => VIDEO_EXT.some((ext) => f.toLowerCase().endsWith(ext)) && f.toLowerCase().startsWith('clip'))
    .map((filename) => {
      // Extract number from filename (e.g., "clip3.mp4" -> 3)
      const match = filename.match(/^clip(\d+)/i);
      if (!match) return null;
      const number = parseInt(match[1], 10);
      return { filename, number };
    })
    .filter((item) => item !== null)
    .sort((a, b) => a.number - b.number); // Sort numerically

  if (clips.length === 0) {
    return [];
  }

  // Find the lowest number and process all clips sequentially from that point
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

const VIDEO_LIST = loadVideoListFromClipFolder();

/** Start date for scheduling (first slot). */
const SCHEDULE_START_DATE = new Date();

/**
 * Builds schedule slots: one every 2 hours, every day.
 * @param {Date} start
 * @param {number} count
 * @returns {{ date: string, time: string, datetime: Date }[]}
 */
function buildSlotsEveryTwoHours(start, count) {
  const slots = [];
  const d = new Date(start);
  d.setMinutes(0, 0, 0);
  d.setSeconds(0, 0, 0);
  const twoHoursMs = 2 * 60 * 60 * 1000;

  for (let i = 0; i < count; i++) {
    const datetime = new Date(d.getTime() + i * twoHoursMs);
    const date = datetime.toISOString().slice(0, 10); // YYYY-MM-DD
    const time = datetime.toTimeString().slice(0, 5); // HH:MM
    slots.push({ date, time, datetime });
  }
  return slots;
}

export default async function run({ browser, context, page }) {
  if (!page) {
    console.error('No open tab found. Run: npm run chrome  then open a tab and try again.');
    process.exit(1);
  }

  if (VIDEO_LIST.length === 0) {
    console.error('No clips found. Put video files (clip*.mp4, etc.) and optional clip*_caption in ./clip_folder');
    process.exit(1);
  }

  const slots = buildSlotsEveryTwoHours(SCHEDULE_START_DATE, VIDEO_LIST.length);

  const url = 'https://www.tiktok.com/tiktokstudio/upload?from=creator_center';
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  console.log('Opened TikTok Studio upload. Title:', await page.title());

  for (let i = 0; i < VIDEO_LIST.length; i++) {
    const video = VIDEO_LIST[i];
    const slot = slots[i];
    const description = video.description ?? '';

    console.log(`[${i + 1}/${VIDEO_LIST.length}] Video: ${video.path} → ${slot.date} ${slot.time}`);

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(video.path, { timeout: 5000 });
    console.log('Selected file from clip_folder:', video.path);
    await new Promise((r) => setTimeout(r, 1500));

    const buttonByTextActivar = page.getByText('Activar', { exact: true });
    if (await buttonByTextActivar.isVisible().catch(() => false)) {
      await buttonByTextActivar.click({ timeout: 5000 });
      console.log('Clicked "Activar".');
    }

    if (description) {
      const descriptionEditor = page.getByRole('combobox').first();
      await descriptionEditor.click({ timeout: 5000 });
      await descriptionEditor.fill(description);
      console.log('Filled video description.');
    }

  

    await page.getByRole('button', { name: 'Publicar' }).click({ timeout: 5000 });
    console.log('Clicked "Publicar".');

    await page.getByRole('button', { name: 'Publicar ahora' }).click({ timeout: 5000 });
    console.log('Clicked "Publicar ahora".');

    // TODO: add locators when you have them. Example usage:
    // await page.locator('DATE_SELECTOR').fill(slot.date);   // e.g. input[type="date"] or data-e2e
    // await page.locator('TIME_SELECTOR').fill(slot.time);   // e.g. input[type="time"] or data-e2e
    // slot.date is 'YYYY-MM-DD', slot.time is 'HH:MM'

    // Placeholder: uncomment and replace selectors once you have them
    // const dateSelector = page.locator('…');  // your date picker locator
    // const timeSelector = page.locator('…');   // your time picker locator
    // await dateSelector.fill(slot.date);
    // await timeSelector.fill(slot.time);

    // If you need to submit and then go back for the next video, add here:
    // await page.getByRole('button', { name: 'Publicar' }).click();
    // await page.goto(url, { waitUntil: 'domcontentloaded' });
  }
}
