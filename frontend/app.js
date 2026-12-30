
document.addEventListener('DOMContentLoaded', () => {
  const analytics = window.IrisAnalytics || {
    capture: function () {}
  };

  const environment = ["localhost", "127.0.0.1"].includes(location.hostname)
    ? "development"
    : "production";

  const authParams = new URLSearchParams(location.search);

  analytics.capture("app_opened", {
    app_version: "iris",
    environment,
    speech_locale: window.AKON_SPEECH_LANG || "en-IN"
  });

  if (authParams.get("logged_in") === "true") {
    analytics.capture("spotify_auth_succeeded", {
      auth_method: "spotify_oauth"
    });
  }

  const authError = authParams.get("error");

  if (authError) {
    analytics.capture("spotify_auth_failed", {
      error_code: ["access_denied", "not_invited"].includes(authError) ? authError : "oauth_failed"
    });

    // A failed sign-in used to return to the start page without a word.
    window.dispatchEvent(new CustomEvent('iris:login-failed', { detail: { cancelled: authError === 'access_denied', notInvited: authError === 'not_invited' } }));
  }

  if (authParams.has("logged_in") || authParams.has("error")) {
    history.replaceState({}, document.title, location.pathname);
  }

  const loginBtn = document.getElementById('loginBtn');
  const appDiv = document.getElementById('app');
  const micBtn = document.getElementById('micBtn');
  const listenBtn = document.getElementById('listenBtn');

  const listeningStatusEl = document.getElementById('listeningStatus');
  const lastCommandEl = document.getElementById('lastCommand');
  const nowPlayingEl = document.getElementById('nowPlaying');
  const playbackStatusEl = document.getElementById('playbackStatus');

  const debugToggle = document.getElementById('debugToggle');
  const debugLog = document.getElementById('debugLog');

  let currentVolume = 70;
  let volumeBeforeMute = 70;

  let pendingPlayback = null;
  let nowTrack = null; // Phase 2: current track from the SDK state (context references)
  let activeInputMode = "hands_free";

  function createCommandId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }

    return "cmd-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
  }

  function confidenceBucket(score) {
    if (typeof score !== "number") return "unknown";
    if (score < 0.65) return "low";
    if (score < 0.85) return "medium";
    return "high";
  }

  function commandCategory(type, queue) {
    if (queue) return "queue";

    const categories = {
      play_song: "song_request",
      select_option: "song_selection",
      reject: "reject",
      clear_queue: "queue",
      pause: "pause",
      resume: "resume",
      next: "next",
      previous: "previous",
      volume_up: "volume_up",
      volume_down: "volume_down",
      volume_set: "volume_set",
      mute: "mute",
      unmute: "unmute",
      restart: "restart",
      clarify: "clarify",
      shuffle_on: "shuffle",
      shuffle_off: "shuffle",
      repeat_track: "repeat",
      repeat_context: "repeat",
      repeat_off: "repeat",
      lyrics_on: "lyrics",
      lyrics_off: "lyrics"
    };

    return categories[type] || "other";
  }

  async function trackCommandAction(commandId, category, action) {
    let success = false;

    try {
      const result = await action();
      success = result !== false;
      return result;
    } finally {
      analytics.capture("command_action_completed", {
        command_id: commandId,
        command_category: category,
        success
      });
    }
  }

  loginBtn.addEventListener('click', () => {
    window.location.href = '/auth/login';
  });

  checkLoginStatus();

  function serverUi(state) {
    try {
      const note = document.getElementById('serverNote');
      if (note) note.classList.toggle('hidden', state !== 'waking');
      window.dispatchEvent(new CustomEvent('iris:server', { detail: { state } }));
    } catch (e) {}
  }

  async function checkLoginStatus(attempt = 0) {
    const retry = (window.IRIS_FLAGS || {}).coldStart !== false;

    try {
      const res = await fetch('/auth/status');

      if (retry && !res.ok) {
        throw new Error(`/auth/status returned ${res.status}`);
      }

      const data = await res.json();

      if (attempt > 0) serverUi('up');

      if (data.logged_in) {
        if (data.user && analytics.identify) analytics.identify(data.user);
        loginBtn.classList.add('hidden');
        appDiv.classList.remove('hidden');
        setupPlayer();
        setupVoice();
      }
    } catch (err) {
      if (retry && attempt < 7) {
        serverUi('waking');
        setTimeout(
          () => checkLoginStatus(attempt + 1),
          Math.min(1000 * Math.pow(2, attempt), 15000)
        );
        return;
      }

      if (retry) serverUi('down');
      console.error('Failed to check login status:', err);
    }
  }

  function setupPlayer() {
    SpotifyController.init(
      () => {
        listeningStatusEl.textContent = 'Player ready';

        analytics.capture("player_ready", {
          player_type: "web_playback_sdk"
        });
      },
      (state) => {
        const track = state.track_window && state.track_window.current_track;

        // Phase 2: remember what is playing so "play that again", "a song from this
        // album" and "more by this artist" act on it instead of searching for the words.
        if (track) nowTrack = IrisContext.trackFromState(state);

        nowPlayingEl.textContent = track
          ? `${track.name} — ${track.artists.map((a) => a.name).join(', ')}`
          : 'Nothing';

        playbackStatusEl.textContent = state.paused ? 'Paused' : 'Playing';

        if (
          track &&
          !state.paused &&
          pendingPlayback &&
          track.uri === pendingPlayback.uri &&
          Date.now() - pendingPlayback.startedAt < 20000
        ) {
          analytics.capture("playback_started", {
            command_id: pendingPlayback.commandId,
            time_to_playback_ms: Date.now() - pendingPlayback.startedAt
          });

          pendingPlayback = null;
        }

        try {
          window.dispatchEvent(new CustomEvent('akon:state', { detail: state }));
        } catch (e) {}
      }
    );
  }

  function setupVoice() {
    const voiceReady = VoiceControl.init(handleCommand);

    let voicePhase = 'off';
    let previousPhase = 'off';

    window.addEventListener('akon:phase', (e) => {
      const off = e.detail && e.detail.phase === 'off';
      const nextPhase = (e.detail && e.detail.phase) || 'idle';

      micBtn.textContent = off ? 'Turn on microphone' : 'Mute microphone';
      micBtn.setAttribute('aria-pressed', String(off));

      voicePhase = nextPhase;

      if (nextPhase === 'listening' && previousPhase !== 'listening') {
        analytics.capture("voice_session_started", {
          input_mode: activeInputMode,
          speech_locale: window.AKON_SPEECH_LANG || "en-IN"
        });
      }

      if (previousPhase === 'listening' && nextPhase !== 'listening') {
        analytics.capture("voice_session_ended", {
          end_reason: nextPhase
        });

        activeInputMode = "hands_free";
      }

      if (listenBtn) {
        const listening = voicePhase === 'listening';

        listenBtn.textContent = listening
          ? 'Listening… (tap to cancel)'
          : 'Start listening';

        listenBtn.setAttribute('aria-pressed', String(listening));
      }

      previousPhase = nextPhase;
    });

    window.addEventListener('iris:listen', () => {
      try {
        if (!voiceReady || typeof VoiceControl.listenNow !== 'function') return;

        activeInputMode = "tap_to_talk";

        if (voicePhase === 'listening') {
          VoiceControl.cancelListening();
        } else {
          VoiceControl.listenNow();
        }
      } catch (err) {
        dlog(`Start listening failed: ${err.message}`, 'warn');
      }
    });

    if (listenBtn) {
      listenBtn.addEventListener('click', (e) => {
        window.dispatchEvent(
          new CustomEvent('iris:listen', { detail: { source: 'button' } })
        );

        if (e.detail > 0) listenBtn.blur();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.key !== 'l' && e.key !== 'L')
      ) return;

      if (appDiv.classList.contains('hidden')) return;

      const tag = (e.target.tagName || '').toLowerCase();

      if (
        ['input', 'textarea', 'select', 'button', 'a'].includes(tag) ||
        e.target.isContentEditable
      ) return;

      e.preventDefault();

      window.dispatchEvent(
        new CustomEvent('iris:listen', { detail: { source: 'key' } })
      );
    });

    micBtn.addEventListener('click', () => {
      if (!voiceReady) return;

      if (VoiceControl.isEnabled()) {
        VoiceControl.stop();
      } else {
        VoiceControl.start(); // while an iPhone's microphone rests, this only says so
      }
    });

    if (voiceReady) VoiceControl.start();

    const onGesture = (e) => {
      // Stays on: a replaced player needs a tap of its own.
      SpotifyController.activate(e.type === 'click' && !(e.target.closest && e.target.closest('.transport')));

      if (
        (e.type === 'pointerdown' || e.type === 'keydown') && // once per tap
        voiceReady &&
        VoiceControl.isBlocked() &&
        e.target !== micBtn
      ) {
        VoiceControl.start();
      }
    };

    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    ['touchend', 'click'].forEach((n) => window.addEventListener(n, onGesture, true)); // iPhone: only these allow sound

    window.addEventListener('akon:autoplay-blocked', () => {
      if (window.showToast) {
        window.showToast(
          'The browser blocked sound. Tap anywhere on the page to allow it.',
          'warn',
          7000
        );
      }
    });
  }

  const dlog = (msg, level) =>
    window.AkonDebug && window.AkonDebug.log(msg, level);

  const who = (t) => `${t.name} — ${t.artists.join(', ')}`;

  let pending = {
    options: [],
    current: -1,
    expires: 0
  };

  // queue: 'add' | 'next' when the pick is for the queue; queued: the id of the song put there.
  function setPending(options, current = -1, queue = null) {
    pending = {
      options: options || [],
      current,
      queue,
      queued: null,
      expires: Date.now() + 60000
    };
  }

  function pendingOptions() {
    return Date.now() < pending.expires ? pending.options : [];
  }

  let commandSeq = 0;

  async function playResolved(track, seq, commandId) {
    if (seq !== commandSeq) return false;

    try {
      window.dispatchEvent(
        new CustomEvent('akon:match', {
          detail: {
            name: track.name,
            artist: track.artists.join(', '),
            score: track.score,
            art: track.art
          }
        })
      );
    } catch (e) {}

    pendingPlayback = {
      commandId,
      uri: track.uri,
      startedAt: Date.now()
    };

    analytics.capture("playback_attempted", {
      command_id: commandId,
      playback_method: "spotify_controller"
    });

    try {
      // Phase 3: remember what was playing, so a context play can be confirmed by change.
      const before = await SpotifyController.currentState().catch(() => null);
      // Phase 2: an artist / album / playlist option plays as a context.
      const play = () => (track.kind
        ? SpotifyController.playContext(track.uri)
        : SpotifyController.playTrack(track.uri, track.albumUri));
      const success = await play();
      if (success === null) { // a pause or another play came first
        if (pendingPlayback && pendingPlayback.commandId === commandId) pendingPlayback = null;
        return null;
      }

      // Phase 3: a 204 is not playback. Confirm against the player's own state.
      if (success) {
        const verified = await SpotifyController.verifyPlaying(track.kind ? 'play_context' : 'play_track', track.uri, before,
          () => (seq === commandSeq ? play() : false)); // not over a newer command
        if (verified === false && seq === commandSeq) {
          askUser(`Spotify accepted ${track.name}, but it isn't playing yet. Say it again if nothing starts.`, seq);
        }
      }

      if (!success) {
        // it failed without a word
        askUser(orReload(`Spotify couldn't start ${track.name}. Try again.`), seq);
        analytics.capture("playback_failed", {
          command_id: commandId,
          error_code: "play_request_failed",
          playback_method: "spotify_controller"
        });

        if (pendingPlayback && pendingPlayback.commandId === commandId) {
          pendingPlayback = null;
        }
      }

      return success;
    } catch (err) {
      analytics.capture("playback_failed", {
        command_id: commandId,
        error_code: "play_request_error",
        playback_method: "spotify_controller"
      });

      if (pendingPlayback && pendingPlayback.commandId === commandId) {
        pendingPlayback = null;
      }

      throw err;
    }
  }

  // "Add X to the queue" / "play X next". Changes nothing about the song that is playing.
  async function queueTrack(track, how, seq, commandId, alternatives = []) {
    if (track.kind) { askUser('I can only queue one song at a time. Which song?', seq, { kind: 'song', queue: how }); return; }
    const playing = await SpotifyController.currentState().catch(() => null);
    if (seq !== commandSeq) { // a newer command must not cancel it
      if (playing) SpotifyController.queueAdd(track, how === 'next');
      return;
    }
    if (!playing) { // nothing to wait for
      pending.queue = null;
      await playResolved(track, seq, commandId);
      return;
    }
    if (pending.queued) SpotifyController.queueRemove(pending.queued); // picked another one instead
    pending.queued = SpotifyController.queueAdd(track, how === 'next');
    dlog(`Queue: ${who(track)} (${how})`);
    analytics.capture("command_action_completed", { command_id: commandId, command_category: "queue", success: true });
    resolvedUi({
      action: 'queued',
      message: how === 'next' ? `${track.name} plays next.` : `Added ${track.name} to the queue.`,
      options: alternatives.length ? [track, ...alternatives] : [],
      alternatives
    });
  }

  // -> what Iris says about it
  function clearQueue() {
    const { removed, kept } = SpotifyController.queueClear();
    setPending([]); // else "no, not that one" would play the next match of a song that was queued
    dlog(`Queue: cleared, ${removed} removed${kept ? `, "${kept.name}" is with Spotify already` : ''}`);
    if (kept) return `${removed ? 'Cleared the rest. ' : ''}${kept.name} is already lined up on Spotify, so it plays next.`;
    return removed ? 'Cleared the queue.' : 'Your queue is already empty.';
  }
  window.addEventListener('iris:clearqueue', clearQueue);

  function resolvedUi(detail) {
    try {
      window.dispatchEvent(new CustomEvent('akon:resolved', { detail }));
    } catch (e) {}
  }

  // The server lost the Spotify sign-in (restart, or access revoked): "try again" can't help.
  const SIGNED_OUT = "You're signed out of Spotify. Reload the page and connect again.";
  // One Spotify limit covers everybody who uses this Iris.
  const BUSY = 'Spotify is getting too many requests from Iris. Try again in a while.';
  function httpError(name, res) {
    const say = res.status === 401 ? SIGNED_OUT : res.status === 429 ? BUSY : '';
    return Object.assign(new Error(`${name} returned ${res.status}`), { say });
  }

  async function resolveAndPlay(query, alternatives, implicit, seq, commandId, fromLlm, queue = null, maybeQueue = null) {
    nowPlayingEl.textContent = `Searching: ${query}...`;

    const searchStartedAt = Date.now();

    let result;

    try {
      const lookUp = async (body) => {
        const res = await fetch('/api/resolve', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(body)
        });

        if (!res.ok) {
          throw httpError('resolve', res);
        }

        return res.json();
      };

      // Two lookups: with "na hum tum" as another hearing of "kyon na hum tum", the wrong song won.
      const [full, plain] = await Promise.all([
        lookUp({
          query,
          alternatives,
          implicit,
          noReinterpret: !!fromLlm || !!queue // a command from the LLM would forget the queue
        }),
        maybeQueue ? lookUp({ query: maybeQueue, alternatives: [], noReinterpret: true }).catch(() => null) : null
      ]);

      result = full;
      const meant = maybeQueue && full.action !== 'reinterpret' ? IrisContext.kyonOrQueue(maybeQueue, full, plain) : 'play';
      if (meant === 'queue') {
        queue = 'add';
        result = plain;
        dlog(`Took "${query}" as "queue ${maybeQueue}"`);
      } else if (meant === 'ask') {
        // Not sure it was "queue": offer both readings, so that the music goes on.
        const seen = new Set();
        const options = [full, plain].flatMap((r) => (r ? [r.track, ...(r.alternatives || []), ...(r.options || [])] : []))
          .filter((t) => t && !seen.has(t.uri) && seen.add(t.uri)).slice(0, 3);
        if (options.length) {
          const list = options.map((o, i) => `${i + 1}) ${o.name} by ${o.artists.join(', ')}`).join(', ');
          result = { ...full, action: 'choose', options, message: `Did you mean: ${list}? Say "option one", "two" or "three".` };
        }
      }
    } catch (err) {
      analytics.capture("song_search_completed", {
        command_id: commandId,
        outcome: "error",
        latency_ms: Date.now() - searchStartedAt,
        confidence_bucket: "unknown",
        candidate_count: 0,
        used_llm_fallback: false
      });

      dlog(`Song lookup failed: ${err.message}`, 'error');

      if (seq !== commandSeq) return; // a newer command is on screen; don't replace it with this error
      if (err.say) { askUser(err.say, seq); return; }
      nowPlayingEl.textContent = 'Search failed — try again';

      resolvedUi({
        action: 'error',
        message: 'Search failed — try again'
      });

      return;
    }

    const candidateCount = result.action === "play"
      ? 1 + ((result.alternatives || []).length)
      : ((result.options || []).length);

    analytics.capture("song_search_completed", {
      command_id: commandId,
      outcome: ["play", "choose", "not_found", "reinterpret"].includes(result.action)
        ? result.action
        : "error",
      latency_ms: Date.now() - searchStartedAt,
      confidence_bucket: confidenceBucket(result.confidence),
      candidate_count: candidateCount,
      used_llm_fallback: result.source === "llm"
    });

    if (seq !== commandSeq) {
      // Songs queued in quick succession: the next one must not cancel this one.
      if (queue && result.action === 'play') SpotifyController.queueAdd(result.track, queue === 'next');
      else if (queue) dlog(`Not queued, because I wasn't sure which song: "${query}"`, 'error'); // also a toast
      return;
    }

    const top = (result.debug && result.debug.top) || [];

    dlog(
      `Resolve -> ${result.action} (${result.confidence}, ${result.source}, ${result.debug && result.debug.ms}ms) | ` +
      top.slice(0, 3).map((t) => `${t.track} = ${t.score}`).join(' | ')
    );
    // Phase 6: show which picks LRCLIB confirmed have the words, so a miss can be traced.
    if (result.debug && result.debug.lyric) {
      dlog(`Lyrics "${result.debug.lyric}"${result.debug.lyricFrom ? ` (from ${result.debug.lyricFrom})` : ''} -> ${(result.debug.lyrics || []).join(' | ') || 'not checked'}`);
    }

    // LLM step: the request wasn't a song ("skip this one and keep the playlist going").
    // The server's LLM gave a short command; run it through the normal rules path once.
    if (result.action === 'reinterpret') {
      dlog(`LLM read "${query}" as "${result.command}"`);
      await handleCommand(result.command, `${query} (understood as "${result.command}")`, [], true);
      return;
    }

    if (result.action === 'play' && queue) {
      setPending([result.track, ...result.alternatives], 0, queue);
      await queueTrack(result.track, queue, seq, commandId, result.alternatives);
      return;
    }

    if (result.action === 'play') {
      setPending([result.track, ...result.alternatives], 0);

      // Before playing: afterwards it replaced "isn't playing yet", or a newer command's result.
      resolvedUi({
        action: 'play',
        message: result.alternatives.length ? result.message : '',
        options: [result.track, ...result.alternatives],
        alternatives: result.alternatives
      });

      await playResolved(result.track, seq, commandId);

      return;
    }

    if (result.action === 'choose') {
      setPending(result.options, -1, queue);

      nowPlayingEl.textContent = result.message;
      dlog(result.message, 'warn');

      resolvedUi({
        action: 'choose',
        message: result.message,
        options: result.options || [],
        alternatives: [],
        queue
      });

      return;
    }

    setPending([]);

    nowPlayingEl.textContent = result.message || 'Song not found';

    dlog('Song not found', 'warn');

    resolvedUi({
      action: 'not_found',
      message: result.message,
      options: [],
      alternatives: []
    });
  }

  // ---------------------------------------------------------------- Phase 2: structured intents

  // A request that needs a question rather than a search ("woh movie wala gaana",
  // "play that again" with nothing played yet). Never turns the words into a search.
  // Phase 4: the question Iris is waiting on, so a bare reply ("Kesariya") is read as
  // its answer. Cleared by the next command, whatever it is.
  let awaiting = null;

  // "Try again" can't help when even a new player didn't get ready.
  const orReload = (message) => (SpotifyController.isStranded()
    ? 'Iris lost its connection to Spotify. Reload the page, then ask again.' : message);

  function askUser(message, seq, waitFor) {
    if (seq !== commandSeq) return;
    if (waitFor) awaiting = Object.assign({ at: Date.now() }, waitFor);
    dlog(`Clarify: ${message}`, 'warn');
    resolvedUi({ action: 'clarify', message, options: [], alternatives: [] });
  }

  async function resolveCollectionAndPlay(request, seq, commandId) {
    nowPlayingEl.textContent = `Searching: ${request.title || request.query || request.artist}...`;
    const startedAt = Date.now();
    let result;
    try {
      const res = await fetch('/api/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request)
      });
      if (!res.ok) throw httpError('collection', res);
      result = await res.json();
    } catch (err) {
      dlog(`${request.kind} lookup failed: ${err.message}`, 'error');
      if (seq !== commandSeq) return; // a newer command is on screen; don't replace it with this error
      if (err.say) { askUser(err.say, seq); return; }
      nowPlayingEl.textContent = 'Search failed — try again';
      resolvedUi({ action: 'error', message: 'Search failed — try again' });
      return;
    }

    // "play kesariya song": the server found it is a title, not a singer.
    if (result.action === 'title') {
      await resolveAndPlay(`${request.query} song`, [], false, seq, commandId);
      return;
    }

    analytics.capture("song_search_completed", {
      command_id: commandId,
      outcome: ["play", "choose", "not_found"].includes(result.action) ? result.action : "error",
      latency_ms: Date.now() - startedAt,
      confidence_bucket: confidenceBucket(result.confidence),
      candidate_count: (result.options || []).length,
      used_llm_fallback: false
    });

    if (seq !== commandSeq) return;
    dlog(`Collection (${request.kind}) -> ${result.action} (${result.confidence})`);

    if (result.action === 'play') {
      setPending(result.options, 0);
      resolvedUi({ action: 'play', message: result.message, options: result.options, alternatives: result.options.slice(1) });
      await playResolved(result.context, seq, commandId);
      return;
    }
    if (result.action === 'choose') {
      setPending(result.options);
      nowPlayingEl.textContent = result.message;
      resolvedUi({ action: 'choose', message: result.message, options: result.options, alternatives: [] });
      return;
    }
    setPending([]);
    nowPlayingEl.textContent = result.message;
    resolvedUi({ action: 'not_found', message: result.message, options: [], alternatives: [] });
  }

  // Phase 5: mood / genre / language / activity / "like X" -> a varied queue.
  let lastDiscovery = null;
  async function discoverAndPlay(request, seq, commandId) {
    nowPlayingEl.textContent = 'Finding songs...';
    let result;
    try {
      const res = await fetch('/api/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request)
      });
      if (!res.ok) throw httpError('discover', res);
      result = await res.json();
    } catch (err) {
      dlog(`Discovery failed: ${err.message}`, 'error');
      if (seq !== commandSeq) return; // a newer command is on screen; don't replace it with this error
      if (err.say) { askUser(err.say, seq); return; }
      nowPlayingEl.textContent = 'Search failed — try again';
      resolvedUi({ action: 'error', message: 'Search failed — try again' });
      return;
    }
    if (seq !== commandSeq) return;
    const d = result.debug || {};
    dlog(`Discover "${result.label}" -> ${result.action}, ${result.tracks.length} songs (playlists: ${(d.playlists || []).join(' | ') || 'none'}; seeds: ${(d.seeds || []).join(', ') || 'none'})`);
    if (result.action !== 'play') {
      nowPlayingEl.textContent = result.message;
      resolvedUi({ action: 'not_found', message: result.message, options: [], alternatives: [] });
      return;
    }
    lastDiscovery = request;
    setPending([]);
    const first = result.tracks[0];
    const before = await SpotifyController.currentState().catch(() => null);
    const ok = await trackCommandAction(commandId, 'discover', () => SpotifyController.playUris(result.tracks.map((t) => t.uri)));
    if (seq !== commandSeq) return;
    if (ok === null) return; // a pause or another play came first
    if (!ok) {
      askUser(orReload(`Spotify couldn't start the ${result.label} songs. Try again.`), seq);
      return;
    }
    resolvedUi({ action: 'play', message: result.message, options: [], alternatives: [] });
    const verified = await SpotifyController.verifyPlaying('play_track', first.uri, before);
    if (verified === false) askUser(`Spotify accepted the ${result.label} songs, but nothing is playing yet. Say it again if nothing starts.`, seq);
  }

  // Returns true when the intent was handled here; false sends it down the existing
  // track-search path (plain songs and lyrics until Phase 6).
  // Phase 4: the reference rules live in frontend/context.js (tested offline);
  // this only carries out the plan. Returns false when the normal search should run.
  async function handleStructured(intent, seq, commandId) {
    const opts = pendingOptions();
    const p = IrisContext.plan(intent, { now: nowTrack, options: opts, current: pending.current, discovery: lastDiscovery });
    switch (p.do) {
      case 'play': {
        const i = opts.indexOf(p.target);
        if (i >= 0) pending.current = i;
        if (i >= 0 && pending.queue) { await queueTrack(p.target, pending.queue, seq, commandId); return true; }
        await playResolved(p.target, seq, commandId);
        return true;
      }
      case 'collection':
        await resolveCollectionAndPlay(p.request, seq, commandId);
        return true;
      case 'discover':
        await discoverAndPlay(p.request, seq, commandId);
        return true;
      case 'resume':
        await runControl(commandId, 'resume', 'resume', undefined, seq);
        return true;
      case 'queue':
        setPending([p.target], 0, intent.queue);
        await queueTrack(p.target, intent.queue, seq, commandId);
        return true;
      case 'ask':
        askUser(p.message, seq, p.awaiting);
        return true;
      default:
        return false;
    }
  }

  const OPTION_WORDS = ['one', 'two', 'three'];

  window.addEventListener('iris:select', (e) => {
    try {
      const index = e.detail && e.detail.index;

      if (!OPTION_WORDS[index]) return;

      const option = `option ${OPTION_WORDS[index]}`;
      const cmd = e.detail.queue ? `add ${option} to the queue` : option;

      handleCommand(cmd, `${cmd} (tapped)`, []);
    } catch (err) {
      dlog(`Option tap failed: ${err.message}`, 'warn');
    }
  });

  // The search field in "Up next": a way into the queue without the voice.
  const post = async (name, body) => {
    const res = await fetch(`/api/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw Object.assign(httpError(name, res), { status: res.status });
    return res.json();
  };

  window.addEventListener('iris:find', async (e) => {
    const { text, done } = e.detail;
    try {
      const { results } = await post('search', { text });
      done(results, results.length ? '' : `Nothing found for \u201c${text}\u201d.`);
    } catch (err) {
      dlog(`Queue search failed: ${err.message}`, 'warn');
      done([], err.say || 'Search failed. Try again.');
    }
  });

  // A song or a playlist found in "Up next". `play`: a playlist, now. Else into the queue.
  window.addEventListener('iris:enqueue', async (e) => {
    const { track, play, done } = e.detail;
    // With nothing playing it would wait for ever, so it plays, as it does by voice.
    if (play || !(await SpotifyController.currentState().catch(() => null))) {
      done(`Playing ${track.name}.`);
      setPending([track], 0); // else "no, not that one" would mean an older request
      try {
        await playResolved(track, ++commandSeq, createCommandId());
      } catch (err) {
        dlog(`Playing from "Up next" failed: ${err.message}`, 'warn');
        done('That didn\u2019t work. Try again.');
      }
      return;
    }
    if (track.kind !== 'playlist') {
      SpotifyController.queueAdd(track, false);
      dlog(`Queue: ${who(track)} (tapped)`);
      done(`Added ${track.name}.`);
      return;
    }
    try {
      const { tracks } = await post('playlist-songs', { id: track.id });
      if (tracks.length) SpotifyController.queueAddAll(tracks);
      dlog(`Queue: ${tracks.length} songs of ${track.name} (tapped)`);
      done(tracks.length ? `Added ${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'} from ${track.name}.` : `${track.name} has no songs that Iris can queue.`);
    } catch (err) {
      dlog(`Playlist for the queue failed: ${err.message}`, 'warn');
      done(err.status === 404 ? `Spotify doesn\u2019t let Iris read the songs of ${track.name}. You can still play it.` : err.say || 'That didn\u2019t work. Try again.');
    }
  });

  async function changeVolume(delta) {
    const current = await SpotifyController.getVolume();

    if (current !== null) currentVolume = current;

    currentVolume = Math.max(0, Math.min(100, currentVolume + delta));

    return currentVolume;
  }

  // Phase 3: every control goes through SpotifyController.control, which reads the
  // player's own state afterwards. Iris only stays quiet when Spotify confirms it.
  const CONTROL_WORDS = {
    pause: 'pause', resume: 'resume', next: 'skip to the next song', previous: 'go back a song',
    restart: 'restart the song', volume: 'change the volume', shuffle: 'change shuffle', repeat: 'change repeat'
  };
  async function runControl(commandId, category, kind, arg, seq) {
    if (kind === 'volume' && window.IRIS_IOS) {
      askUser('Only the side buttons can change the volume on this device.', seq); // Apple's rule for web pages
      return null;
    }
    let outcome = null;
    await trackCommandAction(commandId, category, async () => {
      outcome = await SpotifyController.control(kind, arg);
      return outcome.ok && outcome.verified !== false;
    });
    if (outcome && outcome.verified === false) {
      askUser(orReload(`I asked Spotify to ${CONTROL_WORDS[kind]}, but the player doesn't show it. Try again?`), seq);
    }
    return outcome;
  }

  async function handleCommand(command, fullTranscript, altCommands = [], fromLlm = false) {
    lastCommandEl.textContent = fullTranscript;

    const seq = ++commandSeq;
    const commandId = createCommandId();

    // Phase 4: a bare reply to Iris's last question is read as its answer.
    const heard = AkonIntent.extractIntent(command);
    // While Iris waits for a song name, a lone word like "pose" is that name.
    const others = altCommands.map((a) => AkonIntent.extractIntent(a));
    const intent = awaiting && Date.now() - awaiting.at < IrisContext.AWAIT_MS
      ? IrisContext.answer(heard, awaiting, Date.now())
      : IrisContext.queueHearings(IrisContext.playlistHearings(IrisContext.misheard(heard, others, altCommands), others), others);
    awaiting = null;
    if (intent.misheard) dlog(`Took "${intent.misheard}" as "${intent.type}"`);
    if (intent.answered) dlog(`Answer to the last question (${intent.answered}): "${intent.query}"`);
    const category = commandCategory(intent.type, intent.queue);

    const isTapped = fullTranscript.includes("(tapped)");

    analytics.capture("voice_command_received", {
      command_id: commandId,
      command_category: category,
      input_mode: isTapped ? "ui_tap" : activeInputMode,
      speech_locale: window.AKON_SPEECH_LANG || "en-IN"
    });

    analytics.capture("intent_parsed", {
      command_id: commandId,
      intent_type: intent.type || "unknown",
      parse_status: intent.type && intent.type !== "unknown"
        ? "recognized"
        : "unrecognized"
    });

    dlog(`Intent: ${JSON.stringify(intent)}`);

    try {
      switch (intent.type) {
        case 'play_song': {
          if (await handleStructured(intent, seq, commandId)) break;

          const alts = altCommands
            .map((a) => AkonIntent.extractIntent(a))
            .filter((i) => i.type === 'play_song')
            .map((i) => i.query);
          // The queue request came from another hearing: this one may have the better spelling.
          if (intent.queue && !heard.queue && heard.type === 'play_song') alts.push(heard.query);
          // "encore next" beside "queue Kabira Encore next": "next" is no part of the title there.
          if (intent.queue === 'next') alts.forEach((a, i) => { alts[i] = a.replace(/(.) next$/, '$1'); });
          // A hearing with "play" in it settles it: "play kyon ..." is never a misheard "queue".
          const saidPlay = [intent, ...others].some((i) => i.type === 'play_song' && !i.implicit);
          const maybeQueue = intent.queue || intent.answered || saidPlay ? null : [intent, ...others].map((i) => i.maybeQueue).find(Boolean);

          await resolveAndPlay(
            intent.query,
            alts,
            intent.implicit,
            seq,
            commandId,
            fromLlm,
            intent.queue,
            maybeQueue
          );

          break;
        }

        case 'select_option': {
          analytics.capture("song_option_selected", {
            command_id: commandId,
            selection_position: intent.index + 1,
            selection_method: isTapped ? "tap" : "voice"
          });

          const opts = pendingOptions();

          if (opts[intent.index]) {
            pending.current = intent.index;
            if (intent.queue) pending.queue = intent.queue; // "no, not that one" is about the queue then
            const how = pending.queue;
            if (how) await queueTrack(opts[intent.index], how, seq, commandId);
            else await playResolved(opts[intent.index], seq, commandId);
          } else if (opts.length > 1 || /^(option|choice)\b|^(?!number).+\s(one|option|wala|vala|waala)$/.test(intent.fallbackQuery)) {
            // "option two" with nothing to pick from searched for a song called "Option Two".
            askUser(opts.length
              ? `There ${opts.length === 1 ? 'is only 1 option' : `are only ${opts.length} options`}. Which one?`
              : "There's nothing to pick from right now. Which song do you want?", seq, opts.length ? undefined : { kind: 'song' });
          } else {
            await resolveAndPlay(
              intent.fallbackQuery,
              [],
              false,
              seq,
              commandId
            );
          }

          break;
        }

        case 'reject': {
          const opts = pendingOptions();
          const nextIdx = pending.current + 1;

          // "No, not that one" about a queued song must not touch the one playing.
          if (pending.queued && !SpotifyController.queueItems().some((x) => x.id === pending.queued)) {
            pending.queue = pending.queued = null; // it is playing by now
          }
          if (pending.queued && opts.length) {
            const wrong = opts[pending.current];
            if (!SpotifyController.queueRemove(pending.queued)) {
              askUser(`${wrong.name} is already lined up on Spotify. Say next when it starts.`, seq);
              break;
            }
            pending.queued = null;
            if (!opts[nextIdx]) {
              askUser(`Took ${wrong.name} out of the queue.`, seq);
              setPending([]);
              break;
            }
          }

          if (opts[nextIdx]) {
            analytics.capture("song_option_selected", {
              command_id: commandId,
              selection_position: nextIdx + 1,
              selection_method: "voice"
            });

            pending.current = nextIdx;

            if (pending.queue) await queueTrack(opts[nextIdx], pending.queue, seq, commandId);
            else await playResolved(opts[nextIdx], seq, commandId);
          } else {
            await runControl(commandId, "next", 'next', undefined, seq);
          }

          break;
        }

        case 'clear_queue':
          resolvedUi({ action: 'queued', message: clearQueue(), options: [], alternatives: [] });
          break;

        case 'pause':
          await runControl(commandId, "pause", 'pause', undefined, seq);
          break;

        case 'resume':
          await runControl(commandId, "resume", 'resume', undefined, seq);
          break;

        case 'next':
          await runControl(commandId, "next", 'next', undefined, seq);
          break;

        case 'previous':
          await runControl(commandId, "previous", 'previous', undefined, seq);
          break;

        case 'volume_up':
          await runControl(commandId, "volume_up", 'volume', await changeVolume(intent.step || 15), seq);
          break;

        case 'volume_down':
          await runControl(commandId, "volume_down", 'volume', await changeVolume(-(intent.step || 15)), seq);
          break;

        case 'volume_set':
          currentVolume = intent.value;

          await runControl(commandId, "volume_set", 'volume', currentVolume, seq);

          break;

        case 'mute': {
          const v = await SpotifyController.getVolume();

          if (v) volumeBeforeMute = v;

          await runControl(commandId, "mute", 'volume', 0, seq);

          break;
        }

        case 'restart':
          await runControl(commandId, "restart", 'restart', undefined, seq);
          break;

        case 'clarify':
          await handleStructured(intent, seq, commandId);
          break;

        case 'unmute':
          await runControl(commandId, "unmute", 'volume', volumeBeforeMute || 60, seq);

          break;

        case 'shuffle_on':
          await runControl(commandId, "shuffle_on", 'shuffle', true, seq);
          break;

        case 'shuffle_off':
          await runControl(commandId, "shuffle_off", 'shuffle', false, seq);
          break;

        case 'lyrics_on':
        case 'lyrics_off':
          if (window.IrisLyrics && window.IrisLyrics.available()) {
            window.IrisLyrics.set(intent.type === 'lyrics_on');
            if (intent.type === 'lyrics_on' && !nowTrack) askUser('Lyrics are on. Which song do you want?', seq, { kind: 'song' });
          } else askUser('Lyrics are turned off on this Iris.', seq);
          break;

        case 'repeat_track':
          await runControl(commandId, "repeat_track", 'repeat', 'track', seq);
          break;

        case 'repeat_context':
          await runControl(commandId, "repeat_context", 'repeat', 'context', seq);
          break;

        case 'repeat_off':
          await runControl(commandId, "repeat_off", 'repeat', 'off', seq);
          break;

        default:
          dlog(`Unrecognized command after wake word`, 'warn');
      }
    } catch (err) {
      dlog(`Command failed: ${err.message}`, 'error');
    }

    maybeRefreshDebugPanel();
  }

  if (debugToggle && debugLog) {
    debugToggle.addEventListener('click', async () => {
      const isHidden = debugLog.classList.contains('hidden');

      if (isHidden) {
        debugLog.classList.remove('hidden');
        debugToggle.textContent = 'Hide Debug Info';

        await refreshDebugPanel();
      } else {
        debugLog.classList.add('hidden');
        debugToggle.textContent = 'Show Debug Info';
      }
    });
  }

  function maybeRefreshDebugPanel() {
    if (debugLog && !debugLog.classList.contains('hidden')) {
      refreshDebugPanel();
    }
  }

  async function refreshDebugPanel() {
    if (!debugLog) return;

    let serverState = {};

    try {
      const res = await fetch('/auth/debug');
      serverState = await res.json();
    } catch (err) {
      serverState = {
        error: 'Could not reach /auth/debug'
      };
    }

    const clientLines = (window.AkonDebug && window.AkonDebug.logs) || [];

    debugLog.textContent =
      '--- Server auth/device state ---\n' +
      JSON.stringify(serverState, null, 2) +
      '\n\n--- Client log (most recent last) ---\n' +
      clientLines.join('\n');
  }
});
