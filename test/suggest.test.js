// Run with: npm test — suggestions for the welcome, against a MOCK Spotify (no network).
'use strict';
const { suggest } = require('../backend/music/suggest');

let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const images = [{ url: 'big', width: 640 }, { url: 'mid', width: 300 }, { url: 'tiny', width: 64 }];
const track = (name, artist) => ({ uri: `spotify:track:${name.replace(/\W/g, '')}`, name, artists: [{ name: artist }], album: { images } });
const artist = (name) => ({ uri: `spotify:artist:${name.replace(/\W/g, '')}`, name, images });

(async () => {
  const typed = await suggest({ type: 'artist', q: 'arij' }, { search: async () => [artist('Arijit Singh'), { ...artist('Arijit Singh'), uri: 'spotify:artist:copy' }, { ...artist('Arijit'), images: undefined }] });
  report(typed.length === 2 && typed[0].art === 'mid', 'typing: real names, no doubles, a small sharp picture');
  report(typed[1].art === null, 'an artist without a picture is still offered');

  const asked = [];
  const search = async (q, type) => {
    asked.push(q);
    const by = (q.match(/artist:"([^"]+)"/) || [])[1];
    if (type === 'artist') return [artist('Someone Else'), artist(by)];
    const title = (q.match(/track:"([^"]+)"/) || [])[1];
    return title ? [track(title, by)] : [track('Feature', 'Other'), track(`${by} one`, by), track(`${by} two`, by)];
  };
  const start = await suggest({ type: 'artist' }, { search });
  report(start.length === 8 && start[0].name === 'Arijit Singh' && start.every((a) => a.name !== 'Someone Else'), 'before typing: eight artists to start from, matched by name');
  const sad = await suggest({ type: 'track', mood: 'sad', artists: ['Adele', 'Drake', 'KK'] }, { search });
  report(sad[0].artists[0] === 'KK' && sad[1].artists[0] === 'Adele' && sad.some((s) => s.name === 'Fix You') && !sad.some((s) => s.name === 'Feature'), `a mood: two songs from their artists first (${sad.slice(0, 3).map((s) => s.name).join(', ')})`);
  report((await suggest({ type: 'track', mood: 'chill' }, { search })).length === 5, 'a mood with no artists picked still has songs');

  let n = 0;
  const flaky = await suggest({ type: 'artist' }, { search: async (q, t) => { if (n++ === 0) throw new Error('429'); return search(q, t); } });
  report(flaky.length === 7, 'one failed search costs one row');
  const gone = await suggest({ type: 'artist' }, { search: async () => { throw Object.assign(new Error('x'), { status: 401 }); } }).catch((e) => e);
  report(gone.status === 401, 'signed out: the error comes back');

  console.log(fails ? `\n${fails} SUGGEST TEST(S) FAILED` : '\nALL SUGGEST TESTS PASSED');
  process.exit(fails ? 1 : 0);
})();
