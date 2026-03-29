# automateUploads

Run **Playwright** scripts in an **already-opened browser**. Use a session where you're already logged in, then automate actions (e.g. uploads, form fills) in that same window.

## How it works

1. You launch Chrome (or Chromium) with **remote debugging** enabled.
2. You open a site and **log in manually** (or leave any URL open).
3. You run a script; it **connects** to that browser over CDP and runs your automation on the existing tab(s).

No separate browser is started by Playwright — it attaches to your current one.

## Requirements

- **Node.js** 18+
- **Chrome** or **Chromium** (for remote debugging)

## Setup

```bash
npm install
npx playwright install chromium
```

Copy the example env and set the CDP URL if needed:

```bash
cp .env.example .env
# Edit .env: CDP_URL=http://localhost:9222
```

## Usage

### 1. Start Chrome (recommended: project script)

So the same process has the debug port and your tabs, use the project launcher:

```bash
npm run chrome                # aqualityguy — port 9222 (default)
```

This starts Chrome with `--remote-debugging-port=9222` and a dedicated profile (`/tmp/chrome-automate-9222`). The window that opens is the one the script will attach to.

#### Multi-account (two Chrome instances)

You can run **two separate Chrome windows**, each with its own profile and port — one for **aqualityguy** and one for **agenticmonkey**:

```bash
npm run chrome:aqualityguy    # port 9222, profile /tmp/chrome-automate-9222
npm run chrome:agenticmonkey  # port 9223, profile /tmp/chrome-automate-9223
```

Each instance keeps its own cookies/sessions, so you stay logged in to different accounts simultaneously.

**Or manually (macOS):**

```bash
# aqualityguy
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-automate-9222

# agenticmonkey
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9223 --user-data-dir=/tmp/chrome-automate-9223
```

**Linux:** `google-chrome --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-automate-9222`  
**Windows:** same idea with your Chrome path and a temp `--user-data-dir`.

### 2. Log in (or open the page you need)

In **that** Chrome window, open your site and log in. Leave the tab you want to automate open. If using two accounts, log in to **aqualityguy** in the first window and **agenticmonkey** in the second.

### 3. Run a script

```bash
# Run the example script (aqualityguy, default)
npm run example

# Run any script on aqualityguy (default)
node src/run.js path/to/your-script.js

# Run any script on agenticmonkey
node src/run.js path/to/your-script.js --account agenticmonkey
```

Or set `SCRIPT_PATH` in `.env` and run:

```bash
npm run run
```

## Writing a script

Scripts are ES modules that **export a single function**. That function receives `{ browser, context, page }`:

- **browser** – Playwright browser (CDP connection)
- **context** – First browser context (existing tabs)
- **page** – First tab, or `null` if there are no tabs

Example:

```js
export default async function run({ browser, context, page }) {
  if (!page) page = await context.newPage();
  console.log('Current URL:', page.url());
  await page.click('button.submit');
  await page.fill('#file', '/path/to/file.pdf');
}
```

Save as e.g. `scripts/my-upload.js` and run:

```bash
node src/run.js scripts/my-upload.js
```

## Platform scripts

| Script            | aqualityguy (default)      | agenticmonkey          |
|-------------------|----------------------------|------------------------|
| YouTube Shorts    | `npm run youtube-shorts`   | `node src/run.js scripts/youtube-shorts.js --account agenticmonkey` |
| TikTok            | `npm run tiktok`           | `npm run tiktok:agenticmonkey`     |
| Instagram         | `npm run instagram`        | `npm run instagram:agenticmonkey`  |
| Instagram API     | `npm run instagram-api`    | _(no browser needed)_  |
| Cron next TikTok  | `npm run cron-next-tiktok` | `npm run cron-next-tiktok:agenticmonkey` |

Edit `scripts/youtube-shorts.js`, `scripts/tiktok.js`, or `scripts/instagram.js` to add your automation. Use `scripts/instagram-api-upload.js` for API-based Reels uploads.

## How to execute TikTok uploads

### Prerequisites

1. **Start Chrome with remote debugging:**
   ```bash
   npm run chrome
   ```

2. **Log in to TikTok manually:**
   - In the Chrome window that opened, navigate to `https://www.tiktok.com`
   - Log in with your TikTok account
   - Keep the browser window open (you can minimize it)

### Prepare your videos

Place your video files in the `clip_folder/` directory:

```
clip_folder/
├── clip1.mp4
├── clip1_caption.txt    # Optional: description for clip1
├── clip2.mp4
├── clip2_caption.txt    # Optional: description for clip2
└── ...
```

**File naming:**
- Videos: `clip1.mp4`, `clip2.mp4`, `clip3.mp4`, etc. (supports `.mp4`, `.mov`, `.webm`, `.avi`, `.mkv`)
- Captions (optional): `clip1_caption.txt`, `clip2_caption.txt`, etc.

### Execute TikTok uploads

**Option 1: Upload all videos with scheduling**

Uploads all videos from `clip_folder` and schedules them every 2 hours:

```bash
npm run tiktok
```

The script will:
- Open TikTok Studio upload page
- Upload each video sequentially
- Fill in captions from `clip*_caption.txt` files if available
- Schedule each video 2 hours apart
- Publish the videos

**Option 2: Upload one video at a time (manual)**

Uploads the next clip (smallest number) and moves it to `done/` folder:

```bash
npm run cron-next-tiktok
```

This is useful for:
- Testing individual uploads
- Manual control over which video uploads next
- Running via cron (see next section)

### Notes

- Chrome must remain running with remote debugging enabled
- You must be logged into TikTok in the Chrome window
- The script navigates to `https://www.tiktok.com/tiktokstudio/upload`
- Videos are uploaded in order (clip1, clip2, clip3, ...)
- After uploading via `cron-next-tiktok`, videos are moved to `clip_folder/done/`

## Cron — upload one video every 3 hours (TikTok)

The script picks the **next** clip from `clip_folder` (smallest number: clip1, then clip2, …), uploads it to TikTok, then moves it to `clip_folder/done/`.

**1. Test that cron runs (no videos):**

```bash
npm run cron-test
```

Check that `cron.log` was created/updated. Then add to crontab to run every 3 hours:

```bash
crontab -e
```

Add (replace with your project path):

```
0 */3 * * * cd /path/to/automateUploads && ./scripts/cron-run.sh test >> cron.log 2>&1
```

After a few hours, check `cron.log` to confirm entries every 3 hours.

**2. Run TikTok “next clip” via cron:**

Chrome must be running with remote debugging (e.g. start at login or keep `npm run chrome` open). Then:

```
0 */3 * * * cd /path/to/automateUploads && ./scripts/cron-run.sh tiktok >> cron.log 2>&1
```

For **agenticmonkey**, add the account as a second argument:

```
0 */3 * * * cd /path/to/automateUploads && ./scripts/cron-run.sh tiktok agenticmonkey >> cron.log 2>&1
```

Or run manually:

```bash
npm run cron-next-tiktok                  # aqualityguy (default)
npm run cron-next-tiktok:agenticmonkey    # agenticmonkey
```

Put clips in `clip_folder/` as `clip1.mp4`, `clip2.mp4`, … with optional `clip1_caption.txt`. Each run uploads the next (smallest number) and moves it to `clip_folder/done/`.

## Project structure

```
automateUploads/
├── src/
│   ├── connect.js   # CDP connection helpers (multi-account)
│   └── run.js       # CLI: run a script in the attached browser (--account)
├── scripts/
│   ├── example.js
│   ├── your-script.js
│   ├── start-chrome.sh    # Launch Chrome with remote debugging
│   ├── youtube-shorts.js
│   ├── tiktok.js
│   ├── instagram.js
│   ├── cron-test.js       # Cron test (text only, no videos)
│   ├── run-next-tiktok.js # Next clip → TikTok → move to done/
│   └── cron-run.sh        # Cron wrapper: test | tiktok [account]
├── .env.example
├── package.json
└── README.md
```

## Configuration

| Variable    | Description                          | Default              |
|------------|--------------------------------------|----------------------|
| `CDP_URL_AQUALITYGUY`  | CDP endpoint for aqualityguy | `http://localhost:9222` |
| `CDP_URL_AGENTICMONKEY` | CDP endpoint for agenticmonkey | `http://localhost:9223` |
| `SCRIPT_PATH` | Script to run when using `npm run run` | (none)             |

## Instagram API — upload Reels from clip_folder (no browser)

- **What you need:** [docs/INSTAGRAM_API_REQUIREMENTS.md](docs/INSTAGRAM_API_REQUIREMENTS.md) — Instagram professional account, Page linked, app with `instagram_content_publish`, Page access token.
- **“Insufficient developer role”:** [docs/INSTAGRAM_API_SETUP.md](docs/INSTAGRAM_API_SETUP.md) — fix when adding your account in the Meta app.

### Setup

1. Add your **Page access token** to `.env` (do not commit or share it): `INSTAGRAM_ACCESS_TOKEN=your_token`
2. Optional: `INSTAGRAM_IG_USER_ID` if you know your Instagram Business Account ID (script can resolve it from the token).

### Run

```bash
npm run instagram-api
```

or `node scripts/instagram-api-upload.js`. Uses the same `clip_folder/` as TikTok. Creates a Reels container per clip, uploads via resumable upload, waits for processing, and publishes. Captions from `clip*_caption.txt` (or `clip*_caption`).

## Troubleshooting

- **"Target closed" or connection refused**  
  Start Chrome with `--remote-debugging-port=9222` and ensure no other instance is using that port.

- **No existing page**  
  Your script receives `page: null` if the browser had no open tabs. Create one with `context.newPage()` or ensure at least one tab is open before running.

- **Wrong tab**  
  Use `context.pages()` to get all tabs and pick the one you need (e.g. by URL).

## License

MIT
