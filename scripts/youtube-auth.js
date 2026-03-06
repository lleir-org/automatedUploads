#!/usr/bin/env node
/**
 * YouTube OAuth2 — one-time setup to get YOUTUBE_REFRESH_TOKEN.
 *
 * 1. Go to Google Cloud Console → APIs & Services → Credentials
 * 2. Create OAuth 2.0 Client ID (type: Desktop App)
 * 3. Add YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET to .env
 * 4. Run: node scripts/youtube-auth.js
 * 5. Open the URL, grant access, paste the code back
 * 6. Copy the printed YOUTUBE_REFRESH_TOKEN to your .env
 *
 * You only need to do this once.
 */

import 'dotenv/config';
import { google } from 'googleapis';
import readline from 'readline';

const CLIENT_ID = (process.env.YOUTUBE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID)?.trim();
const CLIENT_SECRET = (process.env.YOUTUBE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET)?.trim();
const REDIRECT_URI = 'urn:ietf:wg:oauth:2.0:oob';
const SCOPES = ['https://www.googleapis.com/auth/youtube.upload'];

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Missing YOUTUBE_CLIENT_ID / GOOGLE_CLIENT_ID or YOUTUBE_CLIENT_SECRET / GOOGLE_CLIENT_SECRET in .env');
  process.exit(1);
}

const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

const authUrl = oauth2Client.generateAuthUrl({
  access_type: 'offline',
  scope: SCOPES,
  prompt: 'consent',
});

console.log('\n=== YouTube OAuth2 Setup ===');
console.log('\n1. Open this URL in your browser:\n');
console.log(authUrl);
console.log('\n2. Grant access to your YouTube account.');
console.log('3. Paste the authorization code below.\n');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('Authorization code: ', async (code) => {
  rl.close();
  try {
    const { tokens } = await oauth2Client.getToken(code.trim());
    if (!tokens.refresh_token) {
      console.error('\nNo refresh_token returned. This can happen if the account was already authorized.');
      console.error('Go to https://myaccount.google.com/permissions, revoke access for your app, and run this script again.');
      process.exit(1);
    }
    console.log('\n=== Success! Add this to your .env file ===\n');
    console.log(`YOUTUBE_REFRESH_TOKEN=${tokens.refresh_token}`);
    console.log('\nDone. You can now run: npm run youtube-api');
  } catch (err) {
    console.error('Failed to exchange code:', err.message);
    process.exit(1);
  }
});
