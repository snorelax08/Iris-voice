/**
 * Iris — the welcome (flag: welcome). Runs once, after the first Spotify sign-in: a name, up to
 * five artists, a few songs for each of four moods, then "Iris, play ...".
 *
 *  - The eye (own-eye.js) is shut until there is a name, half asleep while you pick, and wakes on
 *    Finish in the colours of the pictures you picked. Those colours come from pigment.js.
 *  - Names and pictures come from Spotify through GET /api/suggest.
 *  - The picks stay in this browser (localStorage). Mood requests send them along, and
 *    backend/music/discovery.js builds the 20 songs around them.
 *  - The microphone is asked for only at "Now say". The first command hands over to the normal page.
 */
window.IrisWelcome = (() => {
const $ = (id) => document.getElementById(id);
const Eye = window.IrisOwnEye;
const PROFILE = 'iris.profile'; // finished
const DRAFT = 'iris.welcome';   // on the way
const MOODS = [
  { id: 'happy', title: 'Happy', sub: 'Two or three songs you play when you’re happy.' },
  { id: 'sad', title: 'Sad', sub: 'Two or three for when you’re sad.' },
  { id: 'chill', title: 'Chill', sub: 'Two or three for slowing down.' },
  { id: 'energy', title: 'Energy', sub: 'Two or three that get you moving.' }
];
const STEPS = ['name', 'artists', ...MOODS.map((m) => m.id), 'say'];
const MAX = { artists: 5, happy: 3, sad: 3, chill: 3, energy: 3 };

// ---------------------------------------------------------------- what is kept
const blank = () => ({ seed: Math.floor(Math.random() * 4294967296), step: 0, name: '', picks: { artists: [], happy: [], sad: [], chill: [], energy: [] } });
function read(key) {
  try {
    const x = JSON.parse(localStorage.getItem(key));
    return x && x.picks && Object.keys(MAX).every((k) => Array.isArray(x.picks[k])) && STEPS[x.step] ? x : null;
  } catch (e) { return null; }
}
function write(key, value) {
  try { if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key); } catch (e) { /* private window: it lasts until the reload */ }
}
const enabled = !!Eye && (window.IRIS_FLAGS || {}).welcome !== false;
const old = read(PROFILE);
const due = enabled && (!old || !!read(DRAFT));
let S = (due ? read(DRAFT) : old) || blank();
let active = false;  // the welcome is on screen
let waiting = false; // it is over, but nothing has played yet
const at = () => STEPS[S.step];
const save = () => { if (at() === 'say') { write(PROFILE, S); write(DRAFT, null); } else write(DRAFT, S); };

// ---------------------------------------------------------------- the eye
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
const pictures = (list) => list.map((p) => p.px).filter(Boolean);
/** What the picks make of the eye. `from` is where on the page the colour came from. */
function develop(from, instant) {
  const list = Object.values(S.picks).flat(), n = S.picks.artists.length, done = at() === 'say';
  const grow = done ? 1 : 0.10 + 0.62 * (1 - Math.exp(-n * 0.55)) + 0.28 * Math.min(1, (list.length - n) / 8);
  const colours = list.length || done ? window.IrisPigment.fromPicks(Object.fromEntries(Object.entries(S.picks).map(([k, v]) => [k, pictures(v)]))) : undefined;
  Eye.develop({ grow, colours, nudges: list.map((p) => (hash(p.name) % 1000) / 1000), at: from }, instant);
}
/** A photo or cover as 16 colours, or null when it can't be read. */
function pixels(url) {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    setTimeout(() => resolve(null), 6000);
    img.crossOrigin = 'anonymous';
    img.onerror = () => resolve(null);
    img.onload = () => {
      try {
        const c = document.createElement('canvas'), out = [];
        c.width = c.height = 32;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, 32, 32);
        for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
          const d = g.getImageData(x * 8, y * 8, 8, 8).data, sum = [0, 0, 0];
          for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
          out.push(sum.map((v) => Math.round(v / 64 / 255 * 1000) / 1000));
        }
        resolve(out);
      } catch (err) { resolve(null); }
    };
    img.src = url;
  });
}

const el = { root: $('welcome'), col: $('wCol'), big: $('wBig'), sub: $('wSub'), picks: $('wPicks'), form: $('wForm'), box: $('wBox'), label: $('wBoxLabel'), under: $('wUnder'), list: $('wList'), acts: $('wActs'), live: $('wLive') };

// ---------------------------------------------------------------- picks
const same = (a, b) => a.uri === b.uri;
async function add(item) {
  const group = at(), list = S.picks[group];
  if (!list || list.length >= MAX[group] || list.some((p) => same(p, item))) return;
  const p = { uri: item.uri, name: item.name, art: item.art };
  if (item.artists) p.artists = item.artists;
  list.push(p);
  save();
  el.live.textContent = `${p.name} added`;
  el.box.value = '';
  cursor = 0; arrowed = false;
  drawPicks(); drawList(); drawActs(); lids();
  const r = el.picks.lastElementChild.getBoundingClientRect();
  if (list.length >= MAX[group]) el.acts.querySelector('.go').focus({ preventScroll: true });
  p.px = await pixels(p.art);
  if (!Object.values(S.picks).some((l) => l.includes(p))) return; // taken out again meanwhile
  save();
  if (p.px && active) Eye.see([1, 4, 6, 11, 14].map((i) => p.px[i]));
  develop(at() === group ? { x: r.left + 16, y: r.top + r.height / 2 } : null);
}
function drop(p) {
  const group = at();
  S.picks[group] = S.picks[group].filter((x) => x !== p);
  save();
  el.live.textContent = `${p.name} removed`;
  drawPicks(); drawList(); drawActs(); lids(); develop();
  el.box.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- suggestions
const found = new Map(); // query -> items, or { error }
let cursor = 0, arrowed = false, shown = [], enter = false, typing = null;
const typed = () => el.box.value.trim();
/** The search behind the current step and text. */
function query() {
  const q = new URLSearchParams({ type: at() === 'artists' ? 'artist' : 'track' });
  if (typed()) q.set('q', typed());
  else if (at() !== 'artists') { q.set('mood', at()); S.picks.artists.forEach((a) => q.append('artist', a.name)); }
  return q.toString();
}
async function search(q) {
  if (found.has(q)) return;
  found.set(q, null); // on its way
  let answer;
  try {
    const res = await fetch(`/api/suggest?${q}`);
    answer = res.ok ? (await res.json()).items : { error: res.status };
  } catch (err) { answer = { error: 0 }; }
  if (Array.isArray(answer)) found.set(q, answer); else found.delete(q); // try again next time
  if (!active || !MAX[at()] || query() !== q) return;
  if (Array.isArray(answer)) drawList(); else say(answer.error === 401 ? 'You’re signed out of Spotify. Reload the page and connect again.' : 'Spotify didn’t answer. Type again to retry.');
}
function say(text) { // a line where the suggestions would be
  shown = []; enter = false;
  const li = document.createElement('li');
  li.className = 'none'; li.textContent = text;
  el.list.replaceChildren(li);
  el.live.textContent = text;
}
function art(url) {
  const i = document.createElement('img');
  i.alt = ''; i.crossOrigin = 'anonymous'; i.width = i.height = 32;
  if (url) i.src = url;
  i.addEventListener('error', () => i.removeAttribute('src'));
  return i;
}
function drawList() {
  const group = at(), max = MAX[group], open = !!max && S.picks[group].length < max;
  el.form.hidden = group === 'say';
  el.under.hidden = !max;
  el.box.disabled = !!max && !open;
  el.box.placeholder = el.label.textContent = group === 'name' ? 'Your name' : !open ? (max === 5 ? 'That’s all five.' : 'That’s all three.') : max === 5 ? 'Type an artist' : 'Type a song';
  if (!open) { shown = []; el.list.replaceChildren(); el.box.removeAttribute('aria-activedescendant'); return; }
  const q = query(), items = found.get(q);
  if (!items) { // keep what is there until the answer comes
    clearTimeout(typing);
    typing = setTimeout(() => search(q), typed() ? 220 : 0);
    if (!typed()) { shown = []; el.list.replaceChildren(); }
    return;
  }
  // A song picked for one mood is not offered for the next, unless they ask for it.
  const taken = typed() ? S.picks[group] : Object.values(S.picks).flat();
  const free = items.filter((x) => !taken.some((p) => same(p, x)));
  if (!free.length && typed()) return say(items.length ? 'Already picked.' : `Nothing on Spotify for “${typed()}”.`);
  shown = free.slice(0, Math.max(1, Math.min(5, Math.floor(el.list.clientHeight / 44))));
  cursor = Math.min(cursor, Math.max(0, shown.length - 1));
  el.list.replaceChildren(...shown.map((x, i) => {
    const li = document.createElement('li'), a = document.createElement('span');
    li.id = `wOpt${i}`; li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === cursor && (!!typed() || arrowed)));
    a.textContent = x.name;
    li.append(art(x.art), a);
    if (x.artists) { const b = document.createElement('small'); b.textContent = x.artists.join(', '); li.append(b); }
    li.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the cursor in the text field
    li.addEventListener('click', () => add(x));
    return li;
  }));
  if (shown.length && (typed() || arrowed)) el.box.setAttribute('aria-activedescendant', `wOpt${cursor}`); else el.box.removeAttribute('aria-activedescendant');
  if (enter) { enter = false; if (shown[cursor]) add(shown[cursor]); } // Enter came before the answer
}
function drawPicks() {
  el.picks.replaceChildren(...(S.picks[at()] || []).map((p) => {
    const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('span');
    b.type = 'button'; n.textContent = p.name;
    if (p.art) b.append(art(p.art));
    b.append(n);
    b.setAttribute('aria-label', `Remove ${p.name}`);
    b.addEventListener('click', () => drop(p));
    li.append(b);
    return li;
  }));
}
function button(text, cls, fn) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = text; b.className = cls; b.addEventListener('click', fn);
  return b;
}
function drawActs() {
  const id = at();
  if (id === 'say') return;
  const ready = id === 'name' ? !!typed() : S.picks[id].length > 0;
  const go = button(id === 'energy' ? 'Finish' : 'Continue', `go${ready ? ' ready' : ''}`, next);
  go.disabled = !ready;
  const kids = [go];
  // Skipping the last mood finishes too.
  if (!ready) kids.push(button('Skip', '', next));
  if (S.step > 0) {
    kids.push(button('Back', '', () => step(S.step - 1)));
    const c = document.createElement('span');
    c.id = 'wCount';
    c.textContent = id === 'artists' ? `${S.picks.artists.length} of 5` : `Mood ${S.step - 1} of 4`;
    kids.push(c);
  } else if (old) kids.push(button('Keep what I had', '', () => { write(DRAFT, null); location.reload(); }));
  el.acts.replaceChildren(...kids);
}

// ---------------------------------------------------------------- steps
function next() {
  if (at() === 'name') S.name = typed();
  step(S.step + 1);
}
let moving = 0;
function step(to) {
  const id = ++moving, was = S.step;
  clearTimeout(typing); enter = false;
  el.col.classList.add('away');
  S.step = to;
  save();
  if (at() === 'say') { // Finish: shut, a second of black, then open in the colours the picks made
    if (document.activeElement) document.activeElement.blur();
    Eye.wake(() => {
      develop(null, true); lids(); draw();
      setTimeout(() => { el.col.classList.remove('away'); waiting = true; startVoice(); }, 650);
    });
    return;
  }
  if (to > was && was > 0) Eye.blink();
  setTimeout(() => { if (id === moving) { draw(); el.col.classList.remove('away'); } }, 300);
  lids(); develop();
}
function draw() {
  const id = at(), mood = MOODS.find((m) => m.id === id);
  el.col.classList.toggle('end', id === 'say');
  el.col.classList.toggle('pick', !!MAX[id]);
  el.box.value = id === 'name' ? S.name : '';
  cursor = 0; arrowed = false;
  if (id === 'name') { el.big.textContent = 'I’m Iris.'; el.sub.textContent = 'What should I call you?'; }
  if (id === 'artists') { el.big.textContent = 'Who do you never skip?'; el.sub.textContent = S.name ? `Up to five artists, ${S.name}.` : 'Up to five artists.'; }
  if (mood) { el.big.textContent = mood.title; el.sub.textContent = mood.sub; }
  el.box.setAttribute('enterkeyhint', id === 'name' ? 'next' : 'done');
  for (const [k, v] of [['role', 'combobox'], ['aria-controls', 'wList'], ['aria-expanded', 'true'], ['aria-autocomplete', 'list']]) {
    if (id === 'name') el.box.removeAttribute(k); else el.box.setAttribute(k, v);
  }
  el.list.replaceChildren();
  drawPicks(); drawActs(); drawList();
  if (id === 'say') drawSay();
  // On a phone the keyboard would cover the eye before anyone has seen it, so wait for a tap there.
  if (window.matchMedia('(pointer: fine)').matches && !el.form.hidden) el.box.focus({ preventScroll: true }); else el.big.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- "Now say"
let startVoice = () => {};
const target = () => {
  const song = MOODS.map((m) => S.picks[m.id][0]).find(Boolean);
  return S.picks.artists[0] ? S.picks.artists[0].name : song ? song.name : 'something happy';
};
const canHear = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
function drawSay(problem) {
  const t = target();
  el.big.style.setProperty('--fit', Math.max(0.72, Math.min(1, 11.5 / t.length))); // long names stay clear of the eye
  el.big.textContent = `“Iris, play ${t}”`;
  el.sub.textContent = canHear ? 'Now say' : 'In Chrome or Edge you would say';
  const hint = document.createElement('p'), row = document.createElement('div');
  hint.className = 'by'; row.className = 'row';
  hint.textContent = problem || 'Or any other song.';
  const tap = button('Play it for me', canHear && !problem ? '' : 'go ready', () => window.dispatchEvent(new CustomEvent('iris:command', { detail: { text: `play ${t}` } })));
  if (problem) row.append(button('Try the microphone again', '', () => startVoice()));
  row.prepend(tap);
  el.acts.replaceChildren(hint, row);
}
const on = (name, fn) => window.addEventListener(name, (e) => { if (active && at() === 'say') fn(e.detail || {}); });
on('akon:phase', ({ phase, reason }) => {
  if (phase === 'listening') el.sub.textContent = 'Listening';
  else if (phase === 'off' && reason === 'blocked') drawSay('The microphone is blocked. Allow it next to the address bar, then try again.');
  else if (phase === 'off' && reason === 'no-mic') drawSay('No microphone found. Plug one in, or choose it in your system settings.');
  else if (phase === 'idle') drawSay();
});
on('akon:hearing', ({ text }) => { if (text) el.sub.textContent = text; });
on('iris:near-miss', ({ text }) => { el.sub.textContent = `I heard “${String(text).slice(0, 48)}”. Start with “Iris”.`; });
on('akon:heard', leave); // from here on it is the normal page
window.addEventListener('akon:match', () => { waiting = false; });

function leave() {
  active = false;
  Eye.guide = null; Eye.look = null;
  document.body.classList.remove('welcoming');
  el.root.hidden = true;
  $('firstRun').classList.add('hidden'); // its three steps have just been done
  try { localStorage.setItem('iris.firstRunDone', '1'); } catch (e) { /* ignore */ }
  window.dispatchEvent(new Event('resize')); // stage.js lays its page out
}

// ---------------------------------------------------------------- where things sit
function lids() {
  const id = at(), n = S.picks.artists.length;
  Eye.guide = {
    drowsy: id !== 'say',
    open: id === 'name' ? (active && typed() ? 0.24 : 0) : id === 'artists' ? 0.46 + 0.02 * n : id === 'say' ? 1.06 : 0.56
  };
  if (active) place();
}
const wide = () => window.innerWidth > 820 && window.innerWidth > window.innerHeight; // as in welcome.css
/** Called by layout() in stage.js while the welcome is on screen. */
function place() {
  const vv = window.visualViewport, W = window.innerWidth, H = Math.min(window.innerHeight, vv ? vv.height : window.innerHeight);
  const end = at() === 'say' ? 1.06 : 1;
  el.root.style.setProperty('--vh', `${H}px`);
  el.root.style.setProperty('--top', `${H * (H <= 800 && MAX[at()] ? 0.4 : 0.5)}px`);
  Object.assign(Eye.goal, wide()
    ? { x: W * 0.755, y: H * 0.5, R: Math.min(H * 0.38, W * 0.202) * end }
    : { x: W / 2, y: H * 0.21, R: Math.min(W * 0.29, H * 0.165) * end });
  Eye.resize();
}
function watch() { // the eye follows the text cursor
  const r = el.box.getBoundingClientRect();
  Eye.look = r.width && document.activeElement === el.box ? { x: r.left + Math.min(r.width, 30 + el.box.value.length * 13), y: r.top + r.height / 2 } : null;
}

function listen() {
  el.form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (at() === 'name') { if (typed()) next(); return; }
    if (typed()) { if (found.get(query())) { if (shown[cursor]) add(shown[cursor]); } else enter = true; }
    else if (arrowed && shown[cursor]) add(shown[cursor]);
    else if (S.picks[at()].length) next();
  });
  el.box.addEventListener('input', () => {
    cursor = 0; arrowed = false; enter = false;
    if (at() === 'name') { S.name = typed(); drawActs(); lids(); } else drawList();
    watch();
  });
  el.box.addEventListener('keydown', (e) => {
    if (!shown.length || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    if (typed() || arrowed) cursor = (cursor + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
    arrowed = true;
    [...el.list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === cursor)));
    el.box.setAttribute('aria-activedescendant', `wOpt${cursor}`);
  });
  for (const ev of ['focus', 'blur']) el.box.addEventListener(ev, watch);
  // Space, L and the arrow keys belong to the normal page.
  document.addEventListener('keydown', (e) => { if (active && !el.root.contains(e.target)) e.stopPropagation(); }, true);
  el.root.addEventListener('keydown', (e) => e.stopPropagation());
  const resized = () => { if (active) { place(); if (MAX[at()]) drawList(); } };
  window.addEventListener('resize', resized);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resized);
}

/** app.js, once signed in. true: the welcome is on, and it starts the microphone itself when it needs it. */
function begin(voice) {
  if (!due || active) return active;
  startVoice = voice;
  active = true;
  document.body.classList.add('welcoming');
  document.body.classList.toggle('no-own-eye', !document.body.classList.contains('eye-3d'));
  el.root.hidden = false;
  listen(); lids(); draw(); watch();
  return true;
}

if (enabled) {
  Eye.birth(S.seed);
  if (S.step) develop(null, true);
  if (due) lids(); // shut until they have a name, also on the sign-in page
  $('welcomeAgain').classList.remove('hidden');
  $('welcomeAgainBtn').addEventListener('click', () => { write(DRAFT, blank()); location.reload(); });
}

// ---------------------------------------------------------------- what the rest of Iris asks
/** The picks, for a mood request. Without pictures: the server only needs the songs. */
function favourites() {
  if (!enabled || due && at() !== 'say') return undefined;
  const song = ({ uri, name, artists }) => ({ uri, name, artists });
  return { artists: S.picks.artists.map((a) => a.name), ...Object.fromEntries(MOODS.map((m) => [m.id, S.picks[m.id].map(song)])) };
}
const bare = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^the /, '').replace(/[^\p{L}\p{N}]/gu, '');
function near(a, b) { // 1 = the same, 0 = nothing alike
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let last = i - 1; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1)); last = t; } }
  return 1 - d[b.length] / Math.max(a.length, b.length, 1);
}
/** The picked artist these words name, or null. For the very first command a close mishearing counts too ("the weekend"). */
function artist(readings) {
  if (!enabled) return null;
  const alike = waiting ? 0.8 : 1;
  for (const said of readings) {
    const hit = S.picks.artists.find((a) => bare(said) && near(bare(said), bare(a.name)) >= alike);
    if (hit) return hit;
  }
  return null;
}
return { begin, place, favourites, artist, get active() { return active; } };
})();
