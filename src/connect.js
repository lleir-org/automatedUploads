/**
 * Connect to an already-opened browser via Chrome DevTools Protocol (CDP).
 * Use this when you have a browser open (e.g. already logged in) and want to run Playwright scripts in it.
 *
 * Multi-account: pass { account: 'agenticmonkey' } to connect to the second Chrome instance (port 9223).
 * Default (account 'aqualityguy' or omitted) connects to port 9222.
 */

import { chromium } from 'playwright';

const ACCOUNTS = {
  aqualityguy:   { cdpEnv: 'CDP_URL_AQUALITYGUY',   defaultUrl: 'http://localhost:9222' },
  agenticmonkey: { cdpEnv: 'CDP_URL_AGENTICMONKEY', defaultUrl: 'http://localhost:9223' },
};

const DEFAULT_ACCOUNT = 'aqualityguy';

/**
 * Resolve CDP URL for a given account.
 * @param {string} [account] - 'aqualityguy' (default) or 'agenticmonkey'
 * @returns {string}
 */
export function getCdpUrl(account) {
  const key = (account || DEFAULT_ACCOUNT).toLowerCase();
  const cfg = ACCOUNTS[key];
  if (!cfg) {
    const valid = Object.keys(ACCOUNTS).join(', ');
    throw new Error(`Unknown account "${account}". Use: ${valid}`);
  }
  return process.env[cfg.cdpEnv] || cfg.defaultUrl;
}

/**
 * Resolve the browser WebSocket URL from the CDP HTTP endpoint.
 * Connecting to this URL ensures we attach to the browser target and see existing tabs.
 * @param {string} cdpUrl - e.g. http://localhost:9222
 * @returns {Promise<string>} WebSocket URL
 */
async function getBrowserWsUrl(cdpUrl) {
  const base = cdpUrl.replace(/\/$/, '');
  const versionUrl = `${base}/json/version`;
  const res = await fetch(versionUrl);
  if (!res.ok) throw new Error(`CDP endpoint not reachable: ${versionUrl} (${res.status})`);
  const data = await res.json();
  const ws = data.webSocketDebuggerUrl;
  if (!ws) throw new Error('webSocketDebuggerUrl not found in /json/version');
  return ws;
}

/**
 * Connect to the browser at the given CDP endpoint.
 * Returns the first already-open tab (from any context), never creates a new one.
 * @param {{ cdpUrl?: string, account?: string }} [options]
 * @returns {Promise<{ browser: import('playwright').Browser, context: import('playwright').BrowserContext, defaultPage: import('playwright').Page | null }>}
 */
export async function connectToBrowser(options = {}) {
  const cdpUrl = options.cdpUrl || getCdpUrl(options.account);
  const wsUrl = cdpUrl.startsWith('ws') ? cdpUrl : await getBrowserWsUrl(cdpUrl);

  const browser = await chromium.connectOverCDP(wsUrl, {
    timeout: 10000,
  });

  const contexts = browser.contexts();
  let context = contexts[0] || null;
  let defaultPage = null;

  for (const ctx of contexts) {
    const pages = ctx.pages();
    if (pages.length > 0) {
      context = ctx;
      defaultPage = pages[0];
      break;
    }
  }

  if (!defaultPage && contexts.length > 0) {
    await new Promise((r) => setTimeout(r, 500));
    for (const ctx of contexts) {
      const pages = ctx.pages();
      if (pages.length > 0) {
        context = ctx;
        defaultPage = pages[0];
        break;
      }
    }
  }

  if (!defaultPage) {
    const httpBase = cdpUrl.startsWith('ws') ? null : cdpUrl.replace(/\/$/, '');
    if (httpBase) {
      try {
        const res = await fetch(`${httpBase}/json/list`);
        if (res.ok) {
          const targets = await res.json();
          const pageTargets = (targets || []).filter((t) => t.type === 'page');
          if (pageTargets.length === 0) {
            console.error('CDP says this browser has no page targets. Start Chrome with: npm run chrome  then open a tab in that window.');
          } else {
            console.error(`CDP shows ${pageTargets.length} tab(s) but Playwright did not attach them. Use the Chrome window you started with --remote-debugging-port=9222.`);
          }
        }
      } catch (_) {}
    }
  }

  return { browser, context: context || contexts[0], defaultPage };
}

/**
 * Run a callback with the connected browser. Ensures browser is closed on error or completion
 * only if we created it (we don't close the user's browser when connecting over CDP).
 * @param {(arg: { browser: import('playwright').Browser, context: import('playwright').BrowserContext, page: import('playwright').Page | null }) => Promise<void>} fn
 * @param {{ cdpUrl?: string, account?: string }} [options]
 */
export async function withBrowser(fn, options = {}) {
  const { browser, context, defaultPage } = await connectToBrowser(options);
  try {
    await fn({ browser, context, page: defaultPage });
  } finally {
    await browser.close();
  }
}
