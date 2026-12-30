/**
 * IrisQueue: the songs that wait their turn ("add this to the queue", "play Kesariya next").
 *
 * Why Iris keeps its own list: Spotify's queue can only be added to at the end. It has no "put this
 * first" and no "take this out". So a song goes to Spotify only when it is about to be needed: near
 * the end of the current song, or when someone skips. Until then it can be moved and removed here.
 *
 * "After that" (the rest of the album or playlist) belongs to Spotify, which can't reorder it either.
 * So when the user moves one of those songs, take() copies them all into this list, marked `after`.
 * Spotify's own copy still waits behind them: past() says when to jump over it.
 *
 * Pure logic, no SDK, DOM or network: spotify.js passes in what it needs, and the tests use fakes
 * (test/queue.test.js).
 *
 *   create({ send, lined, changed }) -> the list
 *     send(uri)  -> Promise<boolean>        put it in Spotify's own queue
 *     lined(uri) -> Promise<boolean | null> is it in Spotify's queue? null = can't tell
 *     changed()                             the list is different now
 *     past(last)                            Spotify began to repeat the "After that" songs; `last` was the last one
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

  function create({ send, lined, changed, past = () => {}, now = () => Date.now() }) {
    let items = [];     // [{ id, uri, name, artists, art, sent, after }]; those marked `after` come last; only the first one can be sent
    let seen = null;    // the newest { uri, asked, position, duration, playing, loop }; loop = this one song repeats
    let taken = null;   // { uris, last }: the "After that" songs that are in this list now, or were
    let nextId = 1;
    let sending = null;
    let failedAt = -Infinity;

    const sent = () => (items[0] && items[0].sent ? items[0] : null);

    const locked = () => (sending || sent() ? 1 : 0);
    const make = (track, after) => ({ id: nextId++, uri: track.uri, name: track.name, artists: track.artists || [], art: track.art || null, sent: false, after });

    // `to` counts within the item's own part. Never before a song that Spotify already has: Spotify
    // would play that one first anyway.
    function place(item, to) {
      const lock = locked();
      if (lock && !item.after) items[0].after = false; // or an "after" song would stand before the queue
      const mine = items.filter((x) => !x.after).length;
      const i = item.after ? mine + Math.max(0, to) : Math.min(to, mine);
      items.splice(Math.max(lock, Math.min(i, items.length)), 0, item);
    }

    function add(track, first) {
      const item = make(track, false);
      place(item, first ? 0 : items.length);
      changed();
      return item.id;
    }

    // A whole playlist, behind the songs that wait already.
    function addAll(tracks) {
      tracks.forEach((t) => place(make(t, false), items.length));
      changed();
    }

    function take(tracks) {
      if (taken || !tracks || !tracks.length) return;
      taken = { uris: new Set(tracks.map((t) => t.uri)), last: tracks[tracks.length - 1] };
      items.push(...tracks.map((t) => make(t, true)));
    }

    // Something else plays now, so what came after the old song is no longer wanted. The queue stays.
    // -> a function that brings it back, for when the new song could not be played after all
    function release() {
      if (!taken && !items.some((x) => x.after)) return () => {};
      const was = { taken, rest: items.filter((x, i) => x.after && !(i === 0 && locked())) };
      taken = null;
      items = items.filter((x, i) => !x.after || (i === 0 && locked()));
      items.forEach((x) => { x.after = false; });
      changed();
      return () => {
        if (taken) return;
        taken = was.taken;
        items.push(...was.rest);
        changed();
      };
    }

    // -> false when it is gone from the list, or already with Spotify, which can't give it back
    function remove(id) {
      const i = items.findIndex((x) => x.id === id);
      if (i < 0 || items[i].sent || (i === 0 && sending)) return false;
      items.splice(i, 1);
      changed();
      return true;
    }

    // Takes out every song that waits. "After that" stays, and so does a song that Spotify has.
    // -> { removed: how many, kept: the song that stays, or null }
    function clear() {
      const lock = locked();
      const kept = lock ? { ...items[0] } : null;
      const before = items.length;
      items = items.filter((x, i) => x.after || i < lock);
      const removed = before - items.length;
      if (removed) changed();
      return { removed, kept };
    }

    // Puts a song at another place (0 = first), or in the other part. -> false when it can't
    function move(id, to, after) {
      const i = items.findIndex((x) => x.id === id);
      if (i < locked()) return false;
      const [item] = items.splice(i, 1);
      if (after !== undefined) item.after = !!after;
      place(item, to);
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
      // A song that repeats has no next one, and a song given to Spotify can't be moved or removed.
      if (!seen || !seen.playing || seen.loop || !seen.duration || !items.length || items[0].sent || now() - failedAt < RETRY_MS) return;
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
      const is = (x) => song.uri === x.uri || song.asked === x.uri;
      const ownTurn = item && began && is(item);
      const early = began && !ownTurn ? items.findIndex((x, i) => x.after && is(x) && i >= locked()) : -1;
      if (early >= 0) { // Spotify's own copy came first, as after a missed hand-over
        items.splice(early, 1);
        changed();
      } else if (began && !ownTurn && taken && !song.loop && !items.some((x) => x.after) && [...taken.uris].some((uri) => is({ uri }))
        // The same song again: only when it had ended, and not when the user started it over.
        && (!was || was.uri !== song.uri || was.position > was.duration - JUMP_MS)) {
        const { last } = taken;
        taken = null;
        past(last);
      }
      if (item && began) {
        if (ownTurn) {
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

    // The song to jump behind when the user skips after the last "After that" song.
    const tail = () => (taken && !items.length ? taken.last : null);
    const isTaken = (uri) => !!taken && taken.uris.has(uri);

    return { add, addAll, remove, clear, move, take, release, tail, isTaken, handOver, progress, onSong, items: () => items.map((x) => ({ ...x })), size: () => items.length, sent };
  }

  const AFTER_MAX = 20; // Spotify tells no more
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
