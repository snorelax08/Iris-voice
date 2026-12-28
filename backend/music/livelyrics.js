'use strict';
/**
 * Live lyrics: the words of the song that is playing, with the moment each line is sung.
 *
 *   findLyrics({ title, artists, seconds }) -> { timed, lines: [{ t, text }] } | null
 *   (t in ms; without it when `timed` is false)
 *
 * Source: LRCLIB (free, no key). Spotify's Developer Policy (section III.5) doesn't allow apps that
 * combine its music with lyrics from another service. Atharwa knows and wants them on, also on the
 * live site (2026-12-28). IRIS_LIVE_LYRICS=off takes them away without a new version.
 */
const { lrclibSearch } = require('./lyrics');
const { normalize, phoneticTokens, titleSimilarity } = require('./text');

// The times only fit the same recording: a radio edit or live version has another length.
const SAME_LENGTH_S = 3;

const enabled = () => String(process.env.IRIS_LIVE_LYRICS || '').toLowerCase() !== 'off';

/** "[00:12.50] words" -> [{ t: 12500, text: 'words' }]. An empty text is a pause in the singing. */
function parseLrc(lrc) {
  const lines = [];
  const offset = Number((/^\[offset:\s*([+-]?\d+)\]/im.exec(lrc) || [])[1]) || 0; // + means: show it earlier
  for (const row of String(lrc || '').split(/\r?\n/)) {
    const stamps = /^\s*((?:\[\d+:\d+(?:[.:]\d+)?\]\s*)+)(.*)$/.exec(row);
    if (!stamps) continue;
    let text = stamps[2].replace(/<\d+:\d+(?:[.:]\d+)?>/g, '').replace(/\s+/g, ' ').trim();
    if (!/[\p{L}\p{N}]/u.test(text)) text = ''; // "...", "♪"
    for (const [, m, s, f] of stamps[1].matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g)) { // a chorus can carry several times
      lines.push({ t: Math.max(0, m * 60000 + s * 1000 + Math.round(Number(`0.${f || 0}`) * 1000) - offset), text });
    }
  }
  return lines.sort((a, b) => a.t - b.t);
}

// "Kesariya (From "Brahmastra")", "Bohemian Rhapsody - Remastered 2011" -> the bare name.
const bare = (title) => String(title).replace(/\s+-\s.*$/, '').replace(/(.)\s*[([].*$/, '$1').trim() || String(title);

function sameTitle(a, b) {
  const x = phoneticTokens(bare(a));
  const y = phoneticTokens(bare(b));
  if (!x.length || !y.length) return true; // a script normalize() drops: the artist and length decide
  return titleSimilarity(x, y) >= 0.75;
}

// Whole words, so "Sia" is not "Asia"; long names also without spaces ("A.R. Rahman", "AR Rahman").
// normalize() leaves nothing of a Japanese or Punjabi name: those are compared as written.
const nameOf = (s) => normalize(s) || String(s || '').normalize('NFKC').toLowerCase().trim();
function sameArtist(row, artists) {
  const theirs = nameOf(row.artistName);
  return !!theirs && artists.map(nameOf).some((ours) => {
    if (!ours) return false;
    if (` ${theirs} `.includes(` ${ours} `) || ` ${ours} `.includes(` ${theirs} `)) return true;
    const [short, long] = [ours, theirs].map((n) => n.replace(/ /g, '')).sort((a, b) => a.length - b.length);
    return short === long || (short.length >= 5 && long.includes(short));
  });
}

// Hindi and Punjabi songs often have both spellings; people who use Iris write them in Latin letters.
function isLatin(text) {
  const letters = String(text).match(/\p{L}/gu) || [];
  return letters.filter((c) => /\p{Script=Latin}/u.test(c)).length > letters.length * 0.8;
}

function pickTimed(rows, seconds) {
  const off = (r) => Math.abs(r.duration - seconds);
  const best = rows.filter((r) => r.syncedLyrics && off(r) <= SAME_LENGTH_S)
    .sort((a, b) => isLatin(b.syncedLyrics) - isLatin(a.syncedLyrics) || off(a) - off(b))
    .map((r) => parseLrc(r.syncedLyrics))
    .find((lines) => lines.some((l) => l.text));
  return best ? { timed: true, lines: best } : null;
}

function pickPlain(rows) {
  const row = rows.filter((r) => r.plainLyrics).sort((a, b) => isLatin(b.plainLyrics) - isLatin(a.plainLyrics))[0];
  if (!row) return null;
  return { timed: false, lines: row.plainLyrics.split(/\r?\n/).map((s) => ({ text: s.trim() })).filter((l) => l.text) };
}

const cache = new Map(); // a song that repeats, or that a friend plays too, costs LRCLIB nothing
let waitUntil = 0; // LRCLIB said "too many requests": it bans clients that go on asking

async function findLyrics({ title, artists, seconds }, deps = {}) {
  const search = deps.search || lrclibSearch;
  const key = JSON.stringify([title, artists, Math.round(seconds)]);
  if (cache.has(key)) return cache.get(key);
  if (Date.now() < waitUntil) throw new Error('LRCLIB asked to wait');

  // The first artist is enough most of the time. LRCLIB returns 20 rows at most, so when none
  // of them has the right length, the next search asks differently.
  const asks = [{ track_name: title, artist_name: artists[0] }];
  if (bare(title) !== title) asks.push({ track_name: bare(title), artist_name: artists[0] });
  asks.push({ track_name: bare(title) });
  let found = null;
  const all = [];
  try {
    for (const params of asks) {
      const rows = (await search(params)).filter((r) => r && sameTitle(r.trackName, title) && sameArtist(r, artists));
      all.push(...rows);
      found = pickTimed(rows, seconds);
      if (found) break;
    }
  } catch (err) {
    if (err.response && err.response.status === 429) waitUntil = Date.now() + (Number(err.response.headers['retry-after']) || 60) * 1000;
    const words = pickPlain(all); // an earlier search did find something; not cached, the next play asks again
    if (words) return words;
    throw err;
  }
  found = found || pickPlain(all);
  if (cache.size >= 300) cache.delete(cache.keys().next().value);
  cache.set(key, found);
  return found;
}

module.exports = { enabled, findLyrics, parseLrc };
