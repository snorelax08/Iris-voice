'use strict';
/**
 * Phase 5: discovery by mood, genre, language, activity, era and energy, without the
 * Recommendations / Related Artists / Top Tracks APIs (all closed to apps like Iris).
 *
 * plan(request)  -> which searches to run (pure, tested offline for every dataset row)
 * run(plan, deps) -> a varied queue of track uris
 *
 * Sources, all available to a Personal-tier (development) app as of Dec 2026:
 *  1. user-made playlists found by search (their items are readable again, Dec 2026)
 *  2. tracks by seed artists from discovery-seeds.json, matched on the request's tags
 *  3. one plain keyword track search
 * deps.search(q, type) and deps.playlistItems(id) are injected so tests run offline.
 */
const SEED_FILE = require('./discovery-seeds.json');
const { normalize } = require('./text');

const QUEUE_MAX = 20;
const PER_ARTIST = 2; // variety: at most this many songs per artist
const SEEDS_MAX = 4;
const PLAYLISTS_MAX = 2;

// Tags of the same artist listed twice (per language) are merged.
const SEEDS = (() => {
  const byName = new Map();
  for (const [name, tags] of SEED_FILE.artists) {
    const t = byName.get(name) || new Set();
    tags.split(/\s+/).filter(Boolean).forEach((x) => t.add(x));
    byName.set(name, t);
  }
  return [...byName].map(([name, tags]) => ({ name, tags }));
})();

// Words a person would put in a playlist title for each canonical value.
const WORD = {
  latenight: 'late night', hiphop: 'hip hop', rnb: 'r&b', lofi: 'lofi', kpop: 'kpop', edm: 'edm',
  workout: 'gym', study: 'study', drive: 'drive', party: 'party', sleep: 'sleep', cooking: 'cooking',
  slow: 'slow', upbeat: 'upbeat', old: 'old', latest: 'new', bollywood: 'bollywood'
};
const word = (v) => WORD[v] || v;
const DIMS = ['language', 'genre', 'mood', 'activity', 'energy', 'era'];
const LANGUAGES = ['hindi', 'punjabi', 'english', 'tamil', 'telugu', 'urdu', 'korean', 'spanish', 'bengali', 'marathi', 'malayalam', 'kannada'];
const YEARS = {
  '60s': [1960, 1969], '70s': [1970, 1979], '80s': [1980, 1989], '90s': [1990, 1999],
  '2000s': [2000, 2009], '2010s': [2010, 2019], '2020s': [2020, 2029], old: [1950, 1999]
};
// "Punjabi" is both a language and a genre in the lexicon; Bollywood is Hindi film music.
const LANG_OF_GENRE = { punjabi: 'punjabi', bollywood: 'hindi', ghazal: 'urdu', qawwali: 'urdu', kpop: 'korean' };

// What people pick in the welcome (frontend/welcome.js), and which requests it answers.
const PICKED = {
  happy: { tag: 'happy', search: 'happy', like: /\b(happy|feel good|good vibes|upbeat|khush)/ },
  sad: { tag: 'sad', search: 'sad', like: /\b(sad|heartbreak|broken|breakup|cry|dard)/ },
  chill: { tag: 'chill', search: 'chill', like: /\b(chill|relax|calm|mellow|sukoon|lofi)/ },
  energy: { tag: 'energetic', search: 'workout', like: /\b(workout|gym|energ|hype|pump|party)/ }
};
const PICKED_LISTS = 2; // playlists found by "<picked artist> <mood>"
const PICKED_EVERY = 3; // the picked songs sit at 1, 4 and 7, so the queue opens with one and mixes the rest

/** Which of the welcome's four moods a request is, or null. "Happy Punjabi songs" is more than a mood. */
function pickedMood(request, prefs) {
  if (request.similarTo || prefs.language || prefs.genre || prefs.era) return null;
  if (prefs.mood) return { happy: 'happy', sad: 'sad', chill: 'chill', energetic: 'energy' }[prefs.mood] || null;
  if (prefs.activity) return ['workout', 'party'].includes(prefs.activity) ? 'energy' : null;
  return prefs.energy === 'upbeat' ? 'energy' : null;
}

function parseExclude(list) {
  const out = { artists: [], tags: [] };
  for (const e of list || []) {
    const [dim, ...rest] = String(e).split(':');
    const value = rest.join(':').trim();
    if (!value) continue;
    if (dim === 'artist') out.artists.push(value.toLowerCase());
    else out.tags.push(value.toLowerCase());
  }
  return out;
}

// "arijit" leaves out "Arijit Singh": every word said must be in the artist's name.
function sameArtist(said, name) {
  const want = normalize(said).split(' ').filter(Boolean);
  const have = new Set(normalize(name).split(' '));
  return want.length > 0 && want.every((w) => have.has(w));
}

function seedFor(name) {
  const n = normalize(name);
  return SEEDS.find((s) => normalize(s.name) === n) || null;
}

/**
 * request = { preferences: {mood,genre,language,activity,era,energy}, exclude: ['genre:bollywood',
 *             'artist:Arijit Singh', 'mood:sad'], similarTo?: 'Artist Name', artistGenres?: [...],
 *             favourites?: { artists: ['Name'], happy: [{uri,name,artists}], sad, chill, energy } }
 */
function plan(request) {
  const prefs = Object.assign({}, request.preferences || {});
  const ex = parseExclude(request.exclude);
  // "Hindi, not the usual Bollywood": an excluded value is not also a wish, but the
  // language it implied stays.
  for (const d of Object.keys(prefs)) {
    if (ex.tags.includes(prefs[d])) {
      if (!prefs.language && LANG_OF_GENRE[prefs[d]]) prefs.language = LANG_OF_GENRE[prefs[d]];
      delete prefs[d];
    }
  }

  // "More like X": take X's own tags from the seed list (or Spotify's genres for X).
  let similar = null;
  if (request.similarTo) {
    similar = seedFor(request.similarTo);
    if (similar) {
      const t = [...similar.tags];
      const pick = (dim, values) => { if (!prefs[dim]) { const v = t.find((x) => values.includes(x)); if (v) prefs[dim] = v; } };
      pick('language', LANGUAGES);
      pick('genre', ['hiphop', 'indie', 'rock', 'pop', 'edm', 'rnb', 'ghazal', 'qawwali', 'lofi', 'metal', 'jazz', 'folk', 'kpop', 'bollywood']);
      pick('mood', ['romantic', 'sad', 'happy', 'chill', 'energetic', 'dreamy', 'nostalgic', 'latenight', 'angry', 'motivational', 'devotional']);
    }
  }

  const language = prefs.language || LANG_OF_GENRE[prefs.genre] || null;
  const words = DIMS.map((d) => prefs[d]).filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i)
    .map(word);
  const genreWords = (!similar && request.artistGenres) ? request.artistGenres.slice(0, 2) : [];

  // Playlist searches: everything together, then the two strongest dimensions.
  const playlistQueries = [];
  const all = words.concat(genreWords).join(' ');
  if (all) playlistQueries.push(all);
  const strong = [prefs.language && word(prefs.language), prefs.activity && word(prefs.activity), prefs.genre && word(prefs.genre), prefs.mood && word(prefs.mood)]
    .filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).slice(0, 2).join(' ');
  if (strong && strong !== all) playlistQueries.push(strong);
  if (request.similarTo) playlistQueries.unshift(`${request.similarTo} mix`);

  // The welcome's picks. An artist's songs are not all sad because one of them is, so an artist
  // becomes a seed only when the seed list tags them with this mood; the others are reached
  // through people's own playlists ("Eminem sad").
  const mood = request.favourites ? pickedMood(request, prefs) : null;
  let picked = null;
  if (mood) {
    const allowed = (n) => !ex.artists.some((a) => sameArtist(a, n));
    const songs = (request.favourites[mood] || []).filter((s) => s.artists.every(allowed));
    const artists = [...new Set([...songs.map((s) => s.artists[0]), ...(request.favourites.artists || [])])].filter((n) => n && allowed(n));
    if (songs.length || artists.length) {
      const known = artists.map(seedFor).filter(Boolean);
      picked = {
        mood, songs, artists,
        seeds: known.filter((s) => s.tags.has(PICKED[mood].tag)).map((s) => s.name),
        languages: LANGUAGES.filter((l) => known.some((s) => s.tags.has(l)))
      };
    }
  }

  // Seed artists: must speak the language if one was asked for; ranked by tags matched.
  const wanted = DIMS.map((d) => prefs[d]).filter(Boolean);
  const scored = [];
  SEEDS.forEach((s, i) => {
    if (ex.artists.some((a) => sameArtist(a, s.name))) return;
    if (similar && s.name === similar.name) return; // added first below
    if (language && !s.tags.has(language)) return;
    if (picked && picked.languages.length && !picked.languages.some((l) => s.tags.has(l))) return; // stay in the languages they listen to
    if (ex.tags.some((t) => s.tags.has(t) && !wanted.includes(t) && !(t === 'sad' && prefs.mood === 'romantic'))) {
      // A romantic singer who also sings sad songs stays for "romantic but not too sad".
      return;
    }
    // Count matches beyond the language; anything asked for beyond it must match once.
    const rest = wanted.filter((w) => w !== language);
    const hits = rest.filter((w) => s.tags.has(w) || (w === 'workout' && s.tags.has('energetic'))).length;
    if (rest.length && !hits) return;
    scored.push({ s, hits, i });
  });
  scored.sort((a, b) => b.hits - a.hits || a.i - b.i);
  const seeds = wanted.length
    ? [...new Set([...(picked ? picked.seeds : []), ...scored.map((x) => x.s.name)])].slice(0, SEEDS_MAX)
    : [];
  if (similar) seeds.unshift(similar.name);
  else if (request.similarTo) seeds.unshift(request.similarTo);

  const trackQueries = seeds.map((n) => `artist:"${n}"`);
  if (all) trackQueries.push(`${all} songs`);

  const label = DIMS.map((d) => prefs[d]).filter(Boolean).map(word).join(' ') || (request.similarTo ? `like ${request.similarTo}` : 'music');
  return {
    label: request.similarTo ? `like ${request.similarTo}` : label,
    preferences: prefs,
    playlistQueries: playlistQueries.slice(0, 2),
    seeds,
    trackQueries,
    picked,
    filters: {
      excludeArtists: ex.artists.concat(request.similarTo && request.excludeSimilar ? [request.similarTo.toLowerCase()] : []),
      excludeWords: ex.tags.map(word),
      years: prefs.era ? YEARS[prefs.era] || null : null
    }
  };
}

const artistsOf = (t) => (t.artists || []).map((a) => a.name).filter(Boolean);
const yearOf = (t) => parseInt(String((t.album && t.album.release_date) || '').slice(0, 4), 10) || null;

function pickPlaylists(items, plan) {
  const words = plan.playlistQueries.join(' ').split(/\s+/).map(normalize).filter((w) => w.length > 2);
  return items
    .filter((p) => p && p.id && p.owner && p.owner.id !== 'spotify') // Spotify's own lists are closed to dev apps
    .filter((p) => {
      const text = normalize(`${p.name} ${p.description || ''}`);
      if (plan.filters.excludeWords.some((w) => w && text.includes(normalize(w)))) return false;
      return words.some((w) => text.includes(w));
    });
}

function shuffle(list, random = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

async function run(p, deps) {
  const started = Date.now();
  const sources = [];
  const used = { playlists: [], seeds: p.seeds.slice(), errors: 0, first: null };
  // One failed search shouldn't sink the rest; if nothing at all worked, the first error
  // is raised so a signed-out user gets 401, not "no songs found".
  const safe = (promise) => promise.catch((err) => { used.errors++; used.first = used.first || err; return []; });

  // 0. people's playlists of the picked artists in this mood. The title must say both.
  const found = [];
  if (p.picked) {
    const { search, like } = PICKED[p.picked.mood];
    const names = shuffle(p.picked.artists.filter((n) => normalize(n)), deps.random).slice(0, 3); // a name with no Latin letters would match every title
    const lists = await Promise.all(names.map((n) => safe(deps.search(`${n} ${search}`, 'playlist'))));
    lists.forEach((l, i) => {
      const hit = l.find((pl) => pl && pl.id && pl.owner && pl.owner.id !== 'spotify' && like.test(normalize(pl.name)) &&
        normalize(pl.name).includes(normalize(names[i])) && !found.some((f) => f.id === pl.id));
      if (hit && found.length < PICKED_LISTS) found.push(hit);
    });
  }
  const most = found.length + (found.length ? 1 : PLAYLISTS_MAX); // with those, one general list is enough

  // 1. user-made playlists
  for (const q of p.playlistQueries) {
    for (const pl of pickPlaylists(await safe(deps.search(q, 'playlist')), p)) {
      if (!found.some((f) => f.id === pl.id)) found.push(pl);
    }
    if (found.length >= most) break;
  }
  const chosen = found.slice(0, most);
  used.playlists = chosen.map((pl) => pl.name);
  const lists = await Promise.all(chosen.map((pl) => safe(deps.playlistItems(pl.id))));
  lists.forEach((l) => sources.push(l));

  // 2 + 3. seed artists' tracks, then the keyword search
  const trackLists = await Promise.all(p.trackQueries.map((q) => safe(deps.search(q, 'track'))));
  trackLists.forEach((l, i) => {
    // artist:"X" search can return features; keep the ones X is credited on.
    const seed = p.seeds[i];
    sources.push(seed ? l.filter((t) => artistsOf(t).some((a) => normalize(a) === normalize(seed))) : l);
  });

  // Merge round-robin so no one source dominates; then filter and diversify.
  const ex = p.filters.excludeArtists;
  const seenUri = new Set();
  const seenName = new Set();
  const perArtist = new Map();
  const queue = [];
  // Their own songs for this mood come in a new order each time, and always make it in.
  const mine = p.picked ? shuffle(p.picked.songs, deps.random) : [];
  for (const s of mine) {
    const lead = normalize(s.artists[0] || '');
    seenUri.add(s.uri);
    seenName.add(`${normalize(s.name)}|${lead}`);
    perArtist.set(lead, (perArtist.get(lead) || 0) + 1);
  }
  const room = QUEUE_MAX - mine.length;
  const longest = Math.max(0, ...sources.map((s) => s.length));
  for (let i = 0; i < longest && queue.length < room; i++) {
    for (const src of sources) {
      const t = src[i];
      if (!t || !t.uri || !/^spotify:track:/.test(t.uri) || seenUri.has(t.uri)) continue;
      const names = artistsOf(t);
      const lead = normalize(names[0] || '');
      if (names.some((a) => ex.some((x) => sameArtist(x, a)))) continue;
      if (p.filters.years) {
        const y = yearOf(t);
        if (y && (y < p.filters.years[0] || y > p.filters.years[1])) continue;
      }
      const key = `${normalize(t.name)}|${lead}`;
      if (seenName.has(key)) continue; // same song from another album or playlist
      if ((perArtist.get(lead) || 0) >= PER_ARTIST) continue;
      seenUri.add(t.uri);
      seenName.add(key);
      perArtist.set(lead, (perArtist.get(lead) || 0) + 1);
      queue.push({ uri: t.uri, name: t.name, artists: names });
      if (queue.length >= room) break;
    }
  }

  mine.forEach((s, i) => queue.splice(i * PICKED_EVERY, 0, { uri: s.uri, name: s.name, artists: s.artists }));

  const debug = { ms: Date.now() - started, picked: mine.length, playlists: used.playlists, seeds: used.seeds, errors: used.errors };
  if (!queue.length && used.first) throw used.first;
  if (!queue.length) return { action: 'not_found', tracks: [], label: p.label, message: `I couldn't find ${p.label} songs.`, debug };
  return { action: 'play', tracks: queue, label: p.label, message: `Playing ${p.label}: ${queue.length} songs.`, debug };
}

async function discover(request, deps) {
  return run(plan(request), deps);
}

module.exports = { plan, run, discover, SEEDS, QUEUE_MAX, PER_ARTIST };
