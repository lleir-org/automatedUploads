#!/usr/bin/env node
/**
 * Agent 3: Token Monitor
 * Comprueba la expiración de todos los tokens de Instagram/Facebook configurados.
 *
 * Run:  node scripts/check-tokens.js
 * Exit: 0 = todos OK  |  1 = alguno expirado o próximo a expirar (< 7 días)
 */

import 'dotenv/config';

const WARN_DAYS = 7;

const TOKENS = [
  {
    label: 'Instagram / Facebook (FACEBOOK_ACCESS_TOKEN)',
    token: process.env.FACEBOOK_ACCESS_TOKEN,
    appId: process.env.FACEBOOK_APP_ID,
    appSecret: process.env.FACEBOOK_APP_SECRET,
  },
];

// Soporte por cuenta si se definen tokens individuales
for (const account of ['AQUALITYGUY', 'AGENTICCMONKEY']) {
  const token =
    process.env[`INSTAGRAM_ACCESS_TOKEN_LONG_${account}`] ||
    process.env[`INSTAGRAM_ACCESS_TOKEN_${account}`];
  if (token) {
    TOKENS.push({
      label: `Instagram ${account.toLowerCase()} (INSTAGRAM_ACCESS_TOKEN_*_${account})`,
      token,
      appId: process.env.FACEBOOK_APP_ID,
      appSecret: process.env.FACEBOOK_APP_SECRET,
    });
  }
}

async function checkToken({ label, token, appId, appSecret }) {
  if (!token) {
    console.log(`⚪ ${label}: no configurado — saltando`);
    return 'skip';
  }
  if (!appId || !appSecret) {
    console.warn(`⚠️  ${label}: FACEBOOK_APP_ID o FACEBOOK_APP_SECRET no definidos — no se puede verificar`);
    return 'warn';
  }

  const url = `https://graph.facebook.com/debug_token?input_token=${token}&access_token=${appId}|${appSecret}`;
  let json;
  try {
    const res = await fetch(url);
    json = await res.json();
  } catch (err) {
    console.error(`❌ ${label}: error de red — ${err.message}`);
    return 'error';
  }

  if (json.error) {
    console.error(`❌ ${label}: ${json.error.message}`);
    return 'error';
  }

  const { expires_at, is_valid } = json.data ?? {};

  if (!is_valid) {
    console.error(`❌ ${label}: token INVÁLIDO`);
    return 'expired';
  }

  if (!expires_at || expires_at === 0) {
    console.log(`✅ ${label}: no expira (token permanente)`);
    return 'ok';
  }

  const now = Math.floor(Date.now() / 1000);
  const daysLeft = Math.floor((expires_at - now) / 86400);
  const expiresDate = new Date(expires_at * 1000).toLocaleDateString('es-ES');

  if (daysLeft <= 0) {
    console.error(`❌ ${label}: EXPIRADO el ${expiresDate}`);
    return 'expired';
  }

  if (daysLeft <= WARN_DAYS) {
    console.warn(`⚠️  ${label}: expira en ${daysLeft} días (${expiresDate}) — renuévalo pronto`);
    console.warn(`   Renovar: curl -X GET "https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${appId}&client_secret=***&fb_exchange_token=<TOKEN>"`);
    return 'warn';
  }

  console.log(`✅ ${label}: ${daysLeft} días restantes (expira ${expiresDate})`);
  return 'ok';
}

const results = await Promise.all(TOKENS.map(checkToken));
const hasIssue = results.some(r => r === 'expired' || r === 'warn' || r === 'error');

console.log('');
if (hasIssue) {
  console.error('⚠️  Uno o más tokens requieren atención.');
  process.exit(1);
} else {
  console.log('✅ Todos los tokens están en orden.');
  process.exit(0);
}
