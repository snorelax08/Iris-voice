/**
 * Iris "Wide awake": the page around the eye. UI layer only.
 *
 * Rules (same as polish.js):
 *  - Only LISTENS to akon:* events, AkonDebug lines and existing DOM text. It talks back to
 *    the app through two events, `iris:listen` (start/cancel tap-to-talk) and `iris:select`
 *    {index} (a tapped "Did you mean" option), handled by tiny listeners in app.js. The
 *    player buttons call the same SpotifyController functions as voice and the keyboard.
 *  - Every feature is isolated, wrapped in try/catch and checks its flag in flags.js.
 *  - No microphone access. The only request it makes is POST /auth/logout; it also reads the
 *    colours of the album cover that is already on the page.
 *
 * How the words work: iris.js writes #phaseCaption and #heardText, this file writes #dockTitle.
 * Those three are for screen readers. headline() picks which of them people see as the one
 * small line and the one big line, and fit() sizes the big one to the space beside the eye.
 */
(() => {
  const body = document.body;
  const $ = (id) => document.getElementById(id);
  const F = () => window.IRIS_FLAGS || {};
  const flag = (k, d = true) => (Object.prototype.hasOwnProperty.call(F(), k) ? !!F()[k] : d);
  const warn = (where, err) => { try { console.warn('[Iris stage]', where, err); } catch (e) { /* ignore */ } };
  const on = (name, fn) => window.addEventListener(name, (e) => { try { fn((e && e.detail) || {}); } catch (err) { warn(name, err); } });
  const emit = (name, detail) => { try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch (e) { /* ignore */ } };
  const ctl = () => (typeof SpotifyController !== 'undefined' ? SpotifyController : null);
  const call = (fn, ...args) => {
    const c = ctl();
    if (!c || typeof c[fn] !== 'function') return Promise.resolve();
    return Promise.resolve().then(() => c[fn](...args)).catch((err) => warn(fn, err));
  };
  const feature = (name, fn) => { try { fn(); } catch (err) { warn(name, err); } };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const fmt = (ms) => {
    const s = Math.max(0, Math.floor((ms || 0) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const Eye = window.IrisEye || { state: {}, goal: {}, start: () => false, resize() {}, paint() {}, cut: async (ready, swap) => { await ready; swap(); } };

  const S = {
    phase: 'off', reason: 'login', signedIn: false, playing: false,
    trackKey: null,   // what Spotify is playing
    song: null,       // what the page shows: changes while the eye is shut
    asked: '',        // the last command, for the "You said" line
    asking: false,    // three options on screen
    answer: false,    // Iris said something other than "playing X"
    matched: false,   // a song was picked and is about to start
    shownAt: 0        // when the page changed to this song
  };

  // ------------------------------------------------------------ flags -> body classes
  feature('flags', () => {
    body.classList.toggle('ambient-on', flag('ambient'));
    body.classList.toggle('no-drawer', !flag('diagnostics'));
  });

  // ------------------------------------------------------------ the eye: 3D, or iris.js's 2D one
  feature('eye3d', () => {
    // Before iris.js loads: while eye-3d is set its canvas is hidden, so it never bakes or draws.
    if (!flag('eye3d') || !Eye.start($('eyeGl'), () => body.classList.remove('eye-3d'))) return;
    body.classList.add('eye-3d');
  });

  // ------------------------------------------------------------ colours from the album cover (flag: tint)
  const REST = { bg: '#1a2126', outer: '#7d95a3', inner: '#c3d1d8', hi: '#f2f8fb', ink: '#eef2f4', accent: '#dfe7ea' };
  const seen = new Map(); // cover url -> promise of its palette
  function coverPalette(url) {
    if (!url || !flag('tint') || !window.IrisPalette) return Promise.resolve(REST);
    if (seen.has(url)) return seen.get(url);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onerror = () => resolve(REST);
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = c.height = 64;
          const g = c.getContext('2d', { willReadFrequently: true });
          g.drawImage(img, 0, 0, 64, 64);
          resolve(window.IrisPalette.fromPixels(g.getImageData(0, 0, 64, 64).data));
        } catch (err) { resolve(REST); } // pixel reads blocked: keep the resting colours
      };
      img.src = url;
    });
    if (seen.size > 40) seen.clear();
    seen.set(url, p);
    return p;
  }
  function paint(palette, seed) {
    const root = document.documentElement.style;
    root.setProperty('--bg', palette.bg);
    root.setProperty('--ink', palette.ink);
    root.setProperty('--accent', palette.accent);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = palette.bg;
    Eye.paint(palette, seed);
    if (window.IrisShare) window.IrisShare.refresh();
  }
  paint(REST);

  // ------------------------------------------------------------ the two lines people read
  // "Kesariya (From "Brahmastra")" -> the name big, the rest small. "(I Can't Get No) X" stays whole.
  function splitTitle(name) {
    const m = String(name).match(/^(.*?[^\s([-])\s*(?:([([].+[)\]])|\s-\s(.+))$/);
    return m ? { main: m[1], rest: m[2] || m[3] } : { main: String(name), rest: '' };
  }
  // The resolver's message often starts with the caption: "I couldn't find that song. Try saying ...".
  const plain = (t) => t.replace(/\u2019/g, "'").trim();
  const beyond = (cap) => {
    const msg = $('matchHint').textContent;
    return plain(msg).startsWith(plain(cap)) ? msg.trim().slice(cap.trim().length).replace(/^[.\s]+/, '') : '';
  };
  const isLive = () => S.phase === 'listening' || S.phase === 'thinking';

  function headline() {
    const cap = $('phaseCaption').textContent;
    const heard = $('heardText').textContent.replace(/^\u201c|\u201d$/g, '');
    const said = S.asked ? `You said \u201c${S.asked}\u201d` : '';
    if (!S.signedIn) return { big: cap };
    if (S.phase === 'listening') {
      return heard ? { small: cap, big: heard } : { big: cap, rest: 'Say a song. Tap the eye to cancel.' };
    }
    if (S.phase === 'thinking') return heard ? { small: cap, big: heard } : { big: cap };
    if (S.asking) return { small: said, big: 'Which one?', rest: 'Say \u201cIris, option two\u201d, or tap one.' };
    if (S.phase === 'speaking' && S.answer) return { small: said, big: cap, rest: beyond(cap) };
    if (S.matched) return null; // the song is about to start: leave the words that asked for it
    if (S.song) return { small: S.phase === 'speaking' && said ? said : cap, big: S.song.main, rest: S.song.rest, long: S.song.main.length > 26 };
    return { big: cap, rest: S.phase === 'idle' ? 'Try \u201cIris, play Believer\u201d or \u201cIris, kesariya bajao\u201d. Or just tap the eye.' : '' };
  }

  const Lyrics = window.IrisLyrics && window.IrisLyrics.available() ? window.IrisLyrics : null;
  const TITLE_MS = 2600; // a new song shows its name first

  let long = false;
  let queued = false;
  // Several events and text changes land together; draw once after all of them.
  function render() {
    if (queued) return;
    queued = true;
    Promise.resolve().then(() => { queued = false; try { draw(); } catch (err) { warn('render', err); } });
  }
  function draw() {
    const h = headline();
    if (h) {
      $('said').textContent = h.small || '';
      $('suffix').textContent = h.rest || '';
      long = !!h.long || (h.big.length > 26 && !isLive());
      setBig(h.big);
      const hint = $('matchHint');
      // "Playing Believer by ..." and a question that is already the big line would say it twice.
      const text = hint.textContent;
      hint.hidden = !text || plain(text).startsWith(plain(h.big)) || S.asking || (!!S.song && text.startsWith(`Playing ${S.song.name}`));
    }
    // Lyrics take the place of the big words, except when those have something to say.
    const sing = !!Lyrics && Lyrics.ready() && !!S.song && S.song.key === S.trackKey && !isLive() && !S.asking && !S.matched &&
      !(S.phase === 'speaking' && S.answer) && performance.now() - S.shownAt > TITLE_MS;
    body.classList.toggle('singing', sing);
    if (Lyrics) Lyrics.show(sing);
    body.classList.toggle('busy', isLive());
    body.classList.toggle('asking', S.asking && !isLive());
    $('choices').hidden = isLive();
    Eye.state.mode = isLive() ? S.phase : S.asking ? 'choosing' : 'idle';
    Eye.state.hasSong = !!S.song;
    Eye.state.playing = S.playing;
    Eye.state.shut = S.phase === 'off' && S.signedIn && S.reason !== 'login';
    const song = S.song ? `${S.song.name}, ${S.song.artist}` : '';
    $('ambientText').textContent = isLive() && h ? h.big : S.asking || S.answer ? $('phaseCaption').textContent : (sing && Lyrics.line()) || song;
    layout();
  }

  let bigText = '';
  function setBig(text) {
    if (text === bigText) return;
    const el = $('big');
    const words = text.split(/\s+/).filter(Boolean);
    const old = bigText.split(/\s+/).filter(Boolean);
    bigText = text;
    // While you speak, only the new words arrive; a new line of words comes in as a whole.
    let same = 0;
    while (same < words.length && same < old.length && words[same] === old[same]) same++;
    if (same < old.length && !isLive()) same = 0;
    const spans = [...el.children];
    el.textContent = '';
    words.forEach((w, i) => {
      if (i) el.append(' ');
      let s = i < same ? spans[i] : null;
      if (!s) {
        s = document.createElement('span');
        s.className = 'w';
        s.textContent = w;
        if (!reduceMotion() && s.animate) {
          if (isLive()) s.animate([{ transform: 'scale(.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.16,.84,.3,1)' });
          else s.animate([{ transform: 'translateY(46px) scaleY(1.25)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 620, delay: Math.min((i - same) * 45, 400), easing: 'cubic-bezier(.16,.84,.3,1)', fill: 'backwards' });
        }
      }
      el.append(s);
    });
  }

  // ------------------------------------------------------------ layout: where the eye sits, how big the words get
  function layout() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const phone = W < 760; // same width as the media query in stage.css
    const singing = body.classList.contains('singing');
    const g = Eye.goal;
    if (body.classList.contains('ambient')) {
      g.R = Math.max(W, H) * (phone ? 0.4 : 0.36);
      g.x = W / 2;
      g.y = H * 0.48;
    } else if (phone) {
      g.R = Math.min(W * 0.43, H * 0.235) * (singing ? 0.66 : long || S.asking ? 0.8 : 1);
      g.x = W * 0.6;
      g.y = g.R * 0.98 + 40;
    } else {
      // A long name gets more room: the eye steps aside.
      g.R = Math.min(H * 0.47, W * 0.285) * (long && !singing ? 0.84 : 1);
      g.x = W * (long && !singing ? 0.82 : 0.735);
      g.y = H * 0.475;
    }
    const e = $('stage').style;
    const size = g.R * (body.classList.contains('eye-3d') ? 1.9 : 2.16); // the 2D eye has a black margin
    e.left = `${g.x}px`;
    e.top = `${g.y}px`;
    e.width = e.height = `${size}px`;
    const col = $('col');
    const side = col.offsetLeft;
    const width = phone ? W - side * 2 : Math.max(330, Math.min(g.x - g.R * 1.03 - side, 900));
    col.style.width = `${width}px`;
    $('dock').classList.toggle('tight', phone || width < 516); // the buttons, the volume slider and Spotify's logo need 516px
    const top = phone ? g.y + g.R * 0.92 : Math.min(92, H * 0.14);
    if (singing) { // the lyrics get all the height that is left
      const box = $('lyrics');
      const others = col.offsetHeight - box.offsetHeight;
      const px = `${Math.max(90, Math.round(col.getBoundingClientRect().bottom - top - others))}px`;
      if (box.style.height !== px) box.style.height = px;
      Lyrics.shape();
    } else fit(top);
    Eye.resize();
  }
  // Short names stretch wide, long names condense and take more lines.
  // Every try below makes the browser lay the words out again. Measured 2026-12-22: that took a
  // quarter of the page's time while someone spoke, so results arrived late. Hence: no work when
  // nothing changed, fewer tries while you speak, and no line balancing while measuring.
  let fitted = '';
  function fit(top) {
    const el = $('big');
    const col = $('col');
    const box = col.clientWidth;
    if (!el.textContent || !box) return;
    const others = col.offsetHeight - el.offsetHeight;
    const foot = window.innerHeight - col.getBoundingClientRect().bottom;
    const maxH = Math.max(44, window.innerHeight - top - others - foot);
    const cap = Math.min(window.innerWidth < 760 ? 120 : 250, maxH * 0.98);
    const live = isLive();
    const key = [el.textContent, box, Math.round(maxH), Math.round(cap), live].join('|');
    if (key === fitted) return;
    fitted = key;
    el.style.textWrap = 'wrap';
    let best = [0, 28, 75];
    for (const wide of live ? [100, 75] : [125, 112, 100, 88, 75]) {
      el.style.fontStretch = `${wide}%`;
      let lo = 26;
      let hi = Math.max(27, cap);
      for (let i = 0; i < (live ? 6 : 8); i++) {
        const m = (lo + hi) / 2;
        el.style.fontSize = `${m}px`;
        if (el.scrollWidth <= box + 1 && el.offsetHeight <= maxH) lo = m; else hi = m;
      }
      const score = lo * Math.pow(wide, live ? 0.3 : 0.62);
      if (score > best[0]) best = [score, lo, wide];
    }
    el.style.fontSize = `${best[1]}px`;
    el.style.fontStretch = `${best[2]}%`;
    el.style.textWrap = '';
  }
  feature('layout', () => {
    window.addEventListener('resize', layout);
    // Notes, options and the player change the space that is left for the words.
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => requestAnimationFrame(layout));
      [...$('col').children].forEach((el) => { if (el.id !== 'big' && !el.classList.contains('sr-only')) ro.observe(el); });
    }
    if (document.fonts) {
      Promise.all([125, 75].map((w) => document.fonts.load(`700 ${w}% 80px "Anek Latin"`))).then(() => { fitted = ''; layout(); }).catch(() => {});
    }
  });
  feature('words', () => {
    const mo = new MutationObserver(render);
    ['phaseCaption', 'heardText', 'matchHint'].forEach((id) => mo.observe($(id), { childList: true, characterData: true, subtree: true }));
  });

  // ------------------------------------------------------------ notes under the words
  // One quiet line; the most important message wins (premium > auth > autoplay > mic > ...).
  const notes = {};
  function renderNote() {
    const el = $('stageNote');
    if (!el) return;
    let best = null;
    Object.keys(notes).forEach((k) => { if (!best || notes[k].prio > best.prio) best = notes[k]; });
    el.textContent = best ? best.text : '';
    el.dataset.kind = best ? best.kind || '' : '';
  }
  function setNote(key, text, kind, prio, ms) {
    if (!text) delete notes[key];
    else {
      notes[key] = { text, kind, prio: prio || 0 };
      if (ms) setTimeout(() => { if (notes[key] && notes[key].text === text) { delete notes[key]; renderNote(); } }, ms);
    }
    renderNote();
  }

  // ------------------------------------------------------------ signed in / out
  feature('signedIn', () => {
    const app = $('app');
    if (!app) return;
    const sync = () => {
      S.signedIn = !app.classList.contains('hidden');
      body.classList.toggle('signed-in', S.signedIn);
      firstRunTick();
      connectingNote();
      render();
    };
    new MutationObserver(sync).observe(app, { attributes: true, attributeFilter: ['class'] });
    sync();
  });
  // The menu opens like an eye (stage.css). Tapping elsewhere, Escape or a choice closes it.
  function setMenu(open) {
    $('menu').hidden = !open;
    $('menuBtn').setAttribute('aria-expanded', String(open));
  }
  feature('menu', () => {
    const wrap = $('menuBtn').parentElement;
    const isOpen = () => !$('menu').hidden;
    $('menuBtn').addEventListener('click', () => setMenu(!isOpen()));
    $('menuShade').addEventListener('click', () => setMenu(false)); // takes the tap, or closing the menu would also tap the eye
    wrap.addEventListener('focusout', (e) => { if (e.relatedTarget && !wrap.contains(e.relatedTarget)) setMenu(false); });
    $('shareBtn').addEventListener('click', () => { setMenu(false); window.IrisShare.open(() => S.song); });
  });
  feature('logout', () => {
    const btn = $('logoutBtn');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      await Promise.race([call('pause'), wait(800)]); // the music belongs to the account that is leaving
      try {
        const res = await fetch('/auth/logout', { method: 'POST' });
        if (!res.ok) throw new Error(`/auth/logout returned ${res.status}`);
        if (window.IrisAnalytics && window.IrisAnalytics.reset) window.IrisAnalytics.reset(); // the next person here is someone else
        window.location.assign('/');
      } catch (err) {
        warn('logout', err);
        btn.disabled = false;
        if (window.showToast) window.showToast('Could not log out. Try again.', 'error', 4500);
      }
    });
  });
  // The icon buttons show no words, so hovering tells you what they do.
  feature('tooltips', () => {
    document.querySelectorAll('.icon-btn').forEach((b) => {
      const sync = () => { b.title = b.textContent.trim(); };
      new MutationObserver(sync).observe(b, { childList: true, characterData: true, subtree: true });
      sync();
    });
  });

  // "Connecting player..." until app.js reports the SDK device ready.
  function connectingNote() {
    const st = $('listeningStatus');
    const ready = st && /ready/i.test(st.textContent);
    setNote('player', S.signedIn && !ready ? 'Connecting the Spotify player…' : '', '', 1);
  }
  feature('connecting', () => {
    const st = $('listeningStatus');
    if (st) new MutationObserver(connectingNote).observe(st, { childList: true, characterData: true, subtree: true });
  });

  // ------------------------------------------------------------ mic pill
  const PILL = {
    ready: 'Ready', listening: 'Listening', muted: 'Muted', blocked: 'Blocked', 'no-mic': 'No mic', resting: 'Resting', starting: 'Starting'
  };
  function pillState() {
    if (S.phase === 'listening') return 'listening';
    if (S.phase === 'off') {
      if (S.reason === 'muted') return 'muted';
      if (S.reason === 'blocked') return 'blocked';
      if (S.reason === 'no-mic') return 'no-mic';
      if (S.reason === 'resting') return 'resting';
      return 'starting';
    }
    return 'ready';
  }
  function renderPill() {
    const pill = $('micPill');
    if (!pill) return;
    const st = pillState();
    pill.dataset.state = st;
    const label = $('micPillLabel');
    if (label) label.textContent = PILL[st];
    const retry = $('micRetry');
    if (retry) retry.classList.toggle('hidden', !(st === 'blocked' || st === 'no-mic'));
    // Blocked: iris.js's caption already says how to fix it; the pill offers Retry.
    if (st === 'no-mic') setNote('mic', 'No microphone found. Plug one in or choose it in your system settings. Iris keeps checking.', 'warn', 6);
    else setNote('mic', '');
  }
  feature('micRetry', () => {
    const retry = $('micRetry');
    if (!retry) return;
    retry.addEventListener('click', () => {
      try { if (typeof VoiceControl !== 'undefined') VoiceControl.start(); } catch (err) { warn('retry', err); }
    });
  });

  on('akon:phase', (d) => {
    S.phase = d.phase || 'idle';
    if (S.phase === 'off' && d.reason) S.reason = d.reason;
    if (S.phase === 'idle' || S.phase === 'off') S.answer = false;
    renderPill();
    render();
    if (S.phase !== 'off') firstRunMark('mic');
    if (S.phase === 'listening') setNote('near', '');
  });

  // ------------------------------------------------------------ tap the eye = talk
  feature('eyeTap', () => {
    const eye = $('stage');
    if (!eye) return;
    const talk = () => { if (S.signedIn) emit('iris:listen', { source: 'eye' }); };
    eye.addEventListener('click', (e) => {
      talk();
      if (e.detail > 0) eye.blur(); // after a mouse/touch tap, Space goes back to play/pause
    });
    eye.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ' && e.code !== 'Space') return;
      e.preventDefault();
      e.stopPropagation(); // Space here means "talk", not polish.js's play/pause
      talk();
    });
    const label = () => eye.setAttribute('aria-label', S.phase === 'listening' ? 'Stop listening' : 'Talk to Iris');
    on('akon:phase', label);
  });

  // ------------------------------------------------------------ near-miss line (B3)
  on('iris:near-miss', ({ text }) => {
    if (!flag('nearMiss') || !text || S.phase === 'off') return;
    const t = String(text).slice(0, 48);
    setNote('near', `Almost heard: “${t}”. Start with “Iris”.`, 'near', 2, 4000);
  });

  // ------------------------------------------------------------ iPhone: nothing heard after a tap (voice.js)
  on('iris:unheard', ({ resting }) => setNote('unheard', resting
    ? 'This phone has stopped passing sound to Iris. She will listen again in about a minute. Closing the browser app and opening it again is quicker.'
    : 'I didn’t hear anything. Tap and try once more.', 'warn', 5, resting ? 15000 : 5000));

  // ------------------------------------------------------------ server waking (B11, app.js)
  on('iris:server', ({ state }) => {
    const n = $('serverNote');
    if (!n) return;
    if (state === 'down') n.textContent = 'Could not reach the server. Reload the page to try again.';
    n.classList.toggle('hidden', state !== 'waking' && state !== 'down');
  });

  // ------------------------------------------------------------ AkonDebug tap (read-only)
  // Premium / auth errors and the volume level only exist as log lines today.
  let volFromLog = null;
  feature('logTap', () => {
    const D = window.AkonDebug;
    if (!D || D.__staged) return;
    const orig = D.log;
    D.log = function (msg) {
      const r = orig.apply(this, arguments);
      try {
        const m = String(msg);
        let v;
        if (/SDK account error/.test(m)) setNote('premium', 'Spotify Premium is required to play music here.', 'error', 9);
        else if (/SDK auth error/.test(m)) setNote('auth', 'Spotify sign-in expired. Reload the page to reconnect.', 'error', 8);
        else if ((v = m.match(/^Volume set to (\d+)%/))) { volFromLog = Number(v[1]); syncVol(); }
      } catch (e) { /* ignore */ }
      return r;
    };
    D.__staged = true;
  });

  // ------------------------------------------------------------ Spotify sign-in failed (app.js)
  on('iris:login-failed', ({ cancelled, notInvited }) => setNote('login', cancelled
    ? 'Spotify sign-in was cancelled.'
    : notInvited ? 'This Spotify account isn’t on the guest list yet. Ask the person who runs this Iris to add your Spotify email.'
    : 'Spotify sign-in didn’t finish. Please try Connect Spotify again.', 'error', 8));

  // ------------------------------------------------------------ autoplay blocked
  on('akon:autoplay-blocked', () => {
    setNote('autoplay', 'Tap anywhere to allow sound.', 'warn', 7);
    const clear = () => {
      setNote('autoplay', '');
      window.removeEventListener('pointerdown', clear, true);
      window.removeEventListener('keydown', clear, true);
    };
    window.addEventListener('pointerdown', clear, true);
    window.addEventListener('keydown', clear, true);
  });

  // ------------------------------------------------------------ the song and its controls
  const prog = { pos: 0, dur: 0, at: 0, dragging: false };
  let songs = 0;

  function largestImage(images) {
    if (!images || !images.length) return null;
    return images.slice().sort((a, b) => (b.width || 0) - (a.width || 0))[0].url;
  }
  const fill = (input) => input.style.setProperty('--p', `${(100 * input.value) / (input.max || 1)}%`);

  const position = () => (S.playing ? Math.min(prog.dur, prog.pos + (performance.now() - prog.at)) : prog.pos);
  function renderProgress() {
    if (prog.dragging) return;
    const pos = position();
    const seek = $('dockSeek');
    seek.max = String(Math.max(1000, prog.dur));
    seek.value = String(pos);
    seek.setAttribute('aria-valuetext', `${fmt(pos)} of ${fmt(prog.dur)}`);
    fill(seek);
    $('dockElapsed').textContent = fmt(pos);
    $('dockTotal').textContent = fmt(prog.dur);
  }
  // Counts on by itself between state events; each event snaps it to the truth.
  setInterval(() => { if (S.playing && (!document.hidden || (window.IrisWidget && window.IrisWidget.isOpen()))) renderProgress(); }, 250);

  function showSong(track, art) {
    const name = track.name || '';
    const id = /^spotify:track:([A-Za-z0-9]+)$/.exec(track.uri || '');
    const url = id ? `https://open.spotify.com/track/${id[1]}` : '';
    const album = (track.album && track.album.name) || '';
    S.song = Object.assign({ key: track.uri || track.name, name, artist: (track.artists || []).map((a) => a.name).join(', '), album, art, url, first: ((track.artists || [])[0] || {}).name || '' }, splitTitle(name));
    S.matched = false;
    S.shownAt = performance.now();
    setTimeout(render, TITLE_MS + 20);
    $('dockName').textContent = S.song.main;
    $('dockArtist').textContent = S.song.artist;
    $('dockAlbum').textContent = album;
    $('spotifyLink').href = url || 'https://open.spotify.com/';
    if (!art) paint(REST);
    else if (window.IrisShare) window.IrisShare.refresh(); // paint() can come later, when the cover is slow
  }
  // Every song has its own iris: the same song always gets the same one.
  const seedOf = (track) => 1 + [...`${track.name}${track.uri}`].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 97, 7);

  // A blink is the cut between two songs.
  function changeSong(track, art) {
    const id = ++songs;
    const colours = coverPalette(art);
    const big = $('big');
    if (isLive() || S.matched) { // your words lift away to make room for the answer
      if (!reduceMotion() && big.animate) big.animate([{ transform: 'none' }, { transform: 'translateY(-60px) scale(.4)', opacity: 0.2 }], { duration: 170, easing: 'cubic-bezier(.6,0,.8,.4)' });
    }
    let painted = false;
    const apply = (p) => { if (id === songs && !painted) { painted = true; paint(p, seedOf(track)); } };
    let ready = null;
    const quick = Promise.race([colours.then((p) => { ready = p; }), wait(600)]); // a slow cover never holds the song back
    Eye.cut(quick, () => {
      if (id !== songs) return; // playback ended while the eye was shut
      showSong(track, art);
      body.classList.add('has-track');
      if (ready) apply(ready);
      render();
      Eye.look = $('big');
      setTimeout(() => { if (id === songs) Eye.look = null; }, 1400);
    }).then(() => colours).then(apply).catch((err) => warn('song', err));
  }

  // By the SDK's repeat_mode, which is also the order of the button.
  const REPEATS = [['off', 'off', 'Repeat is off'], ['context', 'all', 'Repeating all'], ['track', 'one song', 'Repeating this song']];

  on('akon:state', (st) => {
    const track = st.track_window && st.track_window.current_track;
    const key = track ? track.uri || track.name : null;
    const repeat = REPEATS[st.repeat_mode] || REPEATS[0];
    const before = [S.playing, $('dockShuffle').getAttribute('aria-pressed') === 'true', prog.pos + (S.playing ? performance.now() - prog.at : 0), $('dockRepeat').dataset.mode];
    S.playing = !!track && !st.paused;
    const sameSong = key === S.trackKey;
    $('dockTitle').textContent = track ? track.name : 'Nothing playing';
    if (Lyrics) Lyrics.setSong(track ? { key, title: track.name, artists: (track.artists || []).map((a) => a.name), seconds: (Number(st.duration) || Number(track.duration_ms) || 0) / 1000 } : null);
    if (key !== S.trackKey) {
      S.trackKey = key;
      if (track) changeSong(track, largestImage(track.album && track.album.images));
      else { songs++; S.song = null; body.classList.remove('has-track'); paint(REST); }
    } else S.matched = false; // the same song again
    const play = $('dockPlay');
    play.classList.toggle('is-playing', S.playing);
    play.setAttribute('aria-label', S.playing ? 'Pause' : 'Play');
    const shuffle = $('dockShuffle');
    shuffle.setAttribute('aria-pressed', String(!!st.shuffle));
    shuffle.title = st.shuffle ? 'Shuffle is on' : 'Shuffle is off';
    $('dockRepeat').dataset.mode = repeat[0];
    $('dockRepeat').setAttribute('aria-label', `Repeat: ${repeat[1]}`);
    $('dockRepeat').title = repeat[2];
    prog.pos = Number(st.position) || 0;
    prog.dur = Number(st.duration) || 0;
    prog.at = performance.now();
    renderProgress();
    render();
    // The picture to share shows the buttons and the time, so a pause, shuffle, repeat or jump by voice changes it too.
    if (sameSong && window.IrisShare && (before[0] !== S.playing || before[1] !== !!st.shuffle || before[3] !== repeat[0] || Math.abs(before[2] - prog.pos) > 3000)) window.IrisShare.refresh();
    if (track && !volInit) initVol();
  });

  feature('transport', () => {
    const bind = (id, fn) => {
      const b = $(id);
      b.addEventListener('click', (e) => {
        fn(b);
        if (e.detail > 0) b.blur(); // keep Space/arrow shortcuts working after a mouse click
      });
    };
    bind('dockPlay', () => call(S.playing ? 'pause' : 'resume'));
    bind('dockNext', () => { Eye.look = 'right'; setTimeout(() => { if (Eye.look === 'right') Eye.look = null; }, 700); call('nextTrack'); });
    bind('dockPrev', () => { Eye.look = 'left'; setTimeout(() => { if (Eye.look === 'left') Eye.look = null; }, 700); call('previousTrack'); });
    const change = async (b, kind, arg) => {
      if (b.getAttribute('aria-busy') === 'true') return;
      b.setAttribute('aria-busy', 'true');
      // The button itself only changes when Spotify's own state says so (akon:state above).
      const r = await call('control', kind, arg);
      b.removeAttribute('aria-busy');
      if ((!r || !r.ok || r.verified === false) && window.showToast) window.showToast(`Spotify did not change ${kind}. Try again.`, 'warn');
    };
    bind('dockShuffle', (b) => change(b, 'shuffle', b.getAttribute('aria-pressed') !== 'true'));
    // Off, all, one song, off: Spotify's own order.
    bind('dockRepeat', (b) => change(b, 'repeat', REPEATS[(REPEATS.findIndex((r) => r[0] === b.dataset.mode) + 1) % 3][0]));
    bind('dockVolBtn', (b) => {
      const open = $('dock').classList.toggle('vol-open');
      b.setAttribute('aria-expanded', String(open));
    });
  });

  // Drag to move through the song. The time follows the drag; Spotify is asked once, on release.
  feature('seek', () => {
    const input = $('dockSeek');
    input.addEventListener('input', () => {
      prog.dragging = true;
      $('dockElapsed').textContent = fmt(input.value);
      input.setAttribute('aria-valuetext', `${fmt(input.value)} of ${fmt(prog.dur)}`);
      fill(input);
    });
    input.addEventListener('change', () => {
      prog.dragging = false;
      prog.pos = Number(input.value);
      prog.at = performance.now();
      call('seek', prog.pos);
    });
    input.addEventListener('pointerup', () => setTimeout(() => input.blur(), 0)); // give the arrow keys back to skip
  });

  // ------------------------------------------------------------ lyrics (lyrics.js; IRIS_LIVE_LYRICS on the server)
  feature('lyrics', () => {
    if (!Lyrics) return;
    const btn = $('dockLyrics');
    const sync = () => btn.setAttribute('aria-pressed', String(Lyrics.isOn()));
    btn.hidden = false;
    $('sayLyrics').hidden = false;
    Lyrics.init({
      changed: () => { sync(); render(); },
      note: (text) => setNote('lyrics', text, '', 1, 6000),
      line: () => { if (body.classList.contains('ambient')) render(); },
      position,
      seek: (ms) => { prog.pos = ms; prog.at = performance.now(); renderProgress(); call('seek', ms); }
    });
    btn.addEventListener('click', (e) => {
      Lyrics.set(!Lyrics.isOn());
      if (e.detail > 0) btn.blur();
    });
    sync();
  });

  // Volume slider: reads the real level once, follows "Volume set to N%" log lines, and
  // writes through SpotifyController.setVolume (the same call as "Iris, volume 40").
  let volInit = false;
  let volDragging = false;
  let volTimer = null;
  function syncVol() {
    const input = $('dockVol');
    if (input && !volDragging && volFromLog !== null) { input.value = String(volFromLog); fill(input); }
  }
  function initVol() {
    const c = ctl();
    if (!c || typeof c.getVolume !== 'function') return;
    volInit = true;
    Promise.resolve(c.getVolume()).then((v) => {
      if (typeof v === 'number' && volFromLog === null) { volFromLog = v; syncVol(); }
    }).catch(() => {});
  }
  feature('volume', () => {
    const input = $('dockVol');
    if (!input) return;
    input.addEventListener('pointerdown', () => { volDragging = true; });
    window.addEventListener('pointerup', () => { volDragging = false; });
    fill(input);
    input.addEventListener('input', () => {
      fill(input);
      clearTimeout(volTimer);
      volTimer = setTimeout(() => {
        try { if (window.IrisDuck) window.IrisDuck.cancel('volume slider'); } catch (e) { /* ignore */ }
        call('setVolume', Number(input.value));
      }, 150);
    });
  });

  // ------------------------------------------------------------ what was asked, what was found
  let matchTimer = null;
  on('akon:heard', ({ command }) => {
    S.asked = command || '';
    S.answer = false;
    S.matched = false;
    hideChoices();
  });
  on('akon:match', (m) => {
    S.answer = false;
    S.matched = true;
    clearTimeout(matchTimer);
    matchTimer = setTimeout(() => { S.matched = false; render(); }, 5000); // it never started
    if (m.art) coverPalette(m.art); // have the colours ready before the song starts
    render();
  });

  // ------------------------------------------------------------ did you mean (flag: didYouMean)
  const WORDS = ['one', 'two', 'three'];
  let choiceTimer = null;
  let glance = null;
  function hideChoices() {
    const box = $('choices');
    clearTimeout(choiceTimer);
    clearInterval(glance);
    if (S.asking) Eye.look = null;
    S.asking = false;
    box.classList.add('hidden');
    box.textContent = '';
    body.classList.remove('has-choices');
    render();
  }
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  function option(o, i, asking, verb) {
    const by = (o.artists || []).join(', ');
    const b = el('button', 'choice');
    b.type = 'button';
    b.dataset.index = String(i);
    b.setAttribute('aria-label', `${verb} ${o.name} by ${by} (option ${WORDS[i]})`);
    if (!asking) b.textContent = `${o.name}, ${by}`;
    else {
      const img = el('img', 'choice-art');
      img.alt = '';
      if (o.art) img.src = o.art;
      img.addEventListener('error', () => img.removeAttribute('src'));
      b.append(el('span', 'choice-num', String(i + 1)), img, el('span', 'choice-title', o.name || ''), el('span', 'choice-artist', by));
    }
    b.addEventListener('click', () => {
      hideChoices();
      emit('iris:select', { index: i });
      if (S.phase !== 'off') firstRunDone();
    });
    return b;
  }
  // The plus beside an option: into the queue, so that the song playing goes on.
  function withPlus(b, o, i) {
    const row = el('div', 'choice-row');
    const plus = el('button', 'icon-btn q-add', `Add ${o.name} by ${(o.artists || []).join(', ')} to the queue`);
    plus.type = 'button';
    plus.title = 'Add to the queue';
    plus.addEventListener('click', () => { hideChoices(); emit('iris:select', { index: i, queue: true }); });
    row.append(b, plus);
    return row;
  }
  on('akon:resolved', ({ action, options, queue }) => {
    S.answer = action !== 'play';
    if (S.answer) S.matched = false;
    hideChoices();
    if (!flag('didYouMean')) return;
    const asking = action === 'choose';
    const items = (Array.isArray(options) ? options : []).slice(0, WORDS.length).map((o, i) => ({ o, i }))
      .filter((x) => x.o && (asking || (['play', 'queued'].includes(action) && x.i > 0)));
    if (!items.length) return;
    const box = $('choices');
    box.classList.toggle('others', !asking);
    if (!asking) box.append(el('span', 'others-label', 'Not it?'));
    const buttons = items.map(({ o, i }) => option(o, i, asking, queue || action === 'queued' ? 'Queue' : 'Play'));
    // Not for an artist or a playlist, and not when the pick goes into the queue anyway.
    box.append(...buttons.map((b, j) => (asking && !queue && !items[j].o.kind ? withPlus(b, items[j].o, items[j].i) : b)));
    if (asking) {
      const none = el('button', 'choice-none', 'None of these');
      none.type = 'button';
      none.addEventListener('click', hideChoices);
      box.append(none);
      S.asking = true;
      // Iris looks at each option in turn until you point at one.
      const mark = (n) => { buttons.forEach((b, j) => b.classList.toggle('on', j === n)); Eye.look = buttons[n]; };
      buttons.forEach((b, j) => ['pointerenter', 'focus'].forEach((t) => b.addEventListener(t, () => { clearInterval(glance); mark(j); })));
      let n = 0;
      mark(0);
      if (!reduceMotion()) glance = setInterval(() => mark(++n % buttons.length), 1100);
    }
    box.classList.remove('hidden');
    body.classList.add('has-choices');
    render();
    choiceTimer = setTimeout(() => {
      hideChoices();
      // The hint under the options ("Say option two") would reappear once they can't be picked.
      const hint = $('matchHint');
      if (hint) hint.classList.add('hidden');
    }, 60000); // app.js forgets the options after 60 s too
  });

  // ------------------------------------------------------------ first run (flag: firstRun)
  const FR_KEY = 'iris.firstRunDone';
  let frActive = false;
  const frDone = () => { try { return window.localStorage.getItem(FR_KEY) === '1'; } catch (e) { return false; } };
  feature('firstRun', () => {
    if (!flag('firstRun') || frDone()) return;
    const el = $('firstRun');
    if (!el) return;
    frActive = true;
    el.classList.remove('hidden');
    firstRunTick();
  });
  function firstRunMark(step) {
    if (!frActive) return;
    const li = document.querySelector(`#firstRun [data-step="${step}"]`);
    if (li) li.classList.add('done');
  }
  function firstRunTick() { if (S.signedIn) firstRunMark('connect'); }
  function firstRunDone() {
    if (!frActive) return;
    frActive = false;
    ['connect', 'mic', 'wake'].forEach((s) => { const li = document.querySelector(`#firstRun [data-step="${s}"]`); if (li) li.classList.add('done'); });
    try { window.localStorage.setItem(FR_KEY, '1'); } catch (e) { /* ignore */ }
    const el = $('firstRun');
    if (!el) return;
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.classList.add('hidden'), reduceMotion() ? 0 : 650);
    }, 900);
  }
  on('akon:wake', () => firstRunMark('wake'));
  on('akon:match', () => firstRunDone());
  let heardSinceWake = false;
  on('akon:heard', () => { heardSinceWake = true; });
  on('akon:phase', ({ phase }) => { if (phase === 'speaking' && heardSinceWake) { heardSinceWake = false; firstRunDone(); } });

  // ------------------------------------------------------------ ambient mode (flag: ambient)
  let wakeLock = null;
  let cursorTimer = null;
  async function lockScreen() {
    try {
      if (navigator.wakeLock && typeof navigator.wakeLock.request === 'function' && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch (e) { wakeLock = null; }
  }
  function unlockScreen() {
    try { if (wakeLock) wakeLock.release(); } catch (e) { /* ignore */ }
    wakeLock = null;
  }
  function cursorWake() {
    body.classList.remove('cursor-idle');
    clearTimeout(cursorTimer);
    if (body.classList.contains('ambient')) cursorTimer = setTimeout(() => body.classList.add('cursor-idle'), 3000);
  }
  function setAmbient(onOff) {
    body.classList.toggle('ambient', onOff);
    const btn = $('ambientBtn');
    if (onOff) { lockScreen(); cursorWake(); } else { unlockScreen(); clearTimeout(cursorTimer); body.classList.remove('cursor-idle'); }
    render();
    layout();
  }
  feature('ambient', () => {
    if (!flag('ambient')) return;
    const btn = $('ambientBtn');
    if (!btn) return;
    btn.addEventListener('click', (e) => { e.stopPropagation(); setAmbient(true); });
    // Any tap exits (and does nothing else); Esc exits.
    document.addEventListener('click', (e) => {
      if (!body.classList.contains('ambient')) return;
      e.preventDefault();
      e.stopPropagation();
      setAmbient(false);
    }, true);
    document.addEventListener('mousemove', () => { if (body.classList.contains('ambient')) cursorWake(); }, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) unlockScreen();
      else if (body.classList.contains('ambient')) lockScreen();
    });
  });

  // ------------------------------------------------------------ diagnostics drawer (flag: diagnostics)
  function setDrawer(open) {
    const d = $('diag');
    const btn = $('diagBtn');
    if (!d) return;
    d.classList.toggle('open', open);
    if (btn) btn.setAttribute('aria-expanded', String(open));
    try {
      if (open) { const c = $('diagClose'); if (c) c.focus({ preventScroll: true }); } else if (btn && d.contains(document.activeElement)) btn.focus({ preventScroll: true });
    } catch (e) { /* ignore */ }
  }
  feature('drawer', () => {
    if (!flag('diagnostics')) return;
    const btn = $('diagBtn');
    const close = $('diagClose');
    if (btn) btn.addEventListener('click', () => setDrawer(!$('diag').classList.contains('open')));
    if (close) close.addEventListener('click', () => setDrawer(false));
  });

  // ------------------------------------------------------------ "Up next" (the queue, queue.js)
  feature('upNext', () => {
    const panel = $('upNext');
    let asked = 0;
    let song = null; // the song, shuffle and repeat state that "After that" was asked for
    let timer = null;
    const isOpen = () => panel.classList.contains('open');

    function row(t) {
      const li = el('li', 'q-row');
      const img = el('img', 'choice-art');
      img.alt = '';
      if (t.art) img.src = t.art;
      img.addEventListener('error', () => img.removeAttribute('src'));
      li.append(img, el('span', 'choice-title', t.name || ''), el('span', 'choice-artist', (t.artists || []).join(', ')));
      return li;
    }
    let dragging = false;
    // A row follows the pointer and the others make room. A mouse can take the row anywhere, a
    // finger only the handle: elsewhere it scrolls the list.
    function drag(li, t, e) {
      if (dragging || e.button || (e.pointerType !== 'mouse' && !e.target.closest('.q-grip')) || e.target.closest('.q-remove')) return;
      e.preventDefault(); // no text selection
      dragging = true;
      const grab = e.clientY - li.getBoundingClientRect().top;
      let y = e.clientY;
      const from = [li.parentElement, li.nextElementSibling];
      const place = () => {
        for (;;) {
          li.style.transform = '';
          const { top, height } = li.getBoundingClientRect();
          const off = y - grab - top;
          const list = li.parentElement;
          const isAfter = list === $('afterList');
          const title = $('afterTitle').getBoundingClientRect(); // no height: there is no such part now
          const line = title.top + title.height / 2 - (top + off + height / 2); // over 0: the row is above it
          const up = li.previousElementSibling;
          const down = li.nextElementSibling;
          if (up && up.classList.contains('q-mine') && off < -up.offsetHeight / 2) list.insertBefore(li, up);
          else if (isAfter && !(up && up.classList.contains('q-mine')) && line > 0) $('queueList').append(li);
          else if (down && off > down.offsetHeight / 2) list.insertBefore(down, li);
          else if (!isAfter && !down && title.height && line < 0) $('afterList').prepend(li);
          else { li.style.transform = `translateY(${off}px)`; return; }
        }
      };
      const scroll = setInterval(() => { // a long queue scrolls while the row is held at an edge
        const by = y < 80 ? -12 : y > window.innerHeight - 60 ? 12 : 0;
        if (by) { panel.scrollTop += by; place(); }
      }, 30);
      const move = (ev) => { if (ev.pointerId === e.pointerId) { y = ev.clientY; place(); } };
      const end = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        clearInterval(scroll);
        window.removeEventListener('pointermove', move);
        ['pointerup', 'pointercancel'].forEach((n) => window.removeEventListener(n, end));
        dragging = false;
        const to = [...li.parentElement.children].indexOf(li);
        // Back where it was, or only clicked: moving an "After that" song would take over Spotify's list.
        const same = from[0] === li.parentElement && from[1] === li.nextElementSibling;
        if (same || ev.type === 'pointercancel' || !ctl().queueMove(t.id || t.uri, to, li.parentElement === $('afterList'))) drawQueue();
      };
      li.classList.add('dragging');
      window.addEventListener('pointermove', move);
      ['pointerup', 'pointercancel'].forEach((n) => window.addEventListener(n, end));
    }
    // A row that can be moved and removed. `key`: an "After that" song has no id yet (spotify.js, ownItem).
    function movable(t, i, n, after) {
      const li = row(t);
      const key = t.id || t.uri;
      li.classList.add('q-mine');
      li.dataset.key = key;
      li.addEventListener('pointerdown', (e) => drag(li, t, e));
      const x = el('button', 'icon-btn q-remove', `Remove ${t.name} from ${after ? 'what follows' : 'the queue'}`);
      x.type = 'button';
      x.title = 'Remove';
      x.addEventListener('click', () => ctl().queueRemove(key));
      const grip = el('button', 'icon-btn q-grip', `Move ${t.name}, number ${i + 1} of ${n}${after ? ' after the queue' : ''}. Use the up and down arrow keys`);
      grip.type = 'button';
      grip.title = 'Drag to move';
      grip.addEventListener('keydown', (e) => {
        const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
        if (!by) return;
        e.preventDefault();
        // Past the end of one part it goes on in the other.
        const cross = after ? i + by < 0 : i + by >= n && $('afterList').children.length > 0;
        const id = ctl().queueMove(key, cross ? (after ? Infinity : 0) : Math.max(0, i + by), cross ? !after : after);
        const same = id && panel.querySelector(`[data-key="${id}"] .q-grip`);
        if (same) same.focus();
      });
      li.append(x, grip);
      return li;
    }
    let coming = []; // what follows in Spotify's own order
    function drawQueue() {
      const all = ctl().queueItems();
      const items = all.filter((t) => !t.after);
      const own = all.filter((t) => t.after);
      const after = own.length ? own : coming;
      const dock = $('dockQueue');
      dock.textContent = items.length ? `Up next (${items.length})` : 'Up next';
      dock.dataset.count = items.length || ''; // a narrow phone shows only this
      if (!isOpen() || dragging) return; // a redraw would take the row out of the hand
      const buttons = () => [...$('queueList').querySelectorAll('button'), ...$('afterList').querySelectorAll('button')];
      const focused = buttons().indexOf(document.activeElement);
      // Spotify can't give back a song it already has.
      const fill = (list, rows, isAfter) => list.replaceChildren(...rows.map((t, i) => (t.sent ? row(t) : movable(t, i, rows.length, isAfter))));
      fill($('queueList'), items, false);
      fill($('afterList'), after, true);
      $('afterPart').classList.toggle('hidden', !after.length);
      if (focused >= 0) { const b = buttons(); (b[Math.min(focused, b.length - 1)] || $('upNextClose')).focus(); }
      const waits = items.some((t) => !t.sent);
      $('queueClear').classList.toggle('hidden', !waits);
      $('queueNote').textContent = waits ? '' : items.length ? 'Spotify has this one already, so it plays next.' : 'Empty. Add a song above, or say \u201cIris, add Believer to the queue\u201d.';
    }
    // Asked only while the panel is open: everybody shares one Spotify request limit.
    async function drawAfter() {
      const id = ++asked;
      const tracks = await call('comingUp');
      if (id !== asked) return;
      coming = tracks || [];
      drawQueue();
    }
    function setUpNext(open) {
      if (open) setDrawer(false);
      panel.classList.toggle('open', open);
      $('dockQueue').setAttribute('aria-expanded', String(open));
      if (open) { drawQueue(); drawAfter(); $('upNextClose').focus({ preventScroll: true }); }
      else if (panel.contains(document.activeElement) ) $('dockQueue').focus({ preventScroll: true });
    }
    let searched = 0;
    let typing = null;
    let shown = '';
    function found(t, clear) {
      const list = t.kind === 'playlist';
      const li = row(t);
      li.classList.add('q-found');
      const button = (cls, title, play) => {
        const b = el('button', `icon-btn ${cls}`, `${title}: ${t.name}, ${(t.artists || []).join(', ')}`);
        b.type = 'button';
        b.title = title;
        b.addEventListener('click', () => {
          clear();
          const id = searched;
          const note = (message) => { if (id === searched) $('findNote').textContent = message; };
          note(list && !play ? 'Adding\u2026' : '');
          emit('iris:enqueue', { track: t, play, done: note });
          $('upNextClose').focus({ preventScroll: true }); // not the field: a phone would open its keyboard again
        });
        li.append(b);
      };
      button('q-add', list ? 'Add its songs to the queue' : 'Add to the queue', false);
      if (list) button('q-play', 'Play this playlist', true);
      return li;
    }
    function clearFind() {
      clearTimeout(typing);
      searched++;
      shown = '';
      $('queueText').value = '';
      $('findList').textContent = '';
      $('findNote').textContent = '';
    }
    function find() {
      clearTimeout(typing);
      const text = $('queueText').value.trim();
      if (!text) { clearFind(); return; }
      if (text === shown) return;
      shown = text;
      const id = ++searched;
      emit('iris:find', { text, done: (results, message) => {
        if (id !== searched) return; // an answer to older letters
        if (!results.length) shown = ''; // Enter tries again
        $('findNote').textContent = message;
        $('findList').replaceChildren(...results.map((t) => found(t, clearFind)));
      } });
    }
    // While typing, but not at every letter: everybody shares one Spotify request limit.
    $('queueText').addEventListener('input', () => {
      clearTimeout(typing);
      const text = $('queueText').value.trim();
      if (!text) clearFind();
      else if (text.length > 1) typing = setTimeout(find, 300);
    });
    $('queueFind').addEventListener('submit', (e) => { e.preventDefault(); find(); });
    $('dockQueue').addEventListener('click', () => setUpNext(!isOpen()));
    $('upNextClose').addEventListener('click', () => setUpNext(false));
    $('queueClear').addEventListener('click', () => {
      emit('iris:clearqueue');
      $('upNextClose').focus({ preventScroll: true }); // the button is gone now
    });
    $('diagBtn').addEventListener('click', () => setUpNext(false));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) setUpNext(false); });
    on('iris:queue', drawQueue);
    on('akon:state', (st) => {
      const t = st.track_window && st.track_window.current_track;
      const key = `${t && t.uri} ${st.shuffle} ${st.repeat_mode}`;
      if (key === song) return;
      song = key;
      clearTimeout(timer);
      if (isOpen()) timer = setTimeout(drawAfter, 1000); // Spotify's list needs a moment to follow
    });
  });

  // Offered only where Chrome has it and it isn't installed yet.
  feature('localSpeech', () => {
    if (typeof VoiceControl === 'undefined') return;
    const btn = $('localSpeechBtn');
    const note = $('localSpeechNote');
    VoiceControl.localSpeech().then((status) => {
      if (status === 'downloadable' || status === 'downloading') $('localSpeech').classList.remove('hidden');
    });
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Downloading…';
      const done = await VoiceControl.downloadSpeech();
      if (done) btn.remove();
      btn.disabled = false;
      btn.textContent = 'Try again';
      note.textContent = done ? 'Done. Iris now also recognises your voice on this computer.' : 'The download didn’t work. Iris keeps using online recognition.';
    });
  });

  document.addEventListener('keydown', (e) => {
    try {
      if (e.key !== 'Escape') return;
      if (!$('menu').hidden) { setMenu(false); $('menuBtn').focus(); }
      else if (body.classList.contains('ambient')) setAmbient(false);
      else if ($('diag') && $('diag').classList.contains('open')) setDrawer(false);
    } catch (err) { warn('esc', err); }
  });

  renderPill();
  renderNote();
  render();
})();
