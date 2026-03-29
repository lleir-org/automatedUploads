#!/usr/bin/env node
/**
 * Agent 5: TikTok Session Recovery
 * Comprueba si el browser está accesible y si la sesión de TikTok está activa
 * para cada cuenta configurada.
 *
 * Run:  node scripts/check-tiktok-session.js [--account aqualityguy|agenticmonkey]
 * Exit: 0 = sesión OK  |  1 = browser caído o sesión expirada
 */

import 'dotenv/config';
import { connectToBrowser, getCdpUrl } from '../src/connect.js';

const TIKTOK_LOGIN_URL = 'https://www.tiktok.com/login';
const TIKTOK_STUDIO_URL = 'https://www.tiktok.com/creator-center/upload';

const ALL_ACCOUNTS = ['aqualityguy', 'agenticmonkey'];

function parseAccount() {
  const idx = process.argv.indexOf('--account');
  if (idx !== -1 && process.argv[idx + 1]) return [process.argv[idx + 1]];
  return ALL_ACCOUNTS;
}

async function isBrowserReachable(account) {
  const cdpUrl = getCdpUrl(account);
  try {
    const res = await fetch(`${cdpUrl.replace(/\/$/, '')}/json/version`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function checkSession(account) {
  console.log(`\n── ${account} ──`);

  const reachable = await isBrowserReachable(account);
  if (!reachable) {
    const cdpUrl = getCdpUrl(account);
    console.error(`❌ Browser no accesible en ${cdpUrl}`);
    console.error(`   Lanza Chrome con: npm run chrome:${account}`);
    return 'no_browser';
  }

  console.log(`✅ Browser accesible`);

  let browser;
  try {
    const conn = await connectToBrowser({ account });
    browser = conn.browser;
    const context = conn.context;

    if (!context) {
      console.error(`❌ No hay contexto de browser — abre una pestaña en Chrome`);
      return 'no_context';
    }

    // Abrir nueva pestaña silenciosa para comprobar sesión
    const page = await context.newPage();
    try {
      await page.goto(TIKTOK_STUDIO_URL, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(2000);

      const url = page.url();

      if (url.includes('/login') || url.includes('/signup')) {
        console.error(`❌ Sesión de TikTok EXPIRADA — necesitas iniciar sesión`);
        console.error(`   Abre ${TIKTOK_STUDIO_URL} en Chrome y haz login`);
        await page.close();
        return 'session_expired';
      }

      // Comprueba que el creator center cargó correctamente
      const hasUpload = await page.$('[data-e2e="upload-btn"], input[type="file"], .upload-btn-input').catch(() => null);
      if (hasUpload) {
        console.log(`✅ Sesión de TikTok activa y Creator Center accesible`);
      } else {
        console.log(`✅ Sesión de TikTok activa (Creator Center cargado, upload no detectado en DOM)`);
      }

      await page.close();
      return 'ok';
    } catch (err) {
      await page.close().catch(() => {});
      if (err.message?.includes('timeout')) {
        console.warn(`⚠️  Timeout cargando TikTok Studio — verifica conexión a internet`);
        return 'timeout';
      }
      throw err;
    }
  } catch (err) {
    console.error(`❌ Error conectando al browser: ${err.message}`);
    return 'error';
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

const accounts = parseAccount();
const results = await Promise.all(accounts.map(a => checkSession(a).then(r => ({ account: a, result: r }))));

console.log('\n── Resumen ──');
let hasIssue = false;
for (const { account, result } of results) {
  if (result === 'ok') {
    console.log(`✅ ${account}: OK`);
  } else {
    console.error(`❌ ${account}: ${result}`);
    hasIssue = true;
  }
}

process.exit(hasIssue ? 1 : 0);
