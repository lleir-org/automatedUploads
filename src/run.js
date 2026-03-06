#!/usr/bin/env node
/**
 * Run a Playwright script in the already-opened browser.
 * Usage: node src/run.js [path/to/script.js]
 * Script receives: { browser, context, page } and can use the existing (e.g. logged-in) page.
 */

import 'dotenv/config';
import { connectToBrowser } from './connect.js';
import { pathToFileURL } from 'url';
import path from 'path';

async function main() {
  const scriptPath = process.argv[2] || process.env.SCRIPT_PATH;
  if (!scriptPath) {
    console.error('Usage: node src/run.js <script.js>');
    console.error('   or set SCRIPT_PATH in .env');
    process.exit(1);
  }

  const resolvedPath = path.isAbsolute(scriptPath)
    ? scriptPath
    : path.resolve(process.cwd(), scriptPath);

  const fileUrl = pathToFileURL(resolvedPath).href;
  let runScript;
  try {
    const mod = await import(fileUrl);
    runScript = mod.default ?? mod.run ?? mod;
  } catch (e) {
    console.error('Failed to load script:', resolvedPath, e.message);
    process.exit(1);
  }

  if (typeof runScript !== 'function') {
    console.error('Script must export a function: run({ browser, context, page })');
    process.exit(1);
  }

  let browser;
  try {
    const result = await connectToBrowser({});
    browser = result.browser;
    const { context, defaultPage: page } = result;
    await runScript({ browser, context, page });
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  } finally {
    if (browser) await browser.close();
  }
}

main();
