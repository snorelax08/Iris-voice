/**
 * IrisQueue: the songs that wait their turn ("add this to the queue", "play Kesariya next").
 *
 * Why Iris keeps its own list: Spotify's queue can only be added to at the end. It has no "put this
 * first" and no "take this out". So a song goes to Spotify only when it is about to be needed: near
 * the end of the current song, or when someone skips. Until then it can be moved and removed here.
 *
 * Pure logic, no SDK, DOM or network: spotify.js passes in what it needs, and the tests use fakes
 * (test/queue.test.js).
 *
 *   create({ send, lined, changed }) -> the list
 *     send(uri)  -> Promise<boolean>        put it in Spotify's own queue
 *     lined(uri) -> Promise<boolean | null> is it in Spotify's queue? null = can't tell
 *     changed()                             the list is different now
 *   after(tracks, sentUri, nowUri) -> what follows the waiting songs, for the "Up next" list
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IrisQueue = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LEAD_MS = 20000;        // hand the next song over this long before the end
  const LEAD_HIDDEN_MS = 75000; // a hidden page's timers can run only once a minute
  const RETRY_MS = 10000;
  const JUMP_MS = 5000;         // a position this much earlier: the song began again

  function create({ send, lined, changed, now = () => Date.now() }) {
    let items = [];     // [{ id, uri, name, artists, art, sent }]; only the first one can be sent
    let seen = null;    // the newest { uri, asked, position, duration, playing }
    let nextId = 1;
    let sending = null;
    let failedAt = -Infinity;

    const sent = () => (items[0] && items[0].sent ? items[0] : null);

    function add(track, first) {
      const item = { id: nextId++, uri: track.uri, name: track.name, artists: track.artists || [], art: track.art || null, sent: false };
      // Never before one that Spotify already has: Spotify would play that one first anyway.
      items.splice(first ? (sending || sent() ? 1 : 0) : items.length, 0, item);
      changed();
      return item.id;
    }

    // -> false when it is gone from the list, or already with Spotify, which can't give it back
    function remove(id) {
      const i = items.findIndex((x) => x.id === id);
      if (i < 0 || items[i].sent || (i === 0 && sending)) return false;
      items.splice(i, 1);
      changed();
      return true;
    }

    // Puts a song at another place (0 = first). Never before one that Spotify has.
    function move(id, to) {
      const i = items.findIndex((x) => x.id === id);
      const locked = sending || sent() ? 1 : 0;
      if (i < locked) return false;
      const [item] = items.splice(i, 1);
      items.splice(Math.max(locked, Math.min(to, items.length)), 0, item);
      changed();
      return true;
    }

    // Gives the first song to Spotify. -> true when Spotify has it
    function handOver() {
      if (sending) return sending;
      if (!items.length) return Promise.resolve(false);
      if (items[0].sent) return Promise.resolve(true);
      const item = items[0];
      sending = Promise.resolve().then(() => send(item.uri)).catch(() => false).then((ok) => {
        sending = null;
        item.sent = !!ok;
        if (!ok) failedAt = now();
        changed();
        return item.sent;
      });
      return sending;
    }

    function tick(hidden) {
      if (!seen || !seen.playing || !seen.duration || !items.length || items[0].sent || now() - failedAt < RETRY_MS) return;
      if (seen.duration - seen.position <= (hidden ? LEAD_HIDDEN_MS : LEAD_MS)) handOver();
    }

    // Between states: how far the song is by now.
    function progress(position, hidden) {
      if (seen) seen.position = position;
      tick(hidden);
    }

    // The player's newest state. A song that Spotify has leaves the list when it starts.
    async function onSong(song, hidden) {
      const was = seen;
      seen = song;
      const item = sent();
      const began = !was || was.uri !== song.uri || song.position + JUMP_MS < was.position;
      if (item && began) {
        if (song.uri === item.uri || song.asked === item.uri) {
          items.shift();
          changed();
        } else if ((await lined(item.uri)) === false && items[0] === item) {
          // It played while this page slept, or under another id. Left here it would block the others.
          items.shift();
          changed();
        }
      }
      tick(hidden);
    }

    return { add, remove, move, handOver, progress, onSong, items: () => items.map((x) => ({ ...x })), size: () => items.length, sent };
  }

  const AFTER_MAX = 10;
  // Spotify's list repeats itself for a short album, and starts with the song Iris handed over.
  function after(tracks, sentUri, nowUri) {
    const out = [];
    const had = new Set([nowUri]);
    (tracks || []).forEach((t, i) => {
      if (!t || !t.uri || had.has(t.uri) || out.length >= AFTER_MAX || (i === 0 && t.uri === sentUri)) return;
      had.add(t.uri);
      out.push(t);
    });
    return out;
  }

  return { create, after, LEAD_MS, LEAD_HIDDEN_MS };
});
