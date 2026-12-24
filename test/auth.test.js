// Run with: npm test — backend/auth.js token refresh against a MOCK Spotify (no network).
'use strict';
const crypto = require('crypto');
const axios = require('axios');

const KEY = 'ab'.repeat(32); // throwaway test key
process.env.TOKEN_ENCRYPTION_KEY = KEY;
const { getValidAccessToken } = require('../backend/auth');

// Same format as encryptTokenBundle: iv.tag.data, base64.
function expiredSession() {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', Buffer.from(KEY, 'hex'), iv);
  const data = Buffer.concat([c.update(JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: 0 }), 'utf8'), c.final()]);
  const session = { spotifyTokens: [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.'), save: (cb) => cb(), reload: (cb) => cb() };
  return session;
}

(async () => {
  let fails = 0;
  const check = (ok, label) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  auth ${label}`); };
  console.error = () => {}; // the refresh failures below are expected
  const run = async (post) => {
    axios.post = post;
    const session = expiredSession();
    const token = await getValidAccessToken({ session, sessionID: crypto.randomUUID() }).catch((e) => e.message);
    return { session, token };
  };

  let r = await run(async () => { throw Object.assign(new Error('bad'), { response: { status: 400, data: { error: 'invalid_grant' } } }); });
  check(r.token === 'refresh_failed' && !r.session.spotifyTokens, 'a rejected sign-in is forgotten, so Connect Spotify shows again');
  r = await run(async () => { throw Object.assign(new Error('busy'), { response: { status: 503 } }); });
  check(!!r.session.spotifyTokens, 'a Spotify outage keeps the sign-in');
  r = await run(async () => { throw new Error('ECONNRESET'); });
  check(!!r.session.spotifyTokens, 'a network error keeps the sign-in');
  r = await run(async () => ({ data: { access_token: 'new', expires_in: 3600 } }));
  check(r.token === 'new' && !!r.session.spotifyTokens, 'a normal refresh works');

  // The database drops out just as the hour ends: not a reason to say "signed out".
  const hiccup = expiredSession();
  hiccup.reload = (cb) => cb(new Error('Connection terminated unexpectedly'));
  const err = await getValidAccessToken({ session: hiccup, sessionID: 'db' }).catch((e) => e);
  check(err.status === 503 && !!hiccup.spotifyTokens, `a database hiccup is not "signed out" (${err.status} ${err.message})`);

  // Two requests read the same session; the second asks for a token after the first renewed it.
  const saved = expiredSession();
  let renewals = 0;
  axios.post = async () => { renewals++; return { data: { access_token: 'new', refresh_token: 'r2', expires_in: 3600 } }; };
  const request = () => {
    const req = { sessionID: 'same', session: { spotifyTokens: saved.spotifyTokens } };
    req.session.save = (cb) => { saved.spotifyTokens = req.session.spotifyTokens; cb(); };
    req.session.reload = (cb) => { req.session.spotifyTokens = saved.spotifyTokens; cb(); };
    return req;
  };
  const [first, late] = [request(), request()];
  await getValidAccessToken(first);
  check(await getValidAccessToken(late) === 'new' && renewals === 1, `a request that started before a renewal uses it (${renewals} renewal(s))`);

  console.log(fails ? `\n${fails} AUTH TEST(S) FAILED` : '\nALL AUTH TESTS PASSED');
  process.exit(fails ? 1 : 0);
})();
