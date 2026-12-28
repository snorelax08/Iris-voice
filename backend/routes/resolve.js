
'use strict';

const express = require('express');
const { getValidAccessToken } = require('../auth');
const { resolveSong, formatTrack } = require('../music/resolver');
const { searchTracks, searchSpotify, getMyPlaylists, getPlaylistItems } = require('../music/spotifySearch');
const { resolveCollection, typed } = require('../music/collections');
const discovery = require('../music/discovery');
const llm = require('../music/llm');
const lyrics = require('../music/lyrics');
const liveLyrics = require('../music/livelyrics');
const { extractIntent } = require('../../shared/intent');

const router = express.Router();

// On a public address anyone can call these, and a lyric line reaches the AI key before
// Spotify checks the sign-in. So no sign-in, no lookup.
router.use(['/resolve', '/collection', '/search', '/playlist-songs', '/discover', '/lyrics'], (req, res, next) => {
  if (req.session && req.session.spotifyTokens) return next();
  res.status(401).json({ error: 'not_logged_in' });
});

// 429 = Spotify's limit, which everybody who uses this Iris shares: the app says to wait.
const statusFor = (err) => ([401, 429].includes(err.status) ? err.status : 502);

router.post('/resolve', async (req, res) => {
  const body = req.body || {};
  const query = typeof body.query === 'string' ? body.query.slice(0, 200) : '';

  if (!query.trim()) {
    return res.status(400).json({ error: 'missing_query' });
  }

  const alternatives = Array.isArray(body.alternatives)
    ? body.alternatives
        .filter((a) => typeof a === 'string')
        .map((a) => a.slice(0, 200))
        .slice(0, 4)
    : [];

  const deps = {
    search: (q) =>
      searchTracks(
        q,
        () => getValidAccessToken(req),
        {
          cacheScope: req.session.spotifyUserId || req.sessionID
        }
      ),
    llm: {
      enabled: llm.enabled,
      extract: llm.llmExtract,
      interpret: (text, opts) => llm.interpret(text, opts),
      useFor: llm.useFor,
      lyricTimeoutMs: llm.lyricTimeoutMs
    },
    // Phase 6: picks for a lyric line are checked against LRCLIB (free, no key; IRIS_LYRICS=off disables).
    lyrics: {
      enabled: lyrics.enabled,
      verify: (song, line) => lyrics.verifyLyric(song, line)
    }
  };

  try {
    const result = await resolveSong(
      // noReinterpret: the app is already carrying out an LLM reading; don't loop.
      { query, alternatives, implicit: !!body.implicit, noReinterpret: !!body.noReinterpret },
      deps
    );

    const top = result.track || (result.options && result.options[0]);

    console.log(
      `[Iris:resolve] "${query}" -> ${result.action}` +
        (top ? ` ${top.name} — ${top.artists.join(', ')} (${top.score})` : '') +
        ` [${result.source}, ${result.debug.ms}ms, ${result.debug.queries.length} queries]`
    );

    res.json(result);
  } catch (err) {
    const status = statusFor(err);
    console.error('[Iris:resolve] failed:', err.message);
    res.status(status).json({ error: err.message });
  }
});

// Phase 2: artist / album / playlist requests resolve to a context uri to play.
router.post('/collection', async (req, res) => {
  const body = req.body || {};
  const str = (v) => (typeof v === 'string' ? v.slice(0, 200).trim() : '');
  const kind = str(body.kind);
  if (!['artist', 'album', 'playlist'].includes(kind)) {
    return res.status(400).json({ error: 'bad_kind' });
  }
  const request = {
    kind,
    query: str(body.query),
    title: str(body.title),
    titles: (Array.isArray(body.titles) ? body.titles : []).map(str).filter(Boolean).slice(0, 3),
    artist: str(body.artist),
    owner: body.owner === 'me' ? 'me' : '',
    orTitle: body.orTitle === true
  };
  if (!request.query && !request.title && !request.artist) {
    return res.status(400).json({ error: 'missing_query' });
  }

  const getToken = () => getValidAccessToken(req);
  const cacheScope = req.session.spotifyUserId || req.sessionID;
  const deps = {
    search: (q, type) => searchSpotify(q, type, getToken, { cacheScope }),
    myPlaylists: () => getMyPlaylists(getToken)
  };

  try {
    const result = await resolveCollection(request, deps);
    const top = result.context || (result.options && result.options[0]);
    console.log(
      `[Iris:collection] ${kind} "${request.title || request.query || request.artist}" -> ${result.action}` +
        (top ? ` ${top.name} (${top.score})` : '') + ` [${result.debug.ms}ms]`
    );
    res.json(result);
  } catch (err) {
    const status = statusFor(err);
    console.error('[Iris:collection] failed:', err.message);
    res.status(status).json({ error: err.message });
  }
});

// "Up next": songs and playlists for the letters typed so far. One Spotify request, because it runs
// at every pause in the typing and everybody shares one limit.
router.post('/search', async (req, res) => {
  const text = String((req.body || {}).text || '').slice(0, 150).trim();
  if (!text) return res.status(400).json({ error: 'missing_text' });
  const getToken = () => getValidAccessToken(req);
  const cacheScope = req.session.spotifyUserId || req.sessionID;
  try {
    const [items, mine] = await Promise.all([
      searchSpotify(text, 'track,playlist', getToken, { cacheScope }),
      getMyPlaylists(getToken, { cacheScope }).catch(() => [])
    ]);
    res.json({ results: typed(text, items, mine) });
  } catch (err) {
    console.error('[Iris:search] failed:', err.message);
    res.status(statusFor(err)).json({ error: err.message });
  }
});

// The songs of a playlist, for the queue (the first 50).
router.post('/playlist-songs', async (req, res) => {
  const id = String((req.body || {}).id || '');
  if (!/^[A-Za-z0-9]{1,40}$/.test(id)) return res.status(400).json({ error: 'bad_id' });
  try {
    const items = await getPlaylistItems(id, () => getValidAccessToken(req), { cacheScope: req.session.spotifyUserId || req.sessionID });
    res.json({ tracks: items.filter((t) => t.is_playable !== false).map((track) => formatTrack({ track, score: 0 })) });
  } catch (err) {
    console.error('[Iris:playlist-songs] failed:', err.message);
    // Spotify doesn't let apps read every playlist: that is no failure of Iris.
    const status = [403, 404].includes(err.status) ? 404 : statusFor(err);
    res.status(status).json({ error: err.message });
  }
});

// The words of the song that is playing. Only its title, artists and length go to LRCLIB.
router.post('/lyrics', async (req, res) => {
  if (!liveLyrics.enabled()) return res.status(404).json({ error: 'off' });
  const body = req.body || {};
  const str = (v) => (typeof v === 'string' ? v.slice(0, 200).trim() : '');
  const title = str(body.title);
  const artists = (Array.isArray(body.artists) ? body.artists : []).map(str).filter(Boolean).slice(0, 5);
  const seconds = Number(body.seconds);
  if (!title || !artists.length || !(seconds > 0)) return res.status(400).json({ error: 'missing_song' });
  try {
    res.json({ lyrics: await liveLyrics.findLyrics({ title, artists, seconds }) });
  } catch (err) {
    console.error('[Iris:lyrics] failed:', err.message);
    res.status(502).json({ error: 'lyrics_failed' });
  }
});

// Phase 5: mood / genre / language / activity discovery -> a queue of track uris.
const PREF_KEYS = ['mood', 'genre', 'language', 'activity', 'era', 'energy'];
router.post('/discover', async (req, res) => {
  const body = req.body || {};
  const str = (v) => (typeof v === 'string' ? v.slice(0, 120).trim() : '');
  const preferences = {};
  for (const k of PREF_KEYS) if (str((body.preferences || {})[k])) preferences[k] = str(body.preferences[k]).toLowerCase();
  const exclude = (Array.isArray(body.exclude) ? body.exclude : []).map(str).filter(Boolean).slice(0, 10);
  const similarTo = str(body.similarTo);
  if (!Object.keys(preferences).length && !similarTo) return res.status(400).json({ error: 'missing_preferences' });

  const getToken = () => getValidAccessToken(req);
  const cacheScope = req.session.spotifyUserId || req.sessionID;
  const deps = {
    search: (q, type) => searchSpotify(q, type, getToken, { cacheScope }),
    playlistItems: (id) => getPlaylistItems(id, getToken, { cacheScope })
  };
  try {
    const result = await discovery.discover({ preferences, exclude, similarTo, excludeSimilar: !!body.excludeSimilar }, deps);
    console.log(
      `[Iris:discover] "${result.label}" -> ${result.action} ${result.tracks.length} tracks ` +
        `(playlists: ${result.debug.playlists.length}, seeds: ${result.debug.seeds.length}, errors: ${result.debug.errors}) [${result.debug.ms}ms]`
    );
    res.json(result);
  } catch (err) {
    const status = statusFor(err);
    console.error('[Iris:discover] failed:', err.message);
    res.status(status).json({ error: err.message });
  }
});

router.get('/intent', (req, res) => {
  res.json(extractIntent(String(req.query.text || '')));
});

module.exports = router;
