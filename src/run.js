#!/usr/bin/env node
/**
 * Run a Playwright script in the already-opened browser.
 * Usage: node src/run.js [path/to/script.js] [--account aqualityguy|agenticmonkey]
 * Script receives: { browser, context, page, account } and can use the existing (e.g. logged-in) page.
 */

import 'dotenv/config';
import { connectToBrowser } from './connect.js';
import { pathToFileURL } from 'url';
import path from 'path';

function parseArgs(argv) {
  const args = argv.slice(2);
  let scriptPath = null;
  let account = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--account' && i + 1 < args.length) {
      account = args[++i];
    } else if (!args[i].startsWith('--') && !scriptPath) {
      scriptPath = args[i];
    }
  }

  return { scriptPath: scriptPath || process.env.SCRIPT_PATH, account };
}

async function main() {
  const { scriptPath, account } = parseArgs(process.argv);

  if (!scriptPath) {
    console.error('Usage: node src/run.js <script.js> [--account aqualityguy|agenticmonkey]');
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

  const label = account ? ` (account ${account.toUpperCase()})` : '';
  console.log(`Connecting to Chrome${label}…`);

  let browser;
  try {
    const result = await connectToBrowser({ account });
    browser = result.browser;
    const { context, defaultPage: page } = result;
    await runScript({ browser, context, page, account: account || 'aqualityguy' });
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  } finally {
    if (browser) await browser.close();
  }
}

main();
