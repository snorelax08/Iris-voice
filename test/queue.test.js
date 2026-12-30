// Run with: npm test. The queue: what counts as a queue request (shared/intent.js), what goes in
// (frontend/context.js) and when a song is handed to Spotify (frontend/queue.js). Spotify is a fake
// here; the real one is in docs/MANUAL_CHECKS.md, "Queue".
'use strict';
const { extractIntent } = require('../shared/intent');
const C = require('../frontend/context');
const Q = require('../frontend/queue');

let fails = 0;
const check = (ok, label) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  queue ${label}`); };

// ---- phrases. [said, queue, query]
for (const [said, queue, query] of [
  ['queue Kesariya', 'add', 'kesariya'],
  ['queue up Kesariya', 'add', 'kesariya'],
  ['add Kesariya to the queue', 'add', 'kesariya'],
  ['can you add Believer by Imagine Dragons to my queue please', 'add', 'believer by imagine dragons'],
  ['put Kesariya in the queue', 'add', 'kesariya'],
  ['add the song Kesariya to the queue', 'add', 'kesariya'],
  ['add Kesariya song to the queue', 'add', 'kesariya song'],
  ['add this to the queue', 'add', 'this song'],
  ['queue this song', 'add', 'this song'],
  ['queue Pause', 'add', 'pause'],
  ['play Kesariya next', 'next', 'kesariya'],
  ['play this next', 'next', 'this song'],
  ['play Kesariya after this song', 'next', 'kesariya'],
  ['add Kesariya to the top of the queue', 'next', 'kesariya'],
  ['Kesariya queue mein daal do', 'add', 'kesariya'],
  ['Kesariya ko queue me add karo', 'add', 'kesariya'],
  ['ye gaana queue mein daal do', 'add', 'this song'],
  ['iske baad Kesariya bajao', 'next', 'kesariya'],
  ['agla gaana Kesariya bajao', 'next', 'kesariya'],
  // what the online Hindi recognizer's words come out as (hindi.js)
  ['add kesariya tu d kyu', 'add', 'kesariya'],
  ['kesariya kyu men dal do', 'add', 'kesariya'],
  ['isake bad kesariya bajao', 'next', 'kesariya'],
  ['add kesariya to cue', 'add', 'kesariya'],
  // real voice, 2026-12-27: "queue" in front of the song
  ['kyon kabir enakauntar next', 'next', 'kabir enakauntar'],
  ['ke kabir next', 'next', 'kabir'],
  ['kyo kabira next', 'next', 'kabira']
]) {
  const i = extractIntent(said);
  check(i.type === 'play_song' && i.queue === queue && i.query === query, `"${said}" -> ${i.queue} "${i.query}"`);
}
for (const [said, type, query] of [
  ['play next', 'next'], ['play the next song', 'next'], ['agla gaana chalao', 'next'], ['agla gaana zara chalao', 'next'],
  ['shuffle the queue', 'shuffle_on'], ['repeat this queue', 'repeat_context'],
  ['play Thank U, Next', 'play_song', 'thank u next'], ["play Who's Next", 'play_song', 'whos next'],
  ['play Dancing Queen', 'play_song', 'dancing queen'], ['play Cue the Rain', 'play_song', 'cue the rain'],
  ['kyu ho gaya', 'play_song', 'kyu ho gaya'], ['kyon next', 'play_song'], ['ki gaana next', 'play_song'], ['play Heart to Heart', 'play_song', 'heart to heart']
]) {
  const i = extractIntent(said);
  check(i.type === type && !i.queue && (!query || i.query === query), `"${said}" stays ${i.type} ${i.query || ''}`);
}
for (const [said, type, query] of [
  ['queue band karo', 'pause'], ['skip to next in the queue', 'next'], ['play the next song in the queue', 'next'],
  ["what's in the queue", 'clarify'], ['what songs are in the queue', 'clarify'], ['queue mein kya hai', 'clarify'],
  ['add Thank U Next to the queue', 'play_song', 'thank u next'], ['queue Thank U Next', 'play_song', 'thank u next'],
  ['add What Makes You Beautiful to the queue', 'play_song', 'what makes you beautiful'], ['queue Kya Mujhe Pyaar Hai', 'play_song', 'kya mujhe pyaar hai'], ['queue Band Baaja', 'play_song', 'band baaja']
]) {
  const i = extractIntent(said);
  check(i.type === type && (type === 'play_song' ? i.queue === 'add' && i.query === query : !i.queue), `"${said}" -> ${i.type} ${i.query || ''}`);
}
for (const said of [
  'clear the queue', 'can you clear my queue please', 'empty the queue', 'clear everything from the queue', 'remove all the songs from my queue', 'clear the whole queue', 'clear up next',
  'queue khali karo', 'queue ko khali kar do', 'queue clear karo', 'meri queue khali karo', 'saare gaane queue se hata do', 'queue se sab hata do', 'khali karo queue',
  // heard wrong, or from Hindi letters (hindi.js)
  'clear the cue', 'clear d kyu', 'kyon khali karo', 'kyu clear karo', 'kyu saph karo'
]) check(extractIntent(said).type === 'clear_queue', `"${said}" clears it`);
// It can't be undone, so anything less than a whole request must not.
for (const said of [
  'queue Clear', 'add Clear to the queue', 'put Empty in the queue', 'Clear queue mein daal do', 'add Empty by Juice WRLD to the queue', 'queue khali hai', 'queue khali hai kya',
  'play clear the queue', 'play Clear', 'clear', "don't clear the queue", 'remove kesariya from the queue', 'show the queue', 'queue band karo', 'kyu hata do', 'clear the air'
]) check(extractIntent(said).type !== 'clear_queue', `"${said}" does not clear it (${extractIntent(said).type})`);
const opt = extractIntent('add option two to the queue');
check(opt.type === 'select_option' && opt.index === 1 && opt.queue === 'add', '"add option two to the queue" picks and queues');

// ---- what goes in
const NOW = { uri: 'spotify:track:now', name: 'Now', artistName: 'A', artistUri: 'spotify:artist:a' };
const plan = (said, now = NOW) => C.plan(extractIntent(said), { now, options: [], current: -1 });
check(plan('add this to the queue').do === 'queue' && plan('add this to the queue').target === NOW, '"this" is the song playing');
check(plan('add this to the queue', null).do === 'ask', '"this" with nothing playing asks');
check(plan('add Kesariya to the queue').do === 'none', 'a title goes to the song search');
for (const said of ['add songs by Arijit to the queue', 'queue some sad songs', 'add my workout playlist to the queue', 'add another sad song to the queue']) {
  const p = plan(said);
  check(p.do === 'ask' && p.awaiting && p.awaiting.queue === 'add', `"${said}" asks for one song`);
  if (p.awaiting) check(C.answer(extractIntent('Kesariya'), { ...p.awaiting, at: 0 }, 1).queue === 'add', '... and the answer is queued, not played');
}
check(C.answer(extractIntent('play Kesariya next'), { kind: 'song', queue: 'add', at: 0 }, 1).queue === 'next', 'an answer can say "next" itself');
const hear = (said, ...others) => C.queueHearings(extractIntent(said), others.map(extractIntent));
check(hear('add kesariya to the few', 'add kesariya to the queue').queue === 'add', 'one hearing of the queue is enough');
check(hear('next', 'play kesariya next').queue === 'next', '"next" loses to "play kesariya next"');
check(hear('pause', 'queue pause').type === 'pause', 'another command stays');
check(hear('clear the few', 'clear the queue').type === 'clear_queue', '... also for clearing it');
check(!hear('play kesariya', 'play kesari').queue, 'a play stays a play');

// "queue X" heard as "kyon X" (real log, 2026-12-27), or a real "Kyon" song (user, 2026-12-28).
const T = (name, ...artists) => ({ name, artists, uri: name });
const play = (...t) => ({ action: 'play', track: T(...t) });
const choose = (...t) => ({ action: 'choose', options: [T(...t)] });
const none = { action: 'not_found', options: [] };
for (const [said, full, plain, want] of [
  ['kyon phir le aya dil', none, play('Phir Le Aya Dil', 'Pritam'), 'queue'],
  ['ke phir le aaya dil', none, choose('Phir Le Aya Dil (From "Barfi!") - Reprise', 'Pritam'), 'queue'],
  ['kyon fairle aya dil', none, play('Phir Le Aya Dil', 'Pritam'), 'queue'],
  ['q believer by imagine dragons', none, play('Believer', 'Imagine Dragons'), 'queue'],
  ['kyu kesariya', choose('Kyun Kesari', 'X'), play('Kesariya (From "Brahmastra")', 'Pritam'), 'queue'],
  ['kyon kabira', play('Najater Khon', 'Humayun Kabir Tarif'), play('Kabira', 'Tochi Raina'), 'queue'],
  ['kyun main jaagoon', play('Kyun Main Jaagoon', 'Shafqat Amanat Ali'), play('Main Jaagoon', 'X'), 'play'],
  ['ki kariye', play('Ki Kariye', 'X'), none, 'play'],
  ['kyon hawa', play('Kyon Hawa', 'Lata Mangeshkar'), play('Hawa', 'X'), 'play'],
  ['kyon na hum tum', play('Kyon', 'Pritam'), play('Na Tum Jaano Na Hum', 'Lucky Ali'), 'play'],
  ['kyon na hum tum', choose('Kyon', 'Pritam'), play('Na Tum Jaano Na Hum', 'Lucky Ali'), 'ask'],
  ['q fairly', none, play('Mr. Fairley', 'X'), 'ask'],
  ['kyon na bolo mose mohan', play('Aaj Mausam Bada', 'X'), none, 'ask'],
  ['kyon kabira', none, null, 'ask']
]) check(C.kyonOrQueue(extractIntent(said).maybeQueue, full, plain) === want, `"${said}" -> ${want}`);
for (const said of ['play kyon na hum tum', 'kyunki tum hi ho', 'phir le aya dil']) check(!extractIntent(said).maybeQueue, `"${said}" is no "queue"`);

// ---- when a song goes to Spotify
const song = (id) => ({ uri: `spotify:track:${id}`, name: id, artists: ['X'] });
const at = (id, position, more) => ({ uri: `spotify:track:${id}`, asked: `spotify:track:${id}`, position, duration: 200000, playing: true, ...more });
const names = (q) => q.items().map((i) => i.name + (i.sent ? '*' : '')).join(' ');
const settle = () => new Promise((r) => setTimeout(r, 5));
function make(o = {}) {
  const s = { sent: [], inList: true, ok: true, time: 0 };
  s.q = Q.create({
    send: async (uri) => { s.sent.push(uri.split(':')[2]); return s.ok; },
    lined: async () => s.inList, changed() {}, now: () => s.time, ...o
  });
  return s;
}
(async () => {
  let s = make();
  s.q.add(song('a')); s.q.add(song('b')); s.q.add(song('c'), true);
  check(names(s.q) === 'c a b', '"next" goes before the others');
  await s.q.onSong(at('now', 1000)); await settle();
  check(!s.sent.length, 'nothing goes to Spotify early in a song');
  s.q.progress(181000); await settle();
  check(names(s.q) === 'c* a b' && s.sent.join() === 'c', 'near the end the first one goes');
  s.q.progress(186000); await settle();
  check(s.sent.length === 1, '... only once');
  const [c, a] = s.q.items();
  check(s.q.remove(c.id) === false, 'a song Spotify has cannot be taken back');
  s.q.add(song('d'), true);
  check(names(s.q) === 'c* d a b', '"next" goes behind the song Spotify has');
  check(s.q.remove(a.id) && names(s.q) === 'c* d b', 'a waiting song can be removed');
  await s.q.onSong(at('c', 0));
  check(names(s.q) === 'd b', 'a song leaves the list when it starts');

  s = make();
  check(JSON.stringify(s.q.clear()) === '{"removed":0,"kept":null}', 'an empty queue has nothing to clear');
  s.q.take([song('x'), song('y')]); s.q.add(song('a')); s.q.add(song('b'));
  check(s.q.clear().removed === 2 && names(s.q) === 'x y', 'clearing leaves what follows the queue');
  s.q.add(song('a')); s.q.add(song('b')); s.q.add(song('c'));
  let done = s.q.handOver();
  check(s.q.clear().kept.name === 'a' && names(s.q) === 'a x y', '... and a song on its way to Spotify');
  await done; s.q.add(song('d'));
  let r = s.q.clear();
  check(r.removed === 1 && r.kept.name === 'a' && names(s.q) === 'a* x y', '... or already there');
  await s.q.onSong(at('a', 0));
  check(names(s.q) === 'x y', '... which leaves when it starts');

  s = make();
  ['a', 'b', 'c', 'd'].forEach((n) => s.q.add(song(n)));
  const id = (n) => s.q.items().find((i) => i.name === n).id;
  s.q.move(id('d'), 0); s.q.move(id('a'), 9);
  check(names(s.q) === 'd b c a', 'songs can be moved');
  await s.q.handOver();
  check(s.q.move(id('d'), 2) === false && s.q.move(id('a'), 0) && names(s.q) === 'd* a b c', '... but not a song Spotify has, nor before it');
  await s.q.onSong(at('d', 0));
  await s.q.onSong(at('other', 0));
  check(names(s.q) === 'a b c', 'another play in between keeps the rest');

  s = make();
  s.q.add(song('a')); s.q.add(song('b'));
  await s.q.onSong(at('now', 1000));
  await s.q.handOver();
  await s.q.onSong(at('now', 1500, { playing: false }));
  check(names(s.q) === 'a* b', 'a pause changes nothing');
  await s.q.onSong(at('other', 0));
  check(names(s.q) === 'a* b', 'another play leaves the queue waiting');
  await s.q.onSong(at('relinked', 0, { asked: 'spotify:track:a' }));
  check(names(s.q) === 'b', 'a relinked song is recognised');

  s = make();
  s.q.add(song('a')); s.q.add(song('b'));
  await s.q.onSong(at('now', 1000));
  await s.q.handOver();
  s.inList = null;
  await s.q.onSong(at('x', 0));
  check(names(s.q) === 'a* b', "it stays when Spotify doesn't say");
  s.inList = false;
  await s.q.onSong(at('y', 0));
  check(names(s.q) === 'b', 'a song that played unseen does not block the rest');

  // "After that": Spotify's list becomes Iris's own when the user moves one of its songs.
  const jumps = [];
  const long = (n) => ({ ...song(n), duration: 200000 });
  const mark = (q) => q.items().map((i) => i.name + (i.after ? '+' : '') + (i.sent ? '*' : '')).join(' ');
  const aft = () => { const x = make({ past: (last) => jumps.push(last.name) }); x.id = (n) => x.q.items().find((i) => i.name === n).id; return x; };
  s = aft();
  s.q.add(song('q'));
  await s.q.onSong(at('now', 1000));
  s.q.take(['a', 'b', 'c'].map(long)); s.q.take([long('z')]);
  s.q.move(s.id('c'), 0);
  check(mark(s.q) === 'q c+ a+ b+', 'a song in "After that" can be moved');
  s.q.add(song('r'));
  check(mark(s.q) === 'q r c+ a+ b+', 'the queue stays before it');
  s.q.move(s.id('b'), 1, false); s.q.move(s.id('q'), 9, true);
  check(mark(s.q) === 'b r c+ a+ q+', 'songs can go from one part to the other');
  s.q.remove(s.id('q')); s.q.remove(s.id('r')); s.q.remove(s.id('b'));
  await s.q.handOver();
  s.q.add(song('t'));
  check(mark(s.q) === 'c* t a+', 'a new song goes behind the one Spotify has, and before the rest');
  await s.q.onSong(at('c', 0));
  await s.q.handOver(); await s.q.onSong(at('t', 0));
  check(!jumps.length && s.q.tail() === null, 'no jump while songs wait');
  await s.q.handOver(); await s.q.onSong(at('a', 0));
  check(!jumps.length && s.q.tail().name === 'c' && !s.q.size(), 'the last one plays');
  await s.q.onSong(at('a', 60000)); await s.q.onSong(at('a', 0));
  check(!jumps.length, 'starting it over is no jump');
  await s.q.onSong(at('a', 199000)); await s.q.onSong(at('a', 0));
  check(jumps.join() === 'c' && s.q.tail() === null, "Spotify's own copy after it is jumped over");
  await s.q.onSong(at('b', 0));
  check(jumps.length === 1, '... once');
  s = aft();
  await s.q.onSong(at('now', 1000));
  s.q.take(['a', 'b'].map(long)); s.q.move(s.id('b'), 0);
  await s.q.onSong(at('a', 0));
  check(mark(s.q) === 'b+', "Spotify's own turn of a song counts as its turn");
  s.q.add(song('q')); s.q.release();
  check(mark(s.q) === 'q' && s.q.tail() === null, 'another play ends "After that" and keeps the queue');
  s = aft();
  await s.q.onSong(at('now', 1000));
  s.q.add(song('q')); s.q.take(['a', 'b'].map(long)); s.q.move(s.id('b'), 0);
  const back = s.q.release();
  check(mark(s.q) === 'q', 'a new play takes "After that" away');
  back();
  check(mark(s.q) === 'q b+ a+' && s.q.isTaken('spotify:track:a'), '... and it comes back when that play fails');
  s = make();
  s.q.add(song('a')); s.q.addAll([song('b'), song('c')]);
  check(names(s.q) === 'a b c', 'a whole playlist goes behind the queue');

  s = make();
  s.q.add(song('now'));
  await s.q.onSong(at('now', 185000)); await settle();
  check(names(s.q) === 'now*', 'the song playing can be queued');
  await s.q.onSong(at('now', 0));
  check(names(s.q) === '', '... and leaves when it starts again');

  s = make();
  s.ok = false;
  s.q.add(song('a'));
  await s.q.onSong(at('now', 185000)); await settle();
  s.q.progress(186000); await settle();
  check(s.sent.length === 1 && names(s.q) === 'a', 'after a refusal the song waits');
  s.ok = true; s.time = 11000;
  s.q.progress(191000); await settle();
  check(s.sent.length === 2 && names(s.q) === 'a*', '... and is offered again later');

  // One song on repeat: the queue waits until the user skips or turns repeat off.
  s = aft();
  s.q.add(song('a'));
  await s.q.onSong(at('now', 190000, { loop: true })); s.q.progress(199000); await settle();
  check(!s.sent.length && s.q.remove(s.id('a')), 'nothing goes to Spotify while one song repeats');
  s.q.add(song('b'));
  await s.q.onSong(at('now', 190000)); await settle();
  check(names(s.q) === 'b*', '... and it goes once repeat is off');
  s = aft();
  await s.q.onSong(at('now', 1000));
  s.q.take([long('c')]);
  await s.q.handOver(); await s.q.onSong(at('c', 0));
  jumps.length = 0;
  await s.q.onSong(at('c', 199000, { loop: true })); await s.q.onSong(at('c', 0, { loop: true }));
  check(!jumps.length && s.q.tail().name === 'c', 'the last "After that" song can repeat, and what follows it is not forgotten');

  s = make();
  s.q.add(song('a'));
  await s.q.onSong(at('now', 130000), true); await settle();
  check(names(s.q) === 'a*', 'a hidden page hands over earlier');

  s = make();
  s.q.add(song('a'));
  await s.q.onSong(at('now', 190000, { playing: false })); await settle();
  check(!s.sent.length, 'not while paused');

  const list = ['s', 'x', 'now', 'x', 'y'].map((id) => ({ uri: `spotify:track:${id}` }));
  check(Q.after(list, 'spotify:track:s', 'spotify:track:now').map((t) => t.uri.split(':')[2]).join() === 'x,y', '"after that" has no repeats');

  console.log(fails ? `\n${fails} QUEUE TEST(S) FAILED` : '\nALL QUEUE TESTS PASSED');
  process.exit(fails ? 1 : 0);
})();
