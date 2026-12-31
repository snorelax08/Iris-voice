/**
 * SpotifyController
 * Handles the Spotify Web Playback SDK (in-browser player device) and
 * the Spotify Web API (playback control only; search lives in the backend).
 *
 * IMPORTANT: This ONLY controls playback on the Web Playback SDK device
 * created in this browser tab. It never touches the Spotify desktop app.
 *
 * Note: this module is named "SpotifyController" (not "Spotify") to avoid
 * clashing with the global `Spotify` object injected by the SDK script.
 *
 * v2 (post-audit) changes:
 *  - Fixed a race condition where window.onSpotifyWebPlaybackSDKReady could
 *    fire before init() was called, silently dropping the ready event.
 *  - Explicitly transfers playback to this browser device on ready, with
 *    retry/backoff, so the device reliably shows up as active.
 *  - pause/resume/next/previous/volume now prefer the SDK player's own
 *    methods (scoped to this exact device) with a Web API fallback, instead
 *    of relying solely on device_id query params against "the active device".
 *  - (v4) Search/matching moved server-side: see backend/music/ and POST /api/resolve.
 */
const SpotifyController = (() => {
  // ---- Shared lightweight debug logger (also used by voice.js / app.js) ----
  window.AkonDebug =
    window.AkonDebug ||
    {
      logs: [],
      log(msg, level = 'info') {
        const line = `[${new Date().toLocaleTimeString()}] ${msg}`;
        this.logs.push(line);
        if (this.logs.length > 60) this.logs.shift();
        const fn = console[level] ? console[level] : console.log;
        fn.call(console, `[Iris] ${msg}`);
        const panel = document.getElementById('debugLog');
        if (panel && !panel.classList.contains('hidden')) {
          panel.textContent = this.logs.join('\n');
        }
      }
    };
  const log = (msg, level) => window.AkonDebug.log(msg, level);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  let player = null;
  let deviceId = null;
  let deviceActivated = false;
  let reviving = null;       // a replacement of the player under way
  let transferring = null;
  let stranded = false;      // no player that Spotify knows, not even a new one; the next command tries again
  let activated = null;      // the player that has had its tap (autoplay rules)
  let needsTap = false;      // the browser blocked the sound
  let wanted = 0;            // counts plays and pauses: a play that had to wait checks it is still the newest
  let lastVolume = 70;
  let lastState = null;
  let lastSong = null;       // { uri, asked, context, position, duration, playing } from the newest player state
  let lost = null;           // lastSong when the player was replaced, until something plays
  let queue = null;          // the uris of the latest discovery queue
  // The songs waiting their turn (queue.js).
  const waiting = IrisQueue.create({
    send: sendToQueue,
    lined: async (uri) => {
      const list = await spotifyQueue();
      return list && list.some((t) => t.uri === uri);
    },
    changed: () => { try { window.dispatchEvent(new CustomEvent('iris:queue')); } catch (e) { /* ignore */ } },
    past: (last) => { playBehind(last, wanted); }
  });
  let coming = [];           // the newest "After that" songs, for when the user moves one
  let takenFrom = null;      // { body: the play request (context or uris) that they came from, uris: theirs }
  const AWAY_MS = 20000;     // page hidden for this long: Spotify may have dropped the player
  let accessToken = null;
  let onStateChangeCallback = null;
  // Phase 4 follow-up: what played, and the first song of Iris's latest play, so
  // "previous" can go back to it (see goBack).
  let history = [];
  let freshPending = false;
  let freshUri = null;

  // --- Fix: race condition on SDK readiness ---
  // window.onSpotifyWebPlaybackSDKReady is called by the externally-loaded
  // spotify-player.js script ONCE, whenever its internal setup finishes.
  // That can happen before our app code ever calls init() (e.g. while we're
  // still awaiting the /auth/status check). Previously this callback was
  // defined *inside* init(), so if the SDK fired first, the callback was
  // undefined and the whole player silently never initialized — this is
  // the root cause of "Iris Web Player doesn't show up as a device".
  //
  // Fix: define the global callback immediately (at script-parse time,
  // before any async work happens), and use a small flag/queue so it works
  // no matter which of (SDK ready, init() called) happens first.
  let sdkReady = false;
  let pendingInit = null;

  window.onSpotifyWebPlaybackSDKReady = () => {
    sdkReady = true;
    log('Spotify Web Playback SDK loaded');
    if (pendingInit) {
      const { onReady, onStateChange } = pendingInit;
      pendingInit = null;
      createPlayer(onReady, onStateChange);
    }
  };

  async function getToken() {
    const res = await fetch('/auth/token');
    if (!res.ok) throw new Error('not_logged_in');
    const data = await res.json();
    accessToken = data.access_token;
    return accessToken;
  }

  /**
   * Public entry point. Safe to call before or after the SDK script has
   * finished loading — see race-condition fix above.
   */
  function init(onReady, onStateChange) {
    if (sdkReady) {
      createPlayer(onReady, onStateChange);
    } else {
      pendingInit = { onReady, onStateChange };
    }
  }

  async function createPlayer(onReady, onStateChange) {
    onStateChangeCallback = onStateChange;
    try {
      await getToken();
    } catch (err) {
      // Used to stay on "Connecting the Spotify player..." forever. stage.js shows this line.
      log(`SDK auth error: ${err.message}`, 'error');
      return;
    }

    makePlayer(onReady);
  }

  let onReadyCallback = null;
  function makePlayer(onReady) {
    const replacing = !onReady;
    if (onReady) onReadyCallback = onReady;
    const mine = new Spotify.Player({
      name: 'Iris Web Player',
      getOAuthToken: (cb) => {
        getToken().then(cb).catch((err) => log(`getOAuthToken failed: ${err.message}`, 'error'));
      },
      volume: lastVolume / 100
    });
    player = mine;

    player.addListener('ready', ({ device_id }) => {
      if (mine !== player) return; // replaced meanwhile
      deviceId = device_id;
      deviceActivated = false;
      log(`Iris Web Player ready (device ${device_id})`);

      // Report the device id to the backend purely for the /auth/debug panel.
      fetch('/auth/device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_id })
      }).catch(() => {});

      // Explicitly transfer playback here so this device is marked ACTIVE,
      // not just "available". Without this, the first play command usually
      // still works (Spotify auto-activates on play), but subsequent
      // pause/next/previous calls can behave inconsistently if some other
      // Spotify Connect device is (or later becomes) the active one.
      // Not for a replacement: coming back to the page must not pull music off another device.
      // The next command does it.
      if (!replacing) transferPlaybackHere();

      if (onReadyCallback) onReadyCallback(device_id);
    });

    player.addListener('not_ready', ({ device_id }) => {
      if (mine !== player) return;
      deviceActivated = false;
      log(`Iris Web Player went offline (device ${device_id})`, 'warn');
    });

    player.addListener('initialization_error', ({ message }) => log(`SDK init error: ${message}`, 'error'));
    player.addListener('authentication_error', ({ message }) => log(`SDK auth error: ${message}`, 'error'));
    player.addListener('account_error', ({ message }) =>
      log(`SDK account error (Spotify Premium required): ${message}`, 'error')
    );

    // Autoplay blocked (no user gesture yet — the old Start click used to provide one).
    // Surface it so the UI can ask for a single tap instead of failing silently.
    player.addListener('autoplay_failed', () => {
      if (mine !== player) return;
      needsTap = true;
      log('Browser blocked autoplay — tap anywhere on the page to allow sound', 'warn');
      try { window.dispatchEvent(new CustomEvent('akon:autoplay-blocked')); } catch (e) { /* ignore */ }
    });

    player.addListener('player_state_changed', (state) => {
      if (mine !== player) return;
      const t = window.IrisContext && IrisContext.trackFromState(state);
      if (t) {
        const linked = state.track_window.current_track.linked_from;
        if (lastState && lastState.shuffle !== state.shuffle) waiting.release(); // Spotify's order is a new one
        lastState = state;
        lastSong = {
          uri: t.uri, asked: (linked && linked.uri) || t.uri, context: t.contextUri,
          position: state.position || 0, duration: state.duration || 0, playing: !state.paused,
          loop: state.repeat_mode === 2
        };
        lost = null;
        if (!state.paused) needsTap = false;
        const fresh = freshPending && (!history.length || history[history.length - 1].uri !== t.uri);
        if (fresh) {
          freshUri = t.uri;
          freshPending = false;
        }
        history = IrisContext.remember(history, t, fresh);
        waiting.onSong({ ...lastSong }, document.hidden);
      }
      if (state && onStateChangeCallback) onStateChangeCallback(state);
    });

    player.connect();
  }

  // ---- Web API request helper with basic error visibility + retry ----
  async function apiRequest(url, options = {}, retriesLeft = 1, authRetried = false) {
    if (!accessToken) await getToken();

    let res;
    try {
      res = await fetch(url, {
        ...options,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          ...(options.headers || {})
        }
      });
    } catch (err) {
      log(`Network error calling ${options.method || 'GET'} ${url}: ${err.message}`, 'error');
      throw err;
    }

    if (!res.ok && res.status !== 204) {
      const bodyText = await res.text().catch(() => '');
      res.irisBody = bodyText; // it can be read only once
      log(`${options.method || 'GET'} ${url} -> ${res.status} ${bodyText}`.slice(0, 300), 'warn');

      // B9 (v6): the cached token expires after ~1 h. On 401, fetch a fresh one from the
      // backend (which refreshes it) and retry once, instead of failing until reload.
      if (res.status === 401 && !authRetried) {
        const previous = accessToken;
        try {
          accessToken = null;
          await getToken();
          log('Access token refreshed after 401 — retrying');
          return apiRequest(url, options, retriesLeft, true);
        } catch (err) {
          accessToken = previous; // keep v5 behaviour: hand back the 401 response, don't start throwing
          log(`Token refresh after 401 failed: ${err.message}`, 'warn');
        }
      }

      if ((res.status === 429 || res.status >= 500) && retriesLeft > 0) {
        await sleep(400);
        return apiRequest(url, options, retriesLeft - 1);
      }
    }

    return res;
  }

  // ---- Device activation (fixes "device not showing" / race conditions) ----
  // The ready event and a play both ask for it; one round of attempts serves both.
  function transferPlaybackHere() {
    if (!transferring || transferring.id !== deviceId) {
      const mine = transferring = { id: deviceId };
      mine.done = tryTransfer().finally(() => { if (transferring === mine) transferring = null; });
    }
    return transferring.done;
  }

  async function tryTransfer(retriesLeft = 3, delay = 400, id = deviceId) {
    if (!deviceId || id !== deviceId) return false; // the player was replaced

    try {
      const res = await apiRequest('https://api.spotify.com/v1/me/player', {
        method: 'PUT',
        body: JSON.stringify({ device_ids: [deviceId], play: false })
      });

      if (res.ok || res.status === 204) {
        deviceActivated = true;
        log('Playback transferred to Iris Web Player');
        return true;
      }

      throw new Error(`transfer returned status ${res.status}`);
    } catch (err) {
      log(`Playback transfer attempt failed: ${err.message}`, 'warn');
      if (retriesLeft > 0) {
        await sleep(delay);
        return tryTransfer(retriesLeft - 1, delay * 2, id);
      }
      log('Giving up on playback transfer after 3 attempts — will still try to play', 'error');
      return false;
    }
  }

  async function ensureActiveDevice() {
    if (reviving) await reviving;
    else if (stranded) await reviveDevice();
    if (!deviceId) {
      log('No Iris Web Player device yet — is the SDK connected?', 'warn');
      return false;
    }
    if (deviceActivated) return true;
    return transferPlaybackHere();
  }

  // Spotify said it does not know this device (404): the phone had put the page to sleep, and Spotify
  // dropped the player. connect() on it again changes nothing. Nor did a new Spotify.Player alone: all
  // players of a page talk through one hidden Spotify frame, made when the SDK script runs. In the old
  // frame the new player said "ready" and got 404 for every play (iPhone log, 2026-12-24, 10:06 PM).
  // So load the SDK anew, which makes a new frame, as a reload of the page would.
  // -> true when there is a player that Spotify knows. Callers at the same time share one attempt.
  function reviveDevice() {
    if (!reviving) reviving = replacePlayer().finally(() => { reviving = null; });
    return reviving;
  }

  async function replacePlayer() {
    if (!player && !stranded) return false;
    const oldId = deviceId;
    log(`Spotify lost the Iris player (device ${oldId}) — making a new one`, 'warn');
    player = null; // its late events and answers no longer count
    removeFrame();
    deviceId = null;
    deviceActivated = false;
    needsTap = false;
    lost = lastSong;
    if (lost) lost.playing = false;
    // The page still shows the old player's last word; a player that died while playing sent no pause.
    if (lastState && !lastState.paused && onStateChangeCallback) {
      lastState = { ...lastState, paused: true, position: lost.position };
      onStateChangeCallback(lastState);
    }
    stranded = !(await newFrame() && await newPlayerKnown());
    if (stranded) {
      log('Spotify does not know the new player either — the page needs a reload', 'error');
      removeFrame(); // or this one could still turn up in Spotify and play where Iris can't stop it
      player = null;
      deviceId = null;
    }
    return !stranded;
  }

  // Ends its player too: the sound and the connection to Spotify live in there.
  function removeFrame() {
    document.querySelectorAll('iframe[src*="sdk.scdn.co"]').forEach((f) => f.remove());
  }

  // Loads the SDK script once more. -> true when it is ready to make players
  async function newFrame() {
    try {
      await getToken(); // the new player asks for one; a sleeping server can take a minute to give it
    } catch (err) {
      log(`No Spotify token for a new player: ${err.message}`, 'error');
      return false;
    }
    const old = document.querySelector('script[src*="sdk.scdn.co"]');
    const script = document.createElement('script');
    script.src = old.src;
    const loaded = new Promise((resolve) => {
      window.onSpotifyWebPlaybackSDKReady = () => resolve(true);
      script.onerror = () => resolve(false);
      setTimeout(resolve, 10000, false);
    });
    old.replaceWith(script);
    return loaded;
  }

  // "ready" is the SDK's word only, so ask Spotify too.
  async function newPlayerKnown() {
    makePlayer();
    for (let i = 0; i < 100 && !deviceId; i++) await sleep(100);
    if (!deviceId) return false;
    for (let i = 0; i < 6; i++) { // it can take Spotify a moment
      if (await deviceListed()) return true;
      await sleep(700);
    }
    return false;
  }

  // Is this device in Spotify's own list? -> true, false, or null when Spotify gave no list
  async function deviceListed() {
    if (!deviceId) return null;
    try {
      const res = await apiRequest('https://api.spotify.com/v1/me/player/devices');
      const { devices } = await res.json();
      return Array.isArray(devices) ? devices.some((d) => d.id === deviceId) : null;
    } catch (err) {
      return null;
    }
  }
  const deviceGone = async () => (await deviceListed()) === false;

  // Back after a while: find out now, not at the next command, which would have to wait for it.
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (!player || !deviceId || !hiddenAt || Date.now() - hiddenAt < AWAY_MS) return;
    const id = deviceId;
    const asked = wanted;
    const idle = async () => { // never cut off music, or a play that is already dealing with this
      const now = await readState();
      return !reviving && id === deviceId && asked === wanted && !(now && now.state && !now.state.paused);
    };
    if (!(await idle()) || !(await deviceGone())) return;
    await sleep(1500); // the SDK may be reconnecting by itself
    if ((await deviceGone()) && (await idle())) await reviveDevice();
  });

  // State events come only on changes, so count the playing time in between. Timers stand still while
  // the page sleeps, and the cap keeps that gap out.
  let tickAt = Date.now();
  setInterval(() => {
    const now = Date.now();
    if (lastSong && lastSong.playing) {
      const at = lastSong.position + Math.min(now - tickAt, 65000);
      lastSong.position = lastSong.duration ? Math.min(at, Math.max(0, lastSong.duration - 1000)) : at;
    }
    tickAt = now;
    if (lastSong) waiting.progress(lastSong.position, document.hidden);
  }, 5000);

  // The song from before the player was replaced: a new player has nothing to resume.
  async function playLost() {
    const song = lost;
    const mine = ++wanted;
    await ensureActiveDevice();
    if (mine !== wanted) return null;
    if (!deviceId) return false;
    const send = (body) => apiRequest(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
      method: 'PUT',
      body: JSON.stringify({ ...body, position_ms: song.position })
    });
    const inQueue = queue && [song.uri, song.asked].find((u) => queue.includes(u));
    const body = inQueue ? { uris: queue, offset: { uri: inQueue } }
      : song.context ? { context_uri: song.context, offset: { uri: song.uri } } : { uris: [song.uri] };
    let res = await sendPlay(() => send(body), mine);
    if (!res) return null;
    if (!deviceId) return false; // no new player either
    if (!res.ok && song.context) res = await send({ uris: [song.uri] }); // an artist takes no offset
    log(res.ok ? `Resumed ${song.uri} on the new player` : `Resume on the new player failed (status ${res.status})`, res.ok ? 'info' : 'error');
    if (res.ok) lost = null;
    return res.ok;
  }

  // Other 404s exist (an album that is gone): those must not cost a working player.
  const isLost = (res) => res.status === 404 && /device not found/i.test(res.irisBody || '');

  // Sends a play request; on a lost device, once more on a new player.
  // -> the response, or null when the user has asked for something else meanwhile
  async function sendPlay(attempt, mine) {
    let res = mine === wanted ? await attempt() : null;
    if (res && isLost(res)) {
      if (!(await deviceGone())) { // perhaps too new for Spotify, right after the page loaded
        await sleep(700);
        res = mine === wanted ? await attempt() : null;
      }
      if (res && isLost(res) && (await reviveDevice())) {
        await ensureActiveDevice(); // Spotify can need a moment to know the new one
        res = mine === wanted ? await attempt() : null;
      }
    }
    if (mine !== wanted) return null;
    if (res && (res.ok || res.status === 202)) lost = null; // "resume" now means the new song
    return res;
  }

  // Song search/matching moved to the backend (POST /api/resolve, backend/music/*):
  // it needs a confidence gate, caching, an optional LLM step (API key can't live
  // in the browser) and offline tests. This controller now only does playback.

  // ---- Playback control ----
  // contextUri (the track's album): playing a bare `uris: [uri]` queue left
  // nothing after the song, so "Akon next" had nowhere to go and looked broken.
  // With the album as context, next/previous always have somewhere to move.
  // -> true, false, or null when a newer play or pause took over
  async function playTrack(uri, contextUri) {
    const mine = ++wanted;
    await ensureActiveDevice();
    if (!deviceId) {
      log('Cannot play — no active Iris Web Player device', 'error');
      return false;
    }

    freshPending = true;
    const bodyFor = (withContext) =>
      withContext
        ? { context_uri: contextUri, offset: { uri }, position_ms: 0 }
        : { uris: [uri], position_ms: 0 };
    const attemptPlay = (withContext) =>
      apiRequest(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
        method: 'PUT',
        body: JSON.stringify(bodyFor(withContext))
      });
    const good = (r) => r.ok || r.status === 204 || r.status === 202;

    let useContext = !!contextUri;
    queue = null;
    const bringBack = waiting.release();
    let res = await sendPlay(() => attemptPlay(useContext), mine);
    if (!res) return null;
    if (!deviceId) { bringBack(); return false; } // no new player either
    if (!good(res) && useContext) {
      // Offset can fail for relinked tracks; the bare URI always works.
      log(`Play with album context failed (status ${res.status}) — retrying without context`, 'warn');
      useContext = false;
      res = await attemptPlay(false);
    }
    if (!good(res)) {
      log(`Play failed (status ${res.status}) — retrying once`, 'warn');
      await sleep(500);
      res = await attemptPlay(false);
    }

    const ok = good(res);
    log(ok ? `Playing ${uri}` : `Play failed after retry (status ${res.status})`, ok ? 'info' : 'error');
    if (!ok) bringBack(); // the old music goes on
    return ok;
  }

  // Phase 2: play a whole artist / album / playlist (context uri from /api/collection).
  async function playContext(contextUri) {
    const mine = ++wanted;
    await ensureActiveDevice();
    if (!deviceId) {
      log('Cannot play — no active Iris Web Player device', 'error');
      return false;
    }
    freshPending = true;
    const attempt = () =>
      apiRequest(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
        method: 'PUT',
        body: JSON.stringify({ context_uri: contextUri })
      });
    queue = null;
    const bringBack = waiting.release();
    let res = await sendPlay(attempt, mine);
    if (!res) return null;
    if (!deviceId) { bringBack(); return false; } // no new player either
    if (!(res.ok || res.status === 204 || res.status === 202)) {
      log(`Play context failed (status ${res.status}) — retrying once`, 'warn');
      await sleep(500);
      res = await attempt();
    }
    const ok = res.ok || res.status === 204 || res.status === 202;
    log(ok ? `Playing ${contextUri}` : `Play context failed after retry (status ${res.status})`, ok ? 'info' : 'error');
    if (!ok) bringBack(); // the old music goes on
    return ok;
  }

  // Phase 5: a discovery queue. A list of uris (no context) so next/previous walk it.
  async function playUris(uris) {
    const mine = ++wanted;
    await ensureActiveDevice();
    if (!deviceId || !uris || !uris.length) return false;
    freshPending = true;
    const attempt = () =>
      apiRequest(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
        method: 'PUT',
        body: JSON.stringify({ uris: uris.slice(0, 50), position_ms: 0 })
      });
    queue = uris.slice(0, 50);
    const bringBack = waiting.release();
    let res = await sendPlay(attempt, mine);
    if (!res) return null;
    if (!deviceId) { bringBack(); return false; } // no new player either
    if (!(res.ok || res.status === 204 || res.status === 202)) {
      log(`Play queue failed (status ${res.status}) — retrying once`, 'warn');
      await sleep(500);
      res = await attempt();
    }
    const ok = res.ok || res.status === 204 || res.status === 202;
    log(ok ? `Playing a queue of ${uris.length} songs` : `Play queue failed after retry (status ${res.status})`, ok ? 'info' : 'error');
    if (!ok) bringBack(); // the old music goes on
    return ok;
  }

  // Move to a point in the current song (the progress bar). SDK first: it acts on this exact device.
  async function seek(ms) {
    const position = Math.max(0, Math.round(ms));
    if (player) {
      try {
        await player.seek(position);
        log(`Moved to ${Math.round(position / 1000)} s via SDK`);
        return true;
      } catch (err) {
        log(`SDK seek() failed, falling back to Web API: ${err.message}`, 'warn');
      }
    }
    await ensureActiveDevice();
    if (!deviceId) return false;
    const res = await apiRequest(`https://api.spotify.com/v1/me/player/seek?position_ms=${position}&device_id=${deviceId}`, {
      method: 'PUT'
    });
    return res.ok || res.status === 204;
  }

  // Phase 2: "restart" / "ye gaana dobara".
  const restart = () => seek(0);

  async function pause() {
    wanted++;
    needsTap = false;
    if (reviving) return null; // nothing plays yet, and what waits for the new player now won't
    if (stranded) return false; // a pause is no reason to make a player
    if (player) {
      try {
        await player.pause();
        log('Paused via SDK');
        return true;
      } catch (err) {
        log(`SDK pause() failed, falling back to Web API: ${err.message}`, 'warn');
      }
    }
    await ensureActiveDevice();
    if (!deviceId) return false;
    const res = await apiRequest(`https://api.spotify.com/v1/me/player/pause?device_id=${deviceId}`, {
      method: 'PUT'
    });
    return res.ok || res.status === 204;
  }

  async function isPlaying(ms) {
    for (const end = Date.now() + ms; ; await sleep(100)) {
      const s = await readState();
      if (s && s.state && !s.state.paused) return true;
      if (Date.now() > end) return false;
    }
  }

  async function resume() {
    const before = wanted;
    const ready = !(reviving || stranded) || (await reviveDevice());
    if (before !== wanted) return null; // a pause or a song came meanwhile
    if (!ready) return false;
    if (lost && deviceId) return playLost();
    if (player) {
      try {
        needsTap = false;
        await player.resume();
        // The SDK says yes on a player that Spotify has dropped too, so look.
        const asked = wanted;
        const going = await isPlaying(700);
        if (!going && asked === wanted && (await deviceGone())) {
          if (!(await reviveDevice())) return false;
          return asked === wanted ? (lost ? playLost() : true) : null;
        }
        log('Resumed via SDK');
        return true;
      } catch (err) {
        log(`SDK resume() failed, falling back to Web API: ${err.message}`, 'warn');
      }
    }
    await ensureActiveDevice();
    if (!deviceId) return false;
    const res = await apiRequest(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
      method: 'PUT'
    });
    return res.ok || res.status === 204;
  }

  // --- Fix: "Akon next" incorrectly affecting playback / not skipping ---
  // Previously this only hit the Web API `next` endpoint scoped by
  // ?device_id=. If that device wasn't the Connect-API "active" device yet
  // (see transferPlaybackHere above), the call could silently no-op or
  // land on the wrong device. player.nextTrack() talks directly to THIS
  // SDK instance, so it can't be misrouted to another device.
  let skipping = null;
  async function nextTrack() {
    if (!waiting.size() && !skipping) {
      const last = waiting.tail();
      if (last) waiting.release();
      if (last && lastSong && lastSong.loop) { // playBehind starts `last` near its end, and it would repeat for ever
        await setRepeat('context'); // what Spotify's own apps do when you skip a repeating song
        await until(() => !lastSong.loop, 1500);
      }
      return (last && (await playBehind(last, wanted))) || skip();
    }
    // One at a time: two quick skips must pass two waiting songs, not the same one twice.
    const mine = wanted;
    const turn = (skipping || Promise.resolve()).then(() => skipToWaiting(mine));
    const held = skipping = turn.catch(() => {}).then(() => { if (skipping === held) skipping = null; });
    return turn;
  }

  async function skipToWaiting(mine) {
    const first = waiting.items()[0];
    const twice = first && !first.sent && (await nextInPlayer(first.uri)); // the album has it next as well
    const uri = (await waiting.handOver()) && waiting.sent() ? waiting.sent().uri : null;
    if (uri && twice) await sleep(700); // so the look below can't tell: or the album's copy plays, then this one
    // Spotify doesn't promise that calls take effect in order, so look before skipping.
    if (uri && !(await until(() => nextInPlayer(uri), 2000))) log('The player does not show the queued song yet — skipping anyway', 'warn');
    if (mine !== wanted) return null; // a pause or another play came meanwhile
    const ok = await skip();
    if (uri && ok) await until(() => !waiting.sent() || waiting.sent().uri !== uri, 1500);
    return ok;
  }

  async function until(check, ms) {
    for (const end = Date.now() + ms; ; await sleep(100)) {
      if (await check()) return true;
      if (Date.now() > end) return false;
    }
  }

  async function nextInPlayer(uri) {
    const now = await readState();
    const next = now && now.state && now.state.track_window.next_tracks;
    return (next || []).some((t) => t.uri === uri || (t.linked_from && t.linked_from.uri === uri));
  }

  // -> true when Spotify took it. No retry: a request that did arrive would queue the song twice.
  async function sendToQueue(uri) {
    await ensureActiveDevice();
    if (!deviceId) return false;
    const res = await apiRequest(`https://api.spotify.com/v1/me/player/queue?uri=${encodeURIComponent(uri)}&device_id=${deviceId}`, { method: 'POST' }, 0);
    log(res.ok ? `Queued on Spotify: ${uri}` : `Spotify did not queue ${uri} (status ${res.status})`, res.ok ? 'info' : 'warn');
    return res.ok;
  }

  // What Spotify itself will play next. -> its tracks, or null when it didn't say
  async function spotifyQueue() {
    try {
      const res = await apiRequest('https://api.spotify.com/v1/me/player/queue', {}, 0);
      const { queue: list } = res.ok ? await res.json() : {};
      return Array.isArray(list) ? list.filter(Boolean) : null;
    } catch (err) {
      return null;
    }
  }

  // For the "Up next" list: what follows the waiting songs. -> tracks, or null when Spotify didn't say
  async function comingUp() {
    if (!lastSong || lost) return [];
    const list = await spotifyQueue();
    const first = waiting.sent();
    if (!list) return null;
    // Spotify tells 20 songs. Where it can't be sent to one of them, half are kept back for playBehind.
    const max = originOf() ? 20 : 10;
    coming = IrisQueue.after(list, first && first.uri, lastSong.uri).filter((t) => !waiting.isTaken(t.uri)).slice(0, max).map((t) => {
      const images = ((t.album && t.album.images) || []).slice().sort((a, b) => (a.width || 0) - (b.width || 0));
      return { uri: t.uri, name: t.name, artists: (t.artists || []).map((a) => a.name), art: (images[0] || {}).url || null, duration: t.duration_ms || 0 };
    });
    return coming;
  }

  // The play request that the current music came from, if a song in it can be asked for: an artist takes no offset.
  function originOf() {
    if (queue) return { uris: queue };
    return lastSong && /:(album|playlist):/.test(lastSong.context || '') ? { context_uri: lastSong.context } : null;
  }

  // An "After that" song has no id until the list is Iris's own: then its uri names it.
  function ownItem(key, after) {
    if ((after || typeof key === 'string') && !waiting.items().some((x) => x.after)) {
      // The list on screen can be a moment old: what plays now, and what came before it, is no longer to come.
      const now = lastSong ? coming.findIndex((t) => t.uri === lastSong.uri || t.uri === lastSong.asked) : -1;
      const rest = coming.slice(now + 1);
      takenFrom = { body: originOf(), uris: rest.map((t) => t.uri) };
      waiting.take(rest);
    }
    if (typeof key !== 'string') return key;
    return (waiting.items().find((x) => x.after && x.uri === key) || {}).id;
  }
  // -> the song's id in the list now, or false
  function queueMove(key, to, after) {
    const id = ownItem(key, after);
    return waiting.move(id, to, after) && id;
  }
  const queueRemove = (key) => waiting.remove(ownItem(key));

  // Iris played the "After that" songs in the user's order, and Spotify would now play them again.
  // Starting the last one just before its end makes Spotify go on with what follows it.
  async function playBehind(last, mine) {
    if (!takenFrom || !deviceId) return false;
    const { body, uris } = takenFrom;
    const send = (what) => sendPlay(() => apiRequest(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
      method: 'PUT',
      body: JSON.stringify(what)
    }, 0), mine);
    let res = null;
    if (body && last.duration && (!body.uris || body.uris.includes(last.uri))) {
      res = await send({ ...body, offset: { uri: last.uri }, position_ms: Math.max(0, last.duration - 500) });
    }
    if (!(res && res.ok) && mine === wanted) {
      // An artist, or songs Spotify chose itself after an album: play the ones it lists behind these.
      const rest = [...new Set(((await spotifyQueue()) || []).map((t) => t.uri))].filter((u) => u && !uris.includes(u) && (!lastSong || u !== lastSong.uri));
      if (rest.length) {
        res = await send({ uris: rest, position_ms: 0 });
        if (res && res.ok) queue = rest;
      }
    }
    log(res && res.ok ? `Went on after ${last.uri}` : `Could not go on after ${last.uri}`, res && res.ok ? 'info' : 'warn');
    return !!(res && res.ok);
  }

  async function skip() {
    log('Next track requested');
    if (player) {
      try {
        await player.nextTrack();
        log('Skipped to next track via SDK');
        return true;
      } catch (err) {
        log(`SDK nextTrack() failed, falling back to Web API: ${err.message}`, 'warn');
      }
    }
    await ensureActiveDevice();
    if (!deviceId) return false;
    const res = await apiRequest(`https://api.spotify.com/v1/me/player/next?device_id=${deviceId}`, {
      method: 'POST'
    });
    const ok = res.ok || res.status === 204;
    log(ok ? 'Skipped to next track via Web API' : `Next failed (status ${res.status})`, ok ? 'info' : 'error');
    return ok;
  }

  // The button and the arrow key, as in Spotify's apps: a press starts the song again, and a second
  // one (or a press in the first seconds) goes back. The SDK's previousTrack() never restarts.
  const RESTART_MS = 3000;
  let restarted = null; // { uri, at }: the player can still tell the old position just after a restart
  function previousTrack() {
    return inTurn(async () => {
      const { state } = (await readState()) || {};
      const uri = state && state.track_window.current_track && state.track_window.current_track.uri;
      const again = restarted && restarted.uri === uri && Date.now() - restarted.at < RESTART_MS;
      if (!uri || again || state.position <= RESTART_MS) return goBack();
      restarted = { uri, at: Date.now() };
      return restart();
    });
  }

  // One at a time: a quick press must see the song that the press before it brought.
  let turns = Promise.resolve();
  let leaving = null;
  function inTurn(step) {
    const turn = turns.then(() => { leaving = null; return step(); });
    // A player that Spotify has dropped may never answer; that must not block the button for ever.
    turns = Promise.race([turn.catch(() => {}), sleep(5000)]).then(() => until(() => !leaving || !lastSong || lastSong.uri !== leaving, 1500));
    return turn;
  }

  // To the song that played before this one. "Iris, previous" comes here directly: by the time
  // it is said twice, the first seconds are over, and "restart" has its own words.
  async function goBack() {
    restarted = null;
    const { state } = (await readState()) || {};
    const now = window.IrisContext && IrisContext.trackFromState(state);
    if (now) {
      leaving = now.uri;
      const back = IrisContext.backTarget(history, now.uri);
      const theirs = (state.track_window.previous_tracks || []).slice(-1)[0];
      if (back && !(theirs && theirs.uri === back.uri)) {
        // Spotify would go to another song: it can't leave a new context, and from a queued song it
        // goes to the album's. A queued song's way back is the queue too, so the album stays.
        if (now.uri !== freshUri) {
          const id = waiting.add(back, true);
          if (waiting.items()[0].id === id && (await waiting.handOver())) {
            log(`Back to the song before: ${back.name || back.uri}`);
            return nextTrack();
          }
          waiting.remove(id); // Spotify already has another song waiting, or did not take this one
        }
        history = history.slice(0, -2); // the target is added again when it plays
        log(`Back to the song before the last play: ${back.name || back.uri}`);
        return playTrack(back.uri, back.albumUri);
      }
    }
    if (player) {
      try {
        await player.previousTrack();
        log('Went to previous track via SDK');
        return true;
      } catch (err) {
        log(`SDK previousTrack() failed, falling back to Web API: ${err.message}`, 'warn');
      }
    }
    await ensureActiveDevice();
    if (!deviceId) return false;
    const res = await apiRequest(`https://api.spotify.com/v1/me/player/previous?device_id=${deviceId}`, {
      method: 'POST'
    });
    return res.ok || res.status === 204;
  }

  // opts.quiet (v6, additive): skip the "Volume set to" log line, which polish.js turns into a
  // toast. Used only by the automatic wake-word duck, so it doesn't toast on every "Iris".
  async function setVolume(percent, opts) {
    const clamped = Math.max(0, Math.min(100, percent));
    const quiet = !!(opts && opts.quiet);
    if (!quiet) lastVolume = clamped; // for a replacement player

    if (player) {
      try {
        await player.setVolume(clamped / 100);
        if (!quiet) log(`Volume set to ${clamped}% via SDK`);
        return true;
      } catch (err) {
        log(`SDK setVolume() failed, falling back to Web API: ${err.message}`, 'warn');
      }
    }
    await ensureActiveDevice();
    if (!deviceId) return false;
    const res = await apiRequest(
      `https://api.spotify.com/v1/me/player/volume?volume_percent=${clamped}&device_id=${deviceId}`,
      { method: 'PUT' }
    );
    return res.ok || res.status === 204;
  }

  // Current SDK volume (0-100) so "volume up" is relative to the real level,
  // not a local guess that drifts when volume is changed elsewhere.
  async function getVolume() {
    if (player) {
      try {
        const v = await player.getVolume();
        if (typeof v === 'number') return Math.round(v * 100);
      } catch (err) {
        log(`SDK getVolume() failed: ${err.message}`, 'warn');
      }
    }
    return null;
  }

  // ---- Phase 3: shuffle / repeat (the SDK has no methods for these) ----
  // Web API scoped to this exact device with device_id, like the other fallbacks.
  async function setShuffle(on) {
    await ensureActiveDevice();
    if (!deviceId) return false;
    const res = await apiRequest(
      `https://api.spotify.com/v1/me/player/shuffle?state=${on ? 'true' : 'false'}&device_id=${deviceId}`,
      { method: 'PUT' }
    );
    const ok = res.ok || res.status === 204;
    log(ok ? `Shuffle ${on ? 'on' : 'off'} requested` : `Shuffle failed (status ${res.status})`, ok ? 'info' : 'error');
    return ok;
  }

  // mode: 'track' | 'context' | 'off'
  async function setRepeat(mode) {
    await ensureActiveDevice();
    if (!deviceId) return false;
    const res = await apiRequest(
      `https://api.spotify.com/v1/me/player/repeat?state=${mode}&device_id=${deviceId}`,
      { method: 'PUT' }
    );
    const ok = res.ok || res.status === 204;
    log(ok ? `Repeat ${mode} requested` : `Repeat failed (status ${res.status})`, ok ? 'info' : 'error');
    return ok;
  }

  // ---- Phase 3: verified control ----
  // A 204 only means Spotify accepted the request. Read the SDK's own state afterwards
  // and say "done" only when it matches; idempotent actions get one retry.
  async function readState() {
    if (!player) return null;
    const [state, v] = await Promise.race([
      Promise.all([
        player.getCurrentState ? player.getCurrentState().catch(() => null) : Promise.resolve(null),
        player.getVolume().catch(() => null)
      ]),
      sleep(1500).then(() => []) // a player whose frame is gone never answers
    ]);
    return { state: state || null, volume: typeof v === 'number' ? Math.round(v * 100) : null };
  }

  const ACTIONS = {
    pause: { run: () => pause(), retry: true },
    resume: { run: () => resume(), retry: true },
    // Not retried: a late state update would turn one skip into two.
    next: { run: () => nextTrack(), retry: false, timeoutMs: 3000 },
    previous: { run: () => inTurn(goBack), retry: false, timeoutMs: 3000 },
    restart: { run: () => restart(), retry: true },
    volume: { run: (v) => setVolume(v), retry: true },
    shuffle: { run: (on) => setShuffle(on), retry: true },
    repeat: { run: (mode) => setRepeat(mode), retry: true }
  };

  // -> { ok: request accepted, verified: true | false | null (no player state to check) }
  async function control(kind, arg) {
    const a = ACTIONS[kind];
    if (!a) throw new Error(`unknown control: ${kind}`);
    const V = window.IrisVerify;
    if (!V || (!player && !stranded)) {
      const ok = (await a.run(arg)) !== false;
      log(`Unverified: ${kind} (no player state to check)`, 'warn');
      return { ok, verified: null };
    }
    const before = await readState();
    const queued = kind === 'next' && waiting.items()[0];
    const check = V.expectation(kind, queued ? queued.uri : arg, before && before.state);
    const attempt = async () => {
      const done = await a.run(arg);
      if (done === null) return { ok: true, verified: null }; // something newer took over
      if (done === false) return { ok: false, verified: false };
      return { ok: true, verified: await V.waitFor(check, readState, { timeoutMs: a.timeoutMs || 2000 }) };
    };
    let r = await attempt();
    if (r.verified === false && a.retry && !stranded) { // stranded: it has just tried everything
      log(`Spotify hasn't confirmed ${kind} yet — retrying once`, 'warn');
      r = await attempt();
    }
    if (r.verified === null) return r;
    log(r.verified ? `Verified: ${kind}` : `Unverified: ${kind} (Spotify state doesn't match)`, r.verified ? 'info' : 'warn');
    return r;
  }

  // Phase 3: confirm a play request landed (play already retries the request itself).
  // again: sends the same request once more when nothing has happened.
  async function verifyPlaying(kind, uri, beforeState, again) {
    const V = window.IrisVerify;
    if (!V || !player) return null;
    const check = V.expectation(kind, uri, beforeState);
    const asked = wanted;
    let ok = await V.waitFor(check, readState, { timeoutMs: 4000 });
    if (asked !== wanted) return null; // paused, or another song asked for
    if (!ok && again) {
      // "Spotify accepted Mr. Rager, but it isn't playing yet" on an iPhone (real log, 2026-12-24).
      const now = await readState();
      const state = now && now.state;
      const t = state && state.track_window && state.track_window.current_track;
      log(`Not playing yet (player shows ${t ? `${t.name}${state.paused ? ', paused' : ''}` : 'nothing'}) — asking Spotify once more`, 'warn');
      deviceActivated = false; // so that playing first makes this player the active one again
      if (await again()) ok = await V.waitFor(check, readState, { timeoutMs: 4000 });
    }
    log(ok ? `Verified: playing ${uri}` : `Unverified: ${uri} not playing yet`, ok ? 'info' : 'warn');
    return ok;
  }

  async function currentState() {
    const s = await readState();
    return s ? s.state : null;
  }

  function getDeviceId() {
    return deviceId;
  }

  // Must run inside a user gesture (tap/keypress). Lets the SDK's media element play
  // in browsers with strict autoplay rules. Returns false if the player isn't built yet.
  // mayResume: a tap that is not on a player button, which does its own resume or pause.
  function activate(mayResume) {
    if (!player) return false;
    if (activated === player && !needsTap) return true;
    // A finger going down is no permission for sound yet; the same tap's touchend and click are.
    const ua = window.navigator.userActivation;
    if (ua && !ua.isActive) return false;
    try {
      if (typeof player.activateElement === 'function') player.activateElement();
      activated = player;
      if (needsTap && mayResume) {
        needsTap = false;
        player.resume(); // the song that the browser held back
      }
    } catch (err) {
      log(`activateElement failed: ${err.message}`, 'warn');
    }
    return true;
  }

  return {
    init,
    playTrack,
    playContext,
    playUris,
    seek,
    restart,
    pause,
    resume,
    nextTrack,
    previousTrack,
    setVolume,
    getVolume,
    getDeviceId,
    activate,
    isStranded: () => stranded,
    queueAdd: waiting.add,
    queueAddAll: waiting.addAll,
    queueRemove,
    queueClear: waiting.clear,
    queueMove,
    queueItems: waiting.items,
    comingUp,
    setShuffle,
    setRepeat,
    control,
    verifyPlaying,
    currentState
  };
})();
