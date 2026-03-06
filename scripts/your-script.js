/**
 * Your script — edit this and run: node src/run.js scripts/your-script.js
 * Browser must be open with remote debugging: --remote-debugging-port=9222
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

  console.log('Using already-open tab. URL:', page.url());
  console.log('Title:', await page.title());

  // Add your automation here, e.g.:
  // await page.goto('https://example.com');
  // await page.click('button[type="submit"]');
  // await page.fill('#file-input', '/path/to/file');
}
