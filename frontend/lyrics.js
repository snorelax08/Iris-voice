/**
 * Live lyrics: Iris reads along. UI layer only; stage.js decides when they are on the page.
 *
 * The line being sung opens like an eyelid, sits where the song's name was, and the 3D eye follows
 * it from left to right. Like the song names, short lines stretch wide and long ones get narrow.
 * Tapping a line moves the song there. While you talk to Iris, your words take their place.
 *
 * LRCLIB gives a time for each line, not for each word, so the eye's pace along a line is a guess
 * from its length. The words themselves are never marked, because that would claim more than we know.
 */
window.IrisLyrics = (() => {
  const LEAD = 200; // the lid needs a moment to open
  const GAP = 4000; // a shorter pause keeps the last line
  const KEY = 'iris.lyrics';
  const calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const box = () => document.getElementById('lyrics');

  let on = false;
  try { on = window.localStorage.getItem(KEY) === '1'; } catch (e) { /* private window */ }
  let hooks = { changed() {}, note() {}, position: () => 0, seek() {} }; // stage.js
  let song = null;   // { key, title, artists, seconds }
  let words = null;  // { key, timed, lines } of the song that is playing, when it has any
  let rows = [];     // one <li> for each line
  let now = -1;      // the line being sung
  let shown = false;
  let heldUntil = 0; // you scrolled: don't pull the page out of your hand
  let asked = 0;

  const available = () => window.IRIS_LIVE_LYRICS === true;

  // ------------------------------------------------------------ pure (tested in test/livelyrics.test.js)
  // Pauses become lines of their own when they are long, also the one before the first words.
  function withGaps(lines) {
    const out = [];
    if (lines.length && lines[0].text && lines[0].t > GAP) out.push({ t: 0, text: '' });
    lines.forEach((l, i) => {
      if (l.text) out.push(l);
      else if ((!lines[i + 1] || lines[i + 1].t - l.t > GAP) && !(out.length && !out[out.length - 1].text)) out.push(i ? l : { t: 0, text: '' });
    });
    return out;
  }
  function lineAt(lines, ms) {
    let i = -1;
    while (i + 1 < lines.length && lines[i + 1].t <= ms) i++;
    return i;
  }

  // ------------------------------------------------------------ the words
  async function load() {
    const id = ++asked;
    words = null;
    draw();
    if (!on || !song || !(song.seconds > 0) || !available()) return;
    const { key, title, artists, seconds } = song;
    try {
      const res = await fetch('/api/lyrics', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, artists, seconds }) });
      if (!res.ok) throw new Error(`/api/lyrics returned ${res.status}`);
      const { lyrics } = await res.json();
      if (id !== asked) return; // another song by now
      if (!lyrics) { hooks.note('No lyrics found for this song.'); return; }
      words = { key, timed: lyrics.timed, lines: lyrics.timed ? withGaps(lyrics.lines) : lyrics.lines };
      if (!words.timed) hooks.note('These lyrics have no times, so they don\u2019t follow the song. You can scroll them.');
      draw();
    } catch (err) {
      if (id !== asked) return;
      console.warn('[Iris lyrics]', err.message);
      hooks.note('The lyrics didn\u2019t load. Turn them off and on to try again.');
    }
  }
  function setSong(next) {
    // The first event of a song can come without its length: then the next one counts too.
    if ((next && next.key) === (song && song.key) && !(song && !(song.seconds > 0) && next.seconds > 0)) return;
    song = next;
    load();
  }
  function set(value) {
    if (on === value) {
      if (on && !words) load(); // "show lyrics" again after a failure tries again
      return;
    }
    on = value;
    try { window.localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
    if (!on) hooks.note('');
    load();
  }

  function draw() {
    now = -1;
    rows = [];
    const list = document.createElement('ol');
    (words ? words.lines : []).forEach((l, i) => {
      const li = document.createElement('li');
      if (!l.text) li.className = 'l-gap';
      else if (!words.timed) li.textContent = l.text;
      else {
        const b = document.createElement('button');
        b.type = 'button';
        b.tabIndex = i ? -1 : 0; // one stop for the Tab key; the arrow keys walk through the lines
        b.textContent = l.text;
        b.addEventListener('click', (e) => {
          heldUntil = 1; // over: the next tick brings the line back into place
          hooks.seek(l.t);
          tick();
          if (e.detail > 0) b.blur(); // Space goes back to play and pause
        });
        li.append(b);
      }
      rows.push(li);
      list.append(li);
    });
    if (words) {
      const by = document.createElement('li');
      by.className = 'l-by';
      by.textContent = 'Lyrics from LRCLIB';
      list.append(by);
    }
    box().classList.toggle('untimed', !!words && !words.timed);
    box().replaceChildren(list);
    box().scrollTop = 0;
    shaped = '';
    hooks.changed();
  }

  // Short lines wide, long lines narrow. All are read first and then written: one layout, not one for each.
  let shaped = '';
  function shape() {
    const width = box().clientWidth;
    const key = `${width}|${window.innerHeight}`;
    if (!width || !words || key === shaped) return;
    shaped = key;
    box().classList.add('measuring');
    const widths = rows.map((li) => (li.firstElementChild || li).scrollWidth);
    rows.forEach((li, i) => { li.style.fontStretch = `${Math.max(75, Math.min(125, Math.floor((96 * width) / (widths[i] || width))))}%`; });
    box().classList.remove('measuring');
    follow(false);
  }

  function follow(smooth) {
    if (!shown || performance.now() < heldUntil) return;
    const li = rows[Math.max(0, now)];
    if (!li || !words.timed) return;
    // A third of the way down: what comes next matters more than what was sung.
    const top = li.offsetTop - Math.max(0, (box().clientHeight - li.offsetHeight) * 0.3);
    box().scrollTo({ top, behavior: smooth && !calm() ? 'smooth' : 'auto' });
  }

  // ------------------------------------------------------------ the eye reads along
  // eye.js looks at anything with a getBoundingClientRect.
  const reader = {
    getBoundingClientRect() {
      const r = rows[now].getBoundingClientRect();
      const { t, text } = words.lines[now];
      const next = words.lines[now + 1];
      const sung = Math.min(next ? next.t - t : Infinity, 700 + text.length * 95);
      const p = Math.max(0, Math.min(1, (hooks.position() - t) / sung));
      return { left: r.left + r.width * p, top: r.top, width: 0, height: r.height };
    }
  };
  function gaze() {
    const Eye = window.IrisEye;
    if (!Eye) return;
    const reads = shown && now >= 0 && words.timed && !!words.lines[now].text && !calm();
    if (reads && !Eye.look) Eye.look = reader; // a glance at a new song or a skip goes first
    else if (!reads && Eye.look === reader) Eye.look = null;
  }

  function tick() {
    if (!words || !words.timed) return;
    const i = lineAt(words.lines, hooks.position() + LEAD);
    if (i !== now) {
      const old = rows[now];
      if (old) {
        old.classList.remove('now');
        old.removeAttribute('aria-current');
      }
      now = i;
      rows.forEach((li, n) => {
        const b = li.firstElementChild;
        if (b && b !== document.activeElement) b.tabIndex = n === Math.max(0, now) ? 0 : -1;
      });
      if (rows[now]) {
        rows[now].classList.add('now');
        rows[now].setAttribute('aria-current', 'true');
      }
      follow(true);
      hooks.line(line());
    }
    if (heldUntil && performance.now() >= heldUntil) { heldUntil = 0; follow(true); }
    gaze();
  }
  const line = () => (words && words.timed && now >= 0 ? words.lines[now].text : '');

  function show(value) {
    if (shown === value) return;
    shown = value;
    if (shown) { heldUntil = 0; tick(); follow(false); }
    gaze();
  }

  function init(h) {
    hooks = Object.assign(hooks, h);
    const el = box();
    ['wheel', 'touchmove'].forEach((n) => el.addEventListener(n, () => { heldUntil = performance.now() + 4000; }, { passive: true }));
    el.addEventListener('keydown', (e) => {
      const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      const at = rows.indexOf(document.activeElement && document.activeElement.parentElement);
      if (!by || at < 0) return;
      e.preventDefault();
      let to = at + by;
      while (rows[to] && !rows[to].firstElementChild) to += by;
      if (!rows[to]) return;
      heldUntil = performance.now() + 4000;
      rows[to].firstElementChild.focus();
    });
    // The Hindi letters' font comes when the first such line is drawn, and has other widths.
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { shaped = ''; if (shown) shape(); });
    setInterval(() => { if (words && on && (!document.hidden || (window.IrisWidget && window.IrisWidget.isOpen()))) tick(); }, 100); // the mini player shows the line too
  }

  return { init, available, set, setSong, show, shape, line, isOn: () => on, ready: () => on && !!words && !!song && words.key === song.key, withGaps, lineAt };
})();
