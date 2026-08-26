/**
 * Authenticate against addons.mozilla.org and fail if the credentials are bad.
 *
 * AMO's API keys are not JWTs themselves: they are a key/secret pair used to
 * sign a short-lived JWT per request. This mints one and calls a harmless
 * read-only endpoint, so a typo in a pasted secret surfaces here instead of at
 * the publish step — which runs after the repository has already been advanced.
 *
 *   AMO_JWT_ISSUER=user:... AMO_JWT_SECRET=... node scripts/firefox/check-amo-credentials.mjs
 *
 * Depends on nothing outside Node, so it runs from any checkout.
 */

import crypto from 'crypto';

const issuer = process.env.AMO_JWT_ISSUER;
const secret = process.env.AMO_JWT_SECRET;

if (!issuer || !secret) {
  console.error('❌ AMO_JWT_ISSUER and AMO_JWT_SECRET must both be set.');
  process.exit(1);
}

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = Math.floor(Date.now() / 1000);

const body = [
  b64({ alg: 'HS256', typ: 'JWT' }),
  // jti only has to be unique per request; AMO rejects replays.
  b64({ iss: issuer, jti: crypto.randomUUID(), iat: now, exp: now + 60 }),
].join('.');
const jwt = `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;

const response = await fetch('https://addons.mozilla.org/api/v5/accounts/profile/', {
  headers: { Authorization: `JWT ${jwt}` },
});

if (!response.ok) {
  const detail = await response.text();
  console.error(`❌ AMO rejected the credentials (HTTP ${response.status}): ${detail}`);
  console.error('   Regenerate them at https://addons.mozilla.org/developers/addon/api/key/');
  console.error('   Note the secret is shown only once, and the key is inactive until you');
  console.error('   click the confirmation link emailed when it is generated.');
  process.exit(1);
}

const { username } = await response.json();
console.log(`✅ AMO credentials valid (authenticated as ${username})`);
