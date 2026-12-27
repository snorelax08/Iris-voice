// Run with: npm test — several people signed in at once, on the real server, against a MOCK
// Spotify (no network). Sessions are in memory; set IRIS_TEST_DATABASE_URL to an EMPTY throwaway
// Postgres database to run the same checks on the store the hosted Iris uses.
'use strict';
const axios = require('axios');

const PORT = 18000 + Math.floor(Math.random() * 20000);
const BASE = `http://127.0.0.1:${PORT}`;
Object.assign(process.env, {
  PORT: String(PORT),
  NODE_ENV: 'test',
  SESSION_SECRET: 'throwaway',
  TOKEN_ENCRYPTION_KEY: 'ab'.repeat(32),
  SPOTIFY_CLIENT_ID: 'client',
  SPOTIFY_CLIENT_SECRET: 'secret',
  SPOTIFY_REDIRECT_URI: `${BASE}/auth/callback`,
  DATABASE_URL: process.env.IRIS_TEST_DATABASE_URL || '', // never the .env database
  IRIS_LLM_PROVIDER: 'none',
  IRIS_LYRICS: 'off'
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const httpError = (status, data, headers) =>
  Object.assign(new Error(`status ${status}`), { response: { status, data: data || {}, headers: headers || {} } });

// ---------------------------------------------------------------- mock Spotify
// A token is "<person>.<kind><n>". Like Spotify, a renewal may hand out a new refresh token,
// and then the old one stops working.
const invited = new Set(['asha', 'ben', 'cara', 'dev', 'esha', 'farid']);
const refreshOf = {};
const refreshCalls = {};
const searches = [];
let expiresIn = 3600;
let count = 0;
let tokenFailure = null;
let searchFailure = null;

axios.post = async (url, body) => {
  if (!url.startsWith('https://accounts.spotify.com/api/token')) throw new Error(`unexpected POST ${url}`);
  const p = new URLSearchParams(body);
  await wait(15);
  if (tokenFailure) throw tokenFailure;
  let who;
  if (p.get('grant_type') === 'authorization_code') who = p.get('code');
  else {
    who = p.get('refresh_token').split('.')[0];
    refreshCalls[who] = (refreshCalls[who] || 0) + 1;
    if (refreshOf[who] !== p.get('refresh_token')) throw httpError(400, { error: 'invalid_grant' });
  }
  count++;
  refreshOf[who] = `${who}.refresh${count}`;
  return { data: { access_token: `${who}.access${count}`, refresh_token: refreshOf[who], expires_in: expiresIn } };
};
const song = { type: 'track', id: 'work', uri: 'spotify:track:work', name: 'Work', artists: [{ name: 'Rihanna' }], album: { name: 'Anti', images: [] } };
axios.get = async (url, opts) => {
  const who = opts.headers.Authorization.replace('Bearer ', '').split('.')[0];
  if (url.endsWith('/v1/me')) {
    if (!invited.has(who)) throw httpError(403, 'the user may not be registered');
    return { data: { id: `spotify-${who}`, display_name: who } };
  }
  if (url.endsWith('/me/playlists')) {
    // "Decd" is on the second page, as an older playlist is on a real account.
    const second = opts.params.offset === 50;
    const id = second ? `${who}-decd` : who;
    return { data: { next: second ? null : 'more', items: [{ id, uri: `spotify:playlist:${id}`, name: second ? 'Decd' : 'Workout', owner: { id: `spotify-${who}`, display_name: who }, images: [] }] } };
  }
  if (url.endsWith('/v1/search')) {
    searches.push(who);
    if (searchFailure) throw searchFailure;
    // The search field of "Up next": two kinds in one request
    if (opts.params.type === 'track,playlist') return { data: { tracks: { items: [song] }, playlists: { items: [null, { type: 'playlist', id: 'mix', uri: 'spotify:playlist:mix', name: 'Work Mix', owner: { display_name: 'X' }, images: [] }] } } };
    return { data: { tracks: { items: [] }, artists: { items: [] }, albums: { items: [] }, playlists: { items: [] } } };
  }
  if (url.endsWith('/playlists/mix/items')) return { data: { items: [{ item: song }] } };
  if (url.endsWith('/playlists/closed/items')) throw httpError(403, {});
  throw new Error(`unexpected GET ${url}`);
};

// ---------------------------------------------------------------- a browser with its own cookies
function browser() {
  let cookie = '';
  const go = async (path, body) => {
    const res = await fetch(BASE + path, {
      method: body === undefined ? 'GET' : 'POST',
      redirect: 'manual',
      headers: { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { /* a redirect or a page */ }
    return { status: res.status, json, location: res.headers.get('location') || '' };
  };
  const signIn = async (who) => {
    const start = await go('/auth/login');
    const url = new URL(start.location);
    const back = await go(`/auth/callback?code=${who}&state=${url.searchParams.get('state')}`);
    return { authorize: url, back: back.location };
  };
  return { go, signIn, cookie: () => cookie };
}

let fails = 0;
const check = (ok, label) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  multi-user ${label}`); };

(async () => {
  const log = console.log;
  console.error = () => {}; // failures below are expected
  console.warn = () => {};
  console.log = (m, ...r) => { if (!/^\[Iris/.test(String(m))) log(m, ...r); };
  require('../backend/server');
  for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/auth/status`); break; } catch (e) { await wait(50); } }

  // Six people (the owner and five friends, Spotify's maximum) sign in at the same time.
  const names = [...invited];
  const people = names.map(() => browser());
  const signedIn = await Promise.all(people.map((b, i) => b.signIn(names[i])));
  check(signedIn.every((s) => s.back === '/?logged_in=true'), 'six people sign in at the same moment');
  const tokens = await Promise.all(people.map((b) => b.go('/auth/token')));
  check(tokens.every((t, i) => t.json.access_token.startsWith(`${names[i]}.`)), 'each gets their own Spotify token');
  const lists = await Promise.all(people.map((b) => b.go('/api/collection', { kind: 'playlist', query: 'workout', title: 'workout', owner: 'me' })));
  check(lists.every((l, i) => l.json.context && l.json.context.uri === `spotify:playlist:${names[i]}`), '"my workout playlist" is each person\'s own');
  // The names as both recognizers wrote them (real log, 2026-12-27), through the real route.
  const older = await people[0].go('/api/collection', { kind: 'playlist', title: 'di e si di', titles: ['decd'], owner: 'me' });
  check(older.json.context && older.json.context.uri === `spotify:playlist:${names[0]}-decd`, 'a playlist past the first 50, by another hearing\'s name');
  await Promise.all(people.map((b, i) => b.go('/auth/device', { device_id: `device-${names[i]}` })));
  // "Up next", through the real routes
  searches.length = 0;
  const found = await people[0].go('/api/search', { text: 'wor' });
  check(found.status === 200 && found.json.results.map((r) => r.uri).join() === `spotify:playlist:${names[0]},spotify:track:work,spotify:playlist:mix` && searches.length === 1, `typing finds own playlists, songs and playlists, with one request (${JSON.stringify(found.json.results && found.json.results.map((r) => r.uri))})`);
  const inside = await people[0].go('/api/playlist-songs', { id: 'mix' });
  check(inside.status === 200 && inside.json.tracks[0].uri === 'spotify:track:work' && inside.json.tracks[0].artists[0] === 'Rihanna', `a playlist's songs for the queue (${inside.status})`);
  check((await people[0].go('/api/playlist-songs', { id: 'closed' })).status === 404, 'a playlist that Spotify keeps closed');
  check((await browser().go('/api/search', { text: 'wor' })).status === 401, 'no search without a sign-in');
  const debug = await Promise.all(people.map((b) => b.go('/auth/debug')));
  check(debug.every((d, i) => d.json.last_known_device_id === `device-${names[i]}`), 'each keeps their own player');
  check(signedIn[0].authorize.searchParams.get('show_dialog') === 'true', 'Spotify shows whose account it is, so a shared computer can switch');

  // Usage statistics: one code per person, the same on their other devices, not their Spotify id.
  const codes = (await Promise.all(people.map((b) => b.go('/auth/status')))).map((s) => s.json.user);
  const phone = browser();
  await phone.signIn('asha');
  const phoneCode = (await phone.go('/auth/status')).json.user;
  check(codes.every((c) => /^[0-9a-f]{16}$/.test(c)) && new Set(codes).size === 6, 'each person has their own statistics code');
  check(phoneCode === codes[0], 'the code is the same on a second device');
  check((await browser().go('/auth/status')).json.user === undefined, 'signed out has no code');

  // Leaving
  await people[1].go('/auth/logout', {});
  check((await people[1].go('/auth/token')).status === 401, 'after log out there is no token');
  check((await people[0].go('/auth/token')).status === 200, 'one person logging out leaves the others signed in');

  // Not on the list in the Spotify Dashboard
  const stranger = browser();
  check((await stranger.signIn('stranger')).back === '/?error=not_invited', 'someone who was not added is told so');
  check((await stranger.go('/auth/status')).json.logged_in === false && (await stranger.go('/api/resolve', { query: 'believer' })).status === 401, 'and gets nothing else');

  // Renewal: many requests at once, just as the hour runs out
  expiresIn = 1; // every token counts as expired at once
  const busy = browser();
  await busy.signIn('dev');
  expiresIn = 3600;
  const burst = await Promise.all(Array.from({ length: 12 }, (_, i) => wait(i * 4).then(() => busy.go('/auth/token'))));
  check(burst.every((t) => t.status === 200) && refreshCalls.dev === 1, `requests during a renewal share it (${refreshCalls.dev} renewal(s), ${burst.filter((t) => t.status !== 200).length} failed)`);
  check((await busy.go('/auth/token')).status === 200, 'and the sign-in survives');

  expiresIn = 1;
  const kept = browser();
  await kept.signIn('esha');
  expiresIn = 3600;
  tokenFailure = httpError(400, { error: 'invalid_client' });
  await kept.go('/auth/token');
  tokenFailure = null;
  check((await kept.go('/auth/token')).status === 200, 'a wrong server setting does not sign everybody out');

  // Everybody shares one Spotify allowance
  searchFailure = httpError(429, { error: { status: 429 }, reason: 'QUOTA_EXCEEDED' }, { 'retry-after': '3600' });
  searches.length = 0;
  const limited = await people[2].go('/api/collection', { kind: 'artist', query: 'coldplay' });
  check(limited.status === 429, `Spotify's shared limit is passed on (${limited.status})`);
  check(new Set(searches).size === 1 && searches.length === new Set(searches).size, `and is not asked again at once (${searches.length} calls)`);
  searches.length = 0;
  const waiting = await people[3].go('/api/resolve', { query: 'play kesariya by arijit singh' });
  check(waiting.status === 429 && searches.length === 0, `nor by anybody else until Spotify's wait is over (${searches.length} calls)`);
  searchFailure = null;

  log(fails ? `\n${fails} MULTI-USER TEST(S) FAILED` : '\nALL MULTI-USER TESTS PASSED');
  process.exit(fails ? 1 : 0);
})();
