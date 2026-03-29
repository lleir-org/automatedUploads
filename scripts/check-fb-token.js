#!/usr/bin/env node
/**
 * Checks how many days are left on the Facebook long-lived access token.
 *
 * Run: node scripts/check-fb-token.js
 */

import 'dotenv/config';

const token = process.env.FACEBOOK_ACCESS_TOKEN;
const appId = process.env.FACEBOOK_APP_ID;
const appSecret = process.env.FACEBOOK_APP_SECRET;

if (!token || !appId || !appSecret) {
  console.error('Missing FACEBOOK_ACCESS_TOKEN, FACEBOOK_APP_ID or FACEBOOK_APP_SECRET in .env');
  process.exit(1);
}

const url = `https://graph.facebook.com/debug_token?input_token=${token}&access_token=${appId}|${appSecret}`;

const res = await fetch(url);
const json = await res.json();

if (json.error) {
  console.error('Error:', json.error.message);
  process.exit(1);
}

const data = json.data;
const expiresAt = data.expires_at; // unix timestamp, 0 = never expires

if (!expiresAt || expiresAt === 0) {
  console.log('Token: no expira (token de app o permanente)');
  process.exit(0);
}

const now = Math.floor(Date.now() / 1000);
const secondsLeft = expiresAt - now;
const daysLeft = Math.floor(secondsLeft / 86400);
const expiresDate = new Date(expiresAt * 1000).toLocaleDateString('es-ES');

if (daysLeft <= 0) {
  console.log(`Token EXPIRADO el ${expiresDate}`);
} else if (daysLeft <= 7) {
  console.log(`⚠️  Token expira en ${daysLeft} días (${expiresDate}) — renuévalo pronto`);
} else {
  console.log(`Token válido: quedan ${daysLeft} días (expira el ${expiresDate})`);
}
