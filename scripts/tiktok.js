/**
 * TikTok — upload the next pending clip for the given account, then delete it.
 * Run: node src/run.js scripts/tiktok.js [--account aqualityguy|agenticmonkey]
 */

import { findNextClip, deleteClipAndCleanup } from '../src/processed-folder.js';

/**
 * Upload one video to TikTok.
 */
async function uploadTikTok({ page, clipPath, description }) {
  const url = 'https://www.tiktok.com/tiktokstudio/upload?from=creator_center';
  await page.goto(url, { waitUntil: 'domcontentloaded' });

  const fileInput = page.locator('input[type="file"]').first();
  await fileInput.setInputFiles(clipPath, { timeout: 5000 });
  console.log('[TT] Selected file:', clipPath);
  await new Promise((r) => setTimeout(r, 1500));

  const buttonActivar = page.getByText('Activar', { exact: true });
  if (await buttonActivar.isVisible().catch(() => false)) {
    await buttonActivar.click({ timeout: 5000 });
    console.log('[TT] Clicked "Activar".');
  }

  if (description) {
    const editor = page.getByRole('combobox').first();
    await editor.click({ timeout: 5000 });
    await editor.fill(description);
    console.log('[TT] Filled description.');
  }

  await page.getByRole('button', { name: 'Publicar' }).click({ timeout: 5000 });
  console.log('[TT] Clicked "Publicar".');
  await page.getByRole('button', { name: 'Publicar ahora' }).click({ timeout: 5000 });
  console.log('[TT] Clicked "Publicar ahora".');
}

export default async function run({ browser, context, page, account }) {
  if (!page) {
    console.error('No open tab. Run: npm run chrome  then open a tab and try again.');
    process.exit(1);
  }

  const clip = findNextClip(account, 'tiktok');
  if (!clip) {
    console.log(`No pending TikTok clips for ${account}. Nothing to do.`);
    return;
  }

  console.log(`[TT] Account: ${account}`);
  console.log(`[TT] Folder:  ${clip.folder}`);
  console.log(`[TT] Clip:    ${clip.clipFile} (${clip.remainingClips} remaining)`);
  console.log(`[TT] Caption: ${clip.caption || '(none)'}`);

  await uploadTikTok({ page, clipPath: clip.clipPath, description: clip.caption });

  deleteClipAndCleanup(clip.folderPath, clip.clipBase);
  console.log(`[TT] Deleted ${clip.clipBase} files. Done.`);
}
