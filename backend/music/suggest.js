'use strict';
/**
 * Suggestions for the welcome (frontend/welcome.js): what the person is typing, or, before
 * they type, a few artists to start from and songs that suit the mood. Names and pictures
 * come from Spotify search; only the starting names below are ours.
 *
 * deps.search(q, type) is injected so tests run offline.
 */
const { normalize } = require('./text');

const MAX = 8; // the page shows five; the rest replace the ones that get picked
const ARTISTS = ['Arijit Singh', 'The Weeknd', 'Taylor Swift', 'Diljit Dosanjh', 'Coldplay', 'Eminem', 'A.R. Rahman', 'Billie Eilish'];
const SONGS = {
  happy: [['Love You Zindagi', 'Amit Trivedi'], ['Levitating', 'Dua Lipa'], ['Happy', 'Pharrell Williams'], ['Masakali', 'Mohit Chauhan'], ['Get Lucky', 'Daft Punk']],
  sad: [['Channa Mereya', 'Arijit Singh'], ['Someone Like You', 'Adele'], ['Fix You', 'Coldplay'], ['Mockingbird', 'Eminem'], ['Kabhi Tumhe', 'Darshan Raval']],
  chill: [['Baarishein', 'Anuv Jain'], ['Iktara', 'Amit Trivedi'], ['Pink + White', 'Frank Ocean'], ['Apocalypse', 'Cigarettes After Sex'], ['cold/mess', 'Prateek Kuhad']],
  energy: [['Believer', 'Imagine Dragons'], ['Lose Yourself', 'Eminem'], ['Zinda', 'Siddharth Mahadevan'], ['Eye of the Tiger', 'Survivor'], ['Big Dawgs', 'Hanumankind']]
};
const MOODS = Object.keys(SONGS);

// The smallest picture that is still sharp at 40 px and good enough to read colours from.
function picture(images) {
  const by = (images || []).filter((i) => i && i.url).sort((a, b) => (a.width || 0) - (b.width || 0));
  return (by.find((i) => (i.width || 0) >= 120) || by[by.length - 1] || { url: null }).url;
}
const asArtist = (a) => ({ uri: a.uri, name: a.name, art: picture(a.images) });
const asSong = (t) => ({ uri: t.uri, name: t.name, artists: (t.artists || []).map((a) => a.name), art: picture(t.album && t.album.images) });

function unique(items) {
  const seen = new Set();
  return items.filter((x) => {
    if (!x || !x.uri || !x.name) return false;
    const key = `${normalize(x.name) || x.name}|${normalize((x.artists || [])[0] || '')}`;
    return !seen.has(key) && seen.add(key);
  });
}

/** request = { type: 'artist'|'track', q?, mood?, artists?: names picked so far } */
async function suggest(request, deps) {
  const { type, q, mood } = request;
  if (q) return unique((await deps.search(q, type)).map(type === 'artist' ? asArtist : asSong)).slice(0, MAX);

  // One failed search only costs its own row. If all fail, the first error is raised.
  let failed = null;
  const first = (query, kind, pick) => deps.search(query, kind).then(pick, (err) => { failed = failed || err; return null; });
  let found;
  if (type === 'artist') {
    found = await Promise.all(ARTISTS.map((name) => first(`artist:"${name}"`, 'artist', (l) => {
      const a = l.find((x) => normalize(x.name) === normalize(name));
      return a && asArtist(a);
    })));
  } else {
    // Two from the artists they just picked (others for each mood), then songs that suit it.
    const i = MOODS.indexOf(mood);
    const names = request.artists || [];
    const two = [...new Set([names[(2 * i) % names.length], names[(2 * i + 1) % names.length]])].filter(Boolean);
    found = await Promise.all([
      ...two.map((name) => first(`artist:"${name}"`, 'track', (l) => {
        const own = l.filter((t) => (t.artists || []).some((a) => normalize(a.name) === normalize(name)));
        return own.length ? asSong(own[i % own.length]) : null;
      })),
      ...SONGS[mood].map(([name, by]) => first(`track:"${name}" artist:"${by}"`, 'track', (l) => (l[0] ? asSong(l[0]) : null)))
    ]);
  }
  const items = unique(found);
  if (!items.length && failed) throw failed;
  return items.slice(0, MAX);
}

module.exports = { suggest, MOODS };
