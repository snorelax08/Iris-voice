// Run with: npm test. Live lyrics: which LRCLIB record fits the song, the times, the voice commands
// and which line is on. LRCLIB is a fake here and every lyric line is made up.
'use strict';
const { findLyrics, parseLrc, enabled } = require('../backend/music/livelyrics');
const { extractIntent } = require('../shared/intent');
global.window = {};
require('../frontend/lyrics');
require('../frontend/hindi');
const { withGaps, lineAt } = global.window.IrisLyrics;

let fails = 0;
const check = (ok, label) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  live lyrics ${label}`); };
const same = (a, b, label) => check(JSON.stringify(a) === JSON.stringify(b), `${label} (${JSON.stringify(a)})`);

// ---- phrases
for (const [said, type] of [
  ['show lyrics', 'lyrics_on'], ['show me the lyrics', 'lyrics_on'], ['lyrics dikhao', 'lyrics_on'], ['turn on the lyrics', 'lyrics_on'],
  ['hide lyrics', 'lyrics_off'], ['lyrics band karo', 'lyrics_off'], ['lyrics hata do', 'lyrics_off'], ['turn off the lyrics', 'lyrics_off'],
  ['hide the song lyrics', 'lyrics_off'], ['turn off song lyrics', 'lyrics_off'], ['hide lyrics of this song', 'lyrics_off'], ['lyrics bandh karo', 'lyrics_off'], ['lyrics mat dikhao', 'lyrics_off'],
  ["show this song's lyrics", 'lyrics_on'], ['iska lyrics dikhao', 'lyrics_on'],
  ['लिरिक्स दिखाओ', 'lyrics_on'], ['शो लिरिक्स', 'lyrics_on'], ['लिरिक्स बंद करो', 'lyrics_off'], ['हाइड लिरिक्स', 'lyrics_off'],
  ['play the song with the lyrics hello from the other side', 'play_song'], ['bol do na zara', 'play_song'], ['show me love', 'play_song']
]) {
  const r = extractIntent(global.window.IrisHindi.toLatin(said)); // as the online recognizer's words go
  check(r.type === type, `"${said}" -> ${type}${r.type === type ? '' : `, got ${r.type}`}`);
}

// ---- times
same(parseLrc('[ti:x]\n[00:01.50]one\n[00:03.5][00:09.250]twice\n[00:05.00] \n[00:07.00]♪\nno time'), [
  { t: 1500, text: 'one' }, { t: 3500, text: 'twice' }, { t: 5000, text: '' }, { t: 7000, text: '' }, { t: 9250, text: 'twice' }], 'times, repeated lines and pauses');
same(parseLrc('[offset:+500]\n[00:01.00]a'), [{ t: 500, text: 'a' }], 'an offset moves the words');

// ---- which line
const L = [{ t: 1000, text: 'a' }, { t: 2000, text: 'b' }];
same([0, 1000, 1999, 2000, 99999].map((ms) => lineAt(L, ms)), [-1, 0, 0, 1, 1], 'the line at a moment');
same(withGaps([{ t: 9000, text: 'a' }, { t: 12000, text: '' }, { t: 13000, text: 'b' }, { t: 16000, text: '' }, { t: 17000, text: '' }, { t: 30000, text: 'c' }]),
  [{ t: 0, text: '' }, { t: 9000, text: 'a' }, { t: 13000, text: 'b' }, { t: 17000, text: '' }, { t: 30000, text: 'c' }], 'long pauses stay, short ones go, the intro is one');
same(withGaps([{ t: 0, text: '' }, { t: 8000, text: 'a' }]), [{ t: 0, text: '' }, { t: 8000, text: 'a' }], 'an intro that is there already is not doubled');

// ---- which record
const row = (o) => ({ trackName: 'Made Up Song', artistName: 'Some Band', duration: 200, syncedLyrics: '[00:01.00]la la la', plainLyrics: 'la la la', ...o });
const ask = (rows, o = {}) => {
  const seen = [];
  const search = async (p) => { seen.push(p); return typeof rows === 'function' ? rows(p) : rows; };
  return findLyrics({ title: 'Made Up Song', artists: ['Some Band'], seconds: 200, ...o }, { search }).then((r) => ({ r, seen }));
};
(async () => {
  let n = 0;
  const id = () => ({ seconds: 200 + (++n) * 10 }); // another length: not from the cache
  let k = id();
  let { r, seen } = await ask([row({ duration: k.seconds + 40, syncedLyrics: '[00:01.00]wrong' }), row({ duration: k.seconds + 2 })], k);
  check(r.timed && r.lines[0].text === 'la la la' && seen.length === 1, 'the record with the same length wins, in one request');
  ({ seen } = await ask([], k));
  check(seen.length === 0, 'the same song again costs no request');
  k = id();
  ({ r } = await ask([row({ duration: k.seconds, syncedLyrics: '[00:01.00]ला ला' }), row({ duration: k.seconds + 2 })], k));
  check(r.lines[0].text === 'la la la', 'Hinglish before Hindi letters');
  k = id();
  ({ r } = await ask([row({ duration: k.seconds, syncedLyrics: '[00:01.00]ला ला' })], k));
  check(r.timed && r.lines[0].text === 'ला ला', '... and Hindi letters when there is nothing else');
  k = id();
  ({ r } = await ask([row({ duration: k.seconds + 40 })], k));
  check(r && !r.timed && r.lines[0].text === 'la la la', 'another recording gives the words without times');
  k = id();
  ({ r } = await ask([row({ duration: k.seconds, artistName: 'Other People' }), row({ duration: k.seconds, trackName: 'Different Thing' })], k));
  check(r === null, 'another artist or title is not used');
  k = id();
  ({ r, seen } = await ask((p) => (p.track_name === 'Made Up Song' ? [row({ duration: k.seconds })] : []), { ...k, title: 'Made Up Song (From "Some Film")' }));
  check(r && r.timed && seen.length === 2, 'a film name in the title is left out on the second try');

  k = id();
  ({ r } = await ask([row({ duration: k.seconds, artistName: '米津玄師' })], { ...k, artists: ['米津玄師'] }));
  check(r && r.timed, 'an artist in Japanese letters is found');
  for (const [ours, theirs, ok] of [['V', 'Various Vibes', false], ['Sia', 'Asia', false], ['A.R. Rahman', 'AR Rahman', true], ['Pritam', 'Pritam & Arijit Singh', true]]) {
    k = id();
    ({ r } = await ask([row({ duration: k.seconds, artistName: theirs })], { ...k, artists: [ours] }));
    check(!!r === ok, `"${ours}" and "${theirs}" are ${ok ? '' : 'not '}the same artist`);
  }
  k = id();
  ({ r } = await ask((p) => { if (p.track_name === 'Made Up Song') throw new Error('timeout'); return [row({ duration: k.seconds + 40, trackName: 'Made Up Song - Live' })]; }, { ...k, title: 'Made Up Song - Live' }));
  check(r && !r.timed, 'words that were found stay when a later search fails');

  const limited = Object.assign(new Error('429'), { response: { status: 429, headers: { 'retry-after': '5' } } });
  await ask(() => { throw limited; }, id()).catch(() => {});
  const after = await ask([row()], id()).then(() => 'asked', () => 'waited');
  check(after === 'waited', 'after "too many requests" Iris waits');

  process.env.IRIS_LIVE_LYRICS = 'off';
  const off = enabled();
  delete process.env.IRIS_LIVE_LYRICS;
  check(!off && enabled(), 'IRIS_LIVE_LYRICS=off turns them off; on otherwise');
  if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
  console.log('\nALL LIVE LYRICS TESTS PASSED');
})();
