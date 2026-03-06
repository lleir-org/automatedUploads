/**
 * Instagram — run in the already-opened browser.
 * Run: node src/run.js scripts/instagram.js
 */

export default async function run({ browser, context, page }) {
  if (!page) {
    console.error('No open tab found. Run: npm run chrome  then open a tab and try again.');
    process.exit(1);
  }

  const url = 'https://www.instagram.com/';
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  console.log('Opened Instagram. Title:', await page.title());

  // Add your automation here, e.g.:
  // await page.click('a[href="/reels/"]');
  // await page.waitForSelector('video');
}
