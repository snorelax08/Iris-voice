/**
 * Iris mini player (flag: widget): a small window for playback that stays on top of other windows.
 *
 * It uses Document Picture-in-Picture (Chrome and Edge on a computer; elsewhere its button never
 * shows). The tab stays the one that plays. This window only copies what the page already shows and
 * presses the page's own buttons, so there is no second player here. Chrome opens it only after a
 * click and closes it with the tab.
 *
 * Where the browser has no such window (every phone), the same parts fill the page instead: dark, larger,
 * opened from the menu, by a tap on the cover, or by the first song at "/?player". The page's own buttons still
 * do the work.
 *
 * Three looks, one set of parts: the sleeve, the folder and the turntable. stage.css places the parts
 * in a fixed size, and fit() scales that size to the window. The choice is kept in this browser.
 */
window.IrisWidget = (() => {
  const $ = (id) => document.getElementById(id);
  const btn = $('widgetBtn');
  const pip = window.documentPictureInPicture;
  let win = null;
  const api = { isOpen: () => !!win };
  if (!btn || (window.IRIS_FLAGS || {}).widget === false) return api;

  const KEY = 'iris.widget';
  const LOOKS = { sleeve: [320, 386], folder: [380, 300], table: [320, 416] };
  const FULL = { tall: [352, 590], wide: [704, 320] }; // on a phone: upright and on its side, the same for every look
  const NAMES = Object.keys(LOOKS);
  let look = NAMES[0];
  try { if (LOOKS[localStorage.getItem(KEY)]) look = localStorage.getItem(KEY); } catch (e) { /* private window */ }

  const HTML = `
    <main class="w">
      <svg class="w-folder" viewBox="0 0 380 300" aria-hidden="true">
        <path class="w-back" d="M170 14H348Q368 14 368 34V90H170Z"/>
        <path class="w-front" d="M12 30Q12 10 32 10H190C216 10 214 48 248 48H346Q368 48 368 70V268Q368 288 346 288H34Q12 288 12 266Z"/>
      </svg>
      <canvas class="w-deck" width="960" height="900" aria-hidden="true"></canvas>
      <div class="w-glass"></div>
      <div class="w-record" aria-hidden="true"><canvas class="w-disc" width="900" height="900"></canvas><div class="w-label"><img alt="" /></div></div>
      <svg class="w-arm" viewBox="0 0 40 230" aria-hidden="true">
        <defs><linearGradient id="metal"><stop offset="0" stop-color="#6b7077"/><stop offset=".4" stop-color="#f6f7f8"/><stop offset="1" stop-color="#5a5e65"/></linearGradient></defs>
        <circle cx="20" cy="20" r="19" fill="#26282c"/><circle cx="20" cy="20" r="13" fill="#7d838a"/><circle cx="20" cy="20" r="9" fill="#cdd1d5"/>
        <rect x="11" y="-8" width="18" height="17" rx="2" fill="url(#metal)" transform="translate(0 8)"/>
        <path d="M20 20V120Q20 160 15 190L13 204" fill="none" stroke="#3b3e43" stroke-width="5.4" stroke-linecap="round"/>
        <path d="M20 20V120Q20 160 15 190L13 204" fill="none" stroke="#c3c7cc" stroke-width="3.6" stroke-linecap="round"/>
        <path d="M19.300 20V120Q19.300 160 14.300 190" fill="none" stroke="#fff" stroke-width="1"/>
        <g transform="translate(12 212) rotate(11)"><rect x="-6" y="-12" width="12" height="25" rx="2" fill="url(#metal)"/><rect x="-3.500" y="1" width="7" height="9" rx="1" fill="#17181b"/></g>
      </svg>
      <img class="w-art" alt="Album cover" />
      <div class="w-lines" aria-hidden="true"><p class="w-now"></p><p class="w-then"></p></div>
      <p class="w-tab"></p>
      <div class="w-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
      <p class="w-title"></p>
      <p class="w-artist"></p>
      <input class="w-seek" type="range" min="0" step="1000" aria-label="Position in song" />
      <div class="w-time"><span class="w-elapsed"></span><span class="w-total"></span></div>
      <div class="w-ctrl">
        <button class="t-btn t-prev" type="button" aria-label="Previous track"></button>
        <button class="t-btn t-play" type="button"></button>
        <button class="t-btn t-next" type="button" aria-label="Next track"></button>
      </div>
      <button class="w-switch" type="button" tabindex="-1" aria-hidden="true" title="Start or stop"></button>
      <input class="w-vol" type="range" min="0" max="100" step="1" aria-label="Volume" title="Volume" />
      <a class="spotify" target="_blank" rel="noopener" aria-label="Open this song on Spotify"><img src="${new URL('spotify-logo.png', location.href)}" width="86" height="24" alt="Spotify" /></a>
      <button class="w-close icon-btn" type="button">Close the player</button>
      <button class="w-look" type="button" aria-label="Change the look" title="Change the look"></button>
    </main>`;

  async function open() {
    try {
      win = await pip.requestWindow({ width: LOOKS[look][0], height: LOOKS[look][1] });
    } catch (err) {
      console.warn('[Iris widget]', err);
      if (window.showToast) window.showToast('The mini player could not open. Try again.', 'error', 4500);
      return;
    }
    const doc = win.document;
    doc.documentElement.lang = 'en';
    doc.title = 'Iris';
    // The page's own style sheet, copied: nothing to wait for, so no flash of a bare window.
    const style = doc.createElement('style');
    style.textContent = [...document.styleSheets].flatMap((sheet) => {
      try { return [...sheet.cssRules].map((r) => r.cssText); } catch (e) { return []; } // another site's sheet
    }).join('\n');
    doc.head.append(style);
    doc.body.classList.add('widget');
    build(win, doc.body, false);
  }

  // ---- in the page, over everything but the short messages (toasts)
  let sheet = null;
  function openPage() {
    if (sheet) return;
    const from = document.activeElement;
    const rest = [...document.body.children].filter((el) => !el.matches('script, .toasts') && !el.inert);
    sheet = document.createElement('div');
    sheet.className = 'player';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Player');
    document.body.append(sheet);
    rest.forEach((el) => { el.inert = true; }); // behind the player: no taps, no Tab key
    document.body.classList.add('player-open');
    const stop = build(window, sheet, true);
    const close = () => {
      if (!sheet) return;
      stop();
      document.removeEventListener('keydown', escape, true);
      watch.disconnect();
      sheet.remove();
      sheet = null;
      rest.forEach((el) => { el.inert = false; });
      document.body.classList.remove('player-open');
      if (from && from.focus) from.focus({ preventScroll: true });
    };
    // Iris has a question, or the account is gone: the page has to be seen.
    const watch = new MutationObserver(() => { if (document.body.matches('.has-choices, :not(.signed-in)')) close(); });
    watch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    sheet.querySelector('.w-close').addEventListener('click', close);
    // On the document: after a tap nothing in the player has the focus.
    const escape = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', escape, true);
    sheet.querySelector('.w-close').focus({ preventScroll: true });
  }

  // ---- the parts CSS can't draw: grooves and light on the record, brushed metal
  function drawRecord(canvas) {
    const g = canvas.getContext('2d');
    const R = canvas.width / 2;
    const ring = (r) => { g.beginPath(); g.arc(R, R, r, 0, 7); };
    ring(R);
    g.fillStyle = '#0c0c0e';
    g.fill();
    g.save();
    g.clip();
    for (let r = R * 0.42; r < R - 3; r += 4.6) {
      ring(r);
      g.lineWidth = 2;
      g.strokeStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.08})`;
      g.stroke();
    }
    [0.6, 0.79].forEach((k) => { ring(R * k); g.lineWidth = 7; g.strokeStyle = '#050506'; g.stroke(); });
    const light = g.createConicGradient(0.35, R, R);
    [[0, 0], [0.06, 0.34], [0.1, 0.1], [0.15, 0], [0.45, 0], [0.5, 0.05], [0.56, 0.4], [0.61, 0.13], [0.67, 0], [1, 0]].forEach(([at, a]) => light.addColorStop(at, `rgba(255,255,255,${a})`));
    g.fillStyle = light;
    g.fillRect(0, 0, 2 * R, 2 * R);
    g.restore();
    ring(R - 1.5);
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(255,255,255,0.2)';
    g.stroke();
  }
  function drawDeck(canvas, dark) {
    const g = canvas.getContext('2d');
    g.scale(3, 3);
    const metal = g.createLinearGradient(0, 0, 320, 300);
    (dark ? ['#2b2d32', '#1b1c20', '#232529', '#131417'] : ['#c6cdd2', '#abb4ba', '#bcc4c9', '#99a2a9']).forEach((c, i) => metal.addColorStop(i / 3, c));
    g.fillStyle = metal;
    g.fillRect(0, 0, 320, 300);
    for (let i = 0; i < 2600; i++) { // brushed: many faint short lines, all the same way
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '40,50,60'},${Math.random() * (dark ? 0.03 : 0.09)})`;
      g.fillRect(Math.random() * 360 - 40, Math.random() * 300, 20 + Math.random() * 90, 0.5);
    }
    (dark ? [[125, '#08080a'], [123, '#4a4d54'], [121, '#17181b'], [115, '#060607']] : [[125, '#7b848b'], [122, '#e3e7ea'], [118, '#8a939a'], [115, '#303337']]).forEach(([r, c]) => { g.beginPath(); g.arc(146, 138, r, 0, 7); g.fillStyle = c; g.fill(); });
  }

  // The arm's angle for a place in the song (0 to 1; null = beside the record). The needle is 212 px
  // below the pivot at (276, 48), a little to the left; the record's middle is at (146, 138).
  function armAngle(p) {
    if (p === null) return 0;
    const dx = 146 - 276;
    const dy = 138 - 48;
    const d = Math.hypot(dx, dy);
    const L = Math.hypot(-9, 197);
    const r = 104 - p * 50; // from the outer groove to the label
    const toMiddle = Math.atan2(dy, dx);
    const off = Math.acos((d * d + L * L - r * r) / (2 * d * L));
    return ((toMiddle - off - Math.atan2(197, -9)) * 180) / Math.PI;
  }

  // Fills `host` with the player and keeps it in step with the page. Returns what stops it.
  function build(w, host, full) {
    const doc = host.ownerDocument;
    host.innerHTML = HTML;
    const q = (sel) => host.querySelector(sel);
    const root = q('.w');
    const seek = q('.w-seek');
    const vol = q('.w-vol');
    let dragging = false;
    let turning = false; // the volume
    drawRecord(q('.w-disc'));
    drawDeck(q('.w-deck'), full);
    root.classList.toggle('full', full);
    if (!full) q('.w-close').remove();

    // ---- what the page says
    const text = (sel, t) => { const el = q(sel); if (el.textContent !== t) { el.textContent = t; el.title = t; } };
    function draw() {
      if (stopped) return;
      const page = document.body.classList;
      const colours = document.documentElement.style;
      if (!full) ['--bg', '--ink', '--accent'].forEach((k) => doc.documentElement.style.setProperty(k, colours.getPropertyValue(k)));
      const song = page.contains('has-track');
      const playing = song && $('dockPlay').classList.contains('is-playing');
      root.classList.toggle('has-song', song);
      root.classList.toggle('playing', playing);
      text('.w-title', song ? $('dockName').textContent : 'Nothing playing');
      text('.w-artist', song ? $('dockArtist').textContent : 'Pick a song in Iris');
      q('.t-play').classList.toggle('is-playing', playing);
      q('.t-play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
      const art = (song && $('artImg').getAttribute('src')) || '';
      [q('.w-art'), q('.w-label img')].forEach((img) => {
        img.hidden = !art;
        if (art && img.getAttribute('src') !== art) img.src = art;
      });
      q('.spotify').href = $('spotifyLink').href;
      words(song);
      time();
    }
    // The line being sung, when lyrics are on in the page (lyrics.js).
    function words(song) {
      const now = song && window.IrisLyrics && window.IrisLyrics.ready() ? document.querySelector('#lyrics li.now') : null;
      const then = now && now.nextElementSibling;
      root.classList.toggle('has-lines', !!now);
      text('.w-now', now ? now.textContent || '♪' : '');
      text('.w-then', then && !then.classList.contains('l-by') ? then.textContent : '');
      q('.w-now').classList.toggle('long', q('.w-now').textContent.length > 42);
    }
    function time() {
      if (!turning) vol.value = $('dockVol').value;
      if (dragging) return;
      const s = $('dockSeek');
      seek.max = s.max;
      seek.value = s.value;
      seek.setAttribute('aria-valuetext', s.getAttribute('aria-valuetext') || '');
      text('.w-elapsed', $('dockElapsed').textContent);
      text('.w-total', $('dockTotal').textContent);
      moved();
    }
    function moved() {
      const p = Math.min(1, seek.value / (seek.max || 1));
      seek.style.setProperty('--p', `${100 * p}%`);
      const left = Math.max(0, Math.round((seek.max - seek.value) / 1000));
      text('.w-tab', !root.classList.contains('has-song') ? 'Iris' : root.classList.contains('playing') ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left` : 'Paused');
      q('.w-arm').style.transform = `rotate(${armAngle(root.classList.contains('playing') ? p : null)}deg)`;
    }

    // ---- the look, and its size in this window
    const size = () => (!full ? LOOKS[look] : host.clientWidth > host.clientHeight ? FULL.wide : FULL.tall);
    function fit() {
      const [W, H] = size();
      const css = full && getComputedStyle(host); // its padding keeps clear of the notch and the home bar
      const [t, r, b, l] = ['Top', 'Right', 'Bottom', 'Left'].map((side) => (css ? parseFloat(css[`padding${side}`]) : 0));
      const width = (full ? host.clientWidth : w.innerWidth) - l - r;
      const height = (full ? host.clientHeight : w.innerHeight) - t - b;
      const k = Math.min(width / W, height / H, full ? 1.6 : Infinity) || 1;
      root.style.width = `${W}px`;
      root.style.height = `${H}px`;
      root.classList.toggle('wide', full && W > H);
      root.style.transform = `translate(${l + (width - W * k) / 2}px, ${t + (height - H * k) / 2}px) scale(${k})`;
    }
    function dress() {
      NAMES.forEach((n) => root.classList.toggle(`look-${n}`, n === look));
      fit();
    }
    q('.w-look').addEventListener('click', () => {
      const k = Math.min(w.innerWidth / LOOKS[look][0], w.innerHeight / LOOKS[look][1]);
      look = NAMES[(NAMES.indexOf(look) + 1) % NAMES.length];
      try { localStorage.setItem(KEY, look); } catch (e) { /* private window */ }
      dress();
      if (full) return;
      // Same scale, the new look's shape. Chrome allows this only right after a click, as here.
      try { w.resizeTo(Math.round(LOOKS[look][0] * k) + w.outerWidth - w.innerWidth, Math.round(LOOKS[look][1] * k) + w.outerHeight - w.innerHeight); } catch (e) { /* it stays scaled */ }
    });

    // ---- the page's own buttons do the work
    const press = (sel, id) => q(sel).addEventListener('click', () => $(id).click());
    press('.t-prev', 'dockPrev');
    press('.t-play', 'dockPlay');
    press('.t-next', 'dockNext');
    press('.w-switch', 'dockPlay');
    const pass = (from, id, ...events) => {
      $(id).value = from.value;
      events.forEach((n) => $(id).dispatchEvent(new Event(n)));
    };
    seek.addEventListener('input', () => { dragging = true; moved(); });
    seek.addEventListener('change', () => { dragging = false; pass(seek, 'dockSeek', 'input', 'change'); });
    vol.addEventListener('input', () => { turning = true; pass(vol, 'dockVol', 'input'); });
    vol.addEventListener('change', () => { turning = false; });
    // The page's playback shortcuts work in the small window too (in the page they already do).
    if (!full) doc.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.target.closest && e.target.closest('input, a, button')) return;
      const id = { ' ': 'dockPlay', ArrowLeft: 'dockPrev', ArrowRight: 'dockNext' }[e.key];
      if (!id) return;
      e.preventDefault();
      $(id).click();
    });
    // A clicked button would keep Space for itself.
    host.addEventListener('click', (e) => { if (e.detail > 0 && e.target.blur) e.target.blur(); });

    // ---- follow the page until the window closes
    let stopped = false;
    let queued = false;
    const later = () => {
      if (queued) return;
      queued = true;
      Promise.resolve().then(() => { queued = false; draw(); });
    };
    const mo = new MutationObserver(later);
    mo.observe($('col'), { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class', 'src', 'href'] });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    const clock = setInterval(time, 250);
    w.addEventListener('resize', fit);
    dress();
    draw();
    const stop = () => {
      stopped = true;
      mo.disconnect();
      clearInterval(clock);
      w.removeEventListener('resize', fit);
    };
    if (!full) {
      w.addEventListener('pagehide', () => {
        stop();
        if (win === w) win = null;
        btn.setAttribute('aria-pressed', String(!!win));
      });
      btn.setAttribute('aria-pressed', 'true');
    }
    return stop;
  }

  if (!pip) {
    const item = $('playerBtn');
    item.hidden = false;
    item.addEventListener('click', () => { $('menuBtn').click(); openPage(); }); // the first closes the menu
    $('artBox').classList.add('opens');
    $('artBox').addEventListener('click', openPage);
    // The iPhone tile opens "/?player". A fresh page has no song yet, so the record comes with the first one.
    if (new URLSearchParams(location.search).has('player')) {
      const ready = () => document.body.matches('.signed-in.has-track') && (openPage(), true);
      const mo = new MutationObserver(() => { if (ready()) mo.disconnect(); });
      if (!ready()) mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    return api;
  }

  btn.hidden = false;
  btn.addEventListener('click', (e) => {
    if (win) win.close(); else open();
    if (e.detail > 0) btn.blur(); // keep Space and the arrows for the player
  });
  return api;
})();
