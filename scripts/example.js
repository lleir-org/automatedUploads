/**
 * Example script run in the already-opened browser.
 * Your browser must be launched with remote debugging and you can be already logged in.
 *
 * Run: npm run example
 * Or:  node src/run.js scripts/example.js
 */

/**
 * @param {{ browser: import('playwright').Browser, context: import('playwright').BrowserContext, page: import('playwright').Page | null }} arg
 */
export default async function run({ browser, context, page }) {
  if (!page) {
    console.error('No open tab found.');
    console.error('');
    console.error('Use the project Chrome (so the same process has the tab and the debug port):');
    console.error('  1. Run:  npm run chrome');
    console.error('  2. In that Chrome window, open your site and log in.');
    console.error('  3. Run this script again.');
    process.exit(1);
  }

  const url = page.url();
  console.log('Using already-open tab. URL:', url);
  console.log('Title:', await page.title());

  // Example: short delay (replace with real actions)
  await new Promise((r) => setTimeout(r, 1000));

  // Example: take a screenshot (optional, uncomment to use)
  // await page.screenshot({ path: 'screenshot.png' });
  // console.log('Screenshot saved to screenshot.png');

  // Add your automation here, e.g.:
  // await page.click('button[type="submit"]');
  // await page.fill('#file-input', '/path/to/file');
}
