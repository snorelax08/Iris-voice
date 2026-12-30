/**
 * Iris: the picture you share, and the dialog around it. Opened from the menu in stage.js.
 *
 * The picture is the Iris screen set again for a story (9:16) or a post (4:5), in one of four looks:
 * "poster" (eye, name, cover), "player" (with the controls), "screen" (the whole phone screen, with the
 * icons at the top) and "eye" (nothing else, so there is room for Instagram's or WhatsApp's own music
 * sticker). It is made on this device and goes nowhere until you share it.
 *
 * Spotify's design rules apply to it too: the whole cover, nothing on top of it, the song and
 * artist as Spotify writes them, and Spotify's logo. "Copy song link" is the link back to the song.
 */
window.IrisShare = (() => {
  const $ = (id) => document.getElementById(id);
  const FONT = '"Anek Latin", "Anek Devanagari", system-ui, sans-serif';
  const SIDE = 84;
  // `foot` is the lowest line of words. In a story, the apps put the sender's name over the top 250 px, so
  // only the eye goes there. Their reply bar is below the picture on phones taller than 16:9, so the words may sit low.
  const FORMATS = {
    story: { w: 1080, h: 1920, head: 256, foot: 1810, cover: 220, poster: { x: 0.6, y: 730, R: 525 }, player: { x: 0.6, y: 625, R: 440 }, screen: { x: 0.6, y: 650, R: 400 }, eye: { x: 0.56, y: 800, R: 560 } },
    post: { w: 1080, h: 1350, head: 128, foot: 1276, cover: 180, poster: { x: 0.6, y: 400, R: 390 }, player: { x: 0.6, y: 345, R: 305 }, screen: { x: 0.6, y: 385, R: 280 }, eye: { x: 0.56, y: 590, R: 540 } }
  };

  const loadImage = (src) => new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous'; // without it the canvas can't be saved
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null); // Spotify allows leaving the cover out
    setTimeout(() => resolve(null), 4000); // a stalled cover must not hold the picture back
    img.src = src;
  });

  // ------------------------------------------------------------ the picture
  // Where a line may break: at spaces, and between words in scripts that are written without them.
  const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
  function pieces(text) {
    return text.split(/\s+/).filter(Boolean).flatMap((word) => {
      const parts = !NO_SPACES.test(word) ? [word]
        : window.Intl && Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(word)].map((s) => s.segment) : [...word];
      return parts.map((p, i) => (i ? p : ` ${p}`)); // a leading space = there was one in the name
    });
  }
  function wrap(g, parts, width) {
    const lines = [];
    for (const part of parts) {
      if (g.measureText(part.trim()).width > width) return null;
      const last = lines[lines.length - 1];
      if (last !== undefined && g.measureText(last + part).width <= width) lines[lines.length - 1] = last + part;
      else lines.push(part.trim());
    }
    return lines;
  }
  // The same idea as fit() in stage.js. Widths are the CSS keywords because Safari's canvas has no fontStretch.
  function fitTitle(g, text, width, height, max) {
    const parts = pieces(text);
    let best = null;
    for (const [stretch, pct] of [['expanded', 125], ['semi-expanded', 112.5], ['normal', 100], ['semi-condensed', 87.5], ['condensed', 75]]) {
      let lo = 20;
      let hi = max;
      let lines = null;
      for (let i = 0; i < 9; i++) {
        const size = (lo + hi) / 2;
        g.font = `700 ${stretch} ${size}px ${FONT}`;
        const l = wrap(g, parts, width);
        if (l && l.length * size * 0.92 <= height) { lo = size; lines = l; } else hi = size;
      }
      const score = lo * Math.pow(pct, 0.62);
      if (lines && (!best || score > best.score)) best = { score, size: lo, lines, font: `700 ${stretch} ${lo}px ${FONT}` };
    }
    return best;
  }
  function line(g, text, x, y, width) { // one line, shortened if it has to be
    let t = text;
    while (t && g.measureText(t === text ? t : `${t}…`).width > width) t = t.slice(0, -1).trimEnd();
    g.fillText(t === text ? t : `${t}…`, x, y);
  }

  const loadAll = (song) => Promise.all([
    loadImage(song && song.art),
    loadImage(song && 'spotify-logo.png'),
    document.fonts ? document.fonts.load(`700 80px ${FONT}`).catch(() => {}) : null
  ]);

  // The player's own icons: their paths are read from stage.css, so the picture always matches the page.
  function icon(g, css, name, x, y, size, color) {
    const svg = decodeURIComponent(css.getPropertyValue(`--ico-${name}`));
    g.save();
    g.translate(x - size / 2, y - size / 2);
    g.scale(size / 24, size / 24);
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = Number((svg.match(/stroke-width='([\d.]+)'/) || [0, 1.8])[1]);
    g.lineCap = g.lineJoin = 'round';
    const path = new Path2D((svg.match(/ d='([^']+)'/) || [0, ''])[1]);
    const shape = (tag, keys) => { // the microphone has a <rect>, the question mark a <circle>
      const at = (svg.match(new RegExp(`<${tag} [^>]+`)) || [])[0];
      return at && keys.map((key) => Number(at.match(new RegExp(` ${key}='([\\d.]+)'`))[1]));
    };
    const rect = shape('rect', ['x', 'y', 'width', 'height', 'rx']);
    const circle = shape('circle', ['cx', 'cy', 'r']);
    if (rect) { if (path.roundRect) path.roundRect(...rect); else path.rect(...rect.slice(0, 4)); }
    if (circle) { path.moveTo(circle[0] + circle[2], circle[1]); path.arc(...circle, 0, 7); }
    if (!/fill='none'/.test(svg)) g.fill(path);
    g.stroke(path);
    g.restore();
  }

  // The top of the phone screen: "Ready" under the name, and the five icons. Always "Ready", because
  // a muted or blocked microphone is nothing to put in a story.
  function topRow(g, f, css, ink, accent, bg) {
    const y = f.head - 22;
    const dot = (x, at, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, at, r, 0, 7); g.fill(); };
    dot(SIDE + 14, f.head + 72, 14, accent);
    g.fillStyle = ink;
    g.font = `400 50px ${FONT}`;
    g.fillText('Ready', SIDE + 52, f.head + 88);
    const last = f.w - SIDE - 44;
    ['wave', 'mic', 'fill', 'help'].forEach((name, i) => icon(g, css, name, last - 136 * (4 - i), y, 70, ink));
    // The menu button: the small iris from stage.css.
    dot(last, y, 44, accent);
    g.strokeStyle = bg;
    g.globalAlpha = 0.45;
    g.lineWidth = 4;
    g.beginPath();
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 10) {
      g.moveTo(last, y);
      g.lineTo(last + Math.cos(a) * 44, y + Math.sin(a) * 44);
    }
    g.stroke();
    g.globalAlpha = 1;
    dot(last, y, 17, bg);
    g.fillStyle = ink;
  }

  // Cover, artist and album in one row that ends at `bottom`. Returns where the row starts.
  function songRow(g, f, song, cover, size, bottom) {
    const top = bottom - size;
    let x = SIDE;
    if (cover) {
      const k = size / Math.max(cover.width, cover.height);
      const w = cover.width * k;
      const h = cover.height * k;
      g.save();
      g.beginPath();
      if (g.roundRect) g.roundRect(SIDE, top + (size - h) / 2, w, h, 12); else g.rect(SIDE, top + (size - h) / 2, w, h);
      g.clip();
      g.drawImage(cover, SIDE, top + (size - h) / 2, w, h);
      g.restore();
      x += size + 36;
    }
    g.font = `400 62px ${FONT}`;
    line(g, song.artist, x, top + size / 2 - 6, f.w - SIDE - x);
    g.globalAlpha = 0.78;
    g.font = `400 45px ${FONT}`;
    line(g, song.album, x, top + size / 2 + 56, f.w - SIDE - x);
    g.globalAlpha = 1;
    return top;
  }

  // The seek bar and the buttons, as they are on the page right now. Returns where they start.
  function player(g, f, css, logo, ink, accent, bg) {
    const mid = f.foot - 62;
    const button = (name, x, size, color = ink) => icon(g, css, name, x, mid, size, color);
    const shuffled = $('dockShuffle').getAttribute('aria-pressed') === 'true';
    button('shuffle', SIDE + 30, 68, shuffled ? accent : ink);
    button('prev', SIDE + 160, 68);
    g.fillStyle = accent;
    g.beginPath();
    g.arc(SIDE + 316, mid, 84, 0, 7);
    g.fill();
    button($('dockPlay').classList.contains('is-playing') ? 'pause' : 'play', SIDE + 316, 84, bg);
    button('next', SIDE + 472, 68);
    const repeat = $('dockRepeat').dataset.mode;
    button(repeat === 'track' ? 'repeat-one' : 'repeat', SIDE + 602, 68, repeat === 'off' ? ink : accent);
    if (logo) g.drawImage(logo, f.w - SIDE - 240, mid - 33, 240, 66);

    const y = mid - 140;
    const seek = $('dockSeek');
    const done = Math.min(1, seek.value / (seek.max || 1));
    const bar = (to, color, alpha) => {
      g.globalAlpha = alpha;
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(SIDE + 132, y);
      g.lineTo(SIDE + 132 + (f.w - SIDE * 2 - 264) * to, y);
      g.stroke();
      g.globalAlpha = 1;
    };
    g.lineWidth = 14;
    g.lineCap = 'round';
    bar(1, ink, 0.26);
    bar(done, accent, 1);
    g.fillStyle = accent;
    g.beginPath();
    g.arc(SIDE + 132 + (f.w - SIDE * 2 - 264) * done, y, 25, 0, 7);
    g.fill();
    g.fillStyle = ink;
    g.globalAlpha = 0.78;
    g.font = `400 45px ${FONT}`;
    g.fillText($('dockElapsed').textContent, SIDE, y + 15);
    g.textAlign = 'right';
    g.fillText($('dockTotal').textContent, f.w - SIDE, y + 15);
    g.textAlign = 'left';
    g.globalAlpha = 1;
    return y - 62;
  }

  // k makes a small copy for the choice of looks.
  function draw(song, look, format, [cover, logo], k = 1) {
    const f = FORMATS[format];
    const eyeAt = f[look];
    const css = getComputedStyle(document.documentElement);
    const [bg, ink, accent] = ['--bg', '--ink', '--accent'].map((v) => css.getPropertyValue(v).trim());
    const c = document.createElement('canvas');
    c.width = Math.round(f.w * k);
    c.height = Math.round(f.h * k);
    const g = c.getContext('2d');
    g.scale(k, k);
    const title = song ? song.main : 'Say “Iris”';

    // The eye. A long name gets more room, as on the page.
    // So does a post with the controls and a second line, like (From "Brahmastra"): the name got tiny there.
    const long = title.length > 26 || (format === 'post' && look !== 'poster' && song && song.rest);
    const R = eyeAt.R * (look !== 'eye' && long ? 0.8 : 1);
    const x = f.w * eyeAt.x;
    const y = eyeAt.y - (eyeAt.R - R);
    g.fillStyle = bg;
    g.fillRect(0, 0, f.w, f.h);
    const eye = window.IrisEye && window.IrisEye.still(c.width, c.height, x * k, y * k, R * k);
    if (eye) g.drawImage(eye, 0, 0, f.w, f.h);
    else { // the 2D eye, blended the way stage.css does it
      g.globalCompositeOperation = 'screen';
      g.drawImage($('irisCanvas'), x - R * 1.08, y - R * 1.08, R * 2.16, R * 2.16);
      g.globalCompositeOperation = 'source-over';
    }

    g.fillStyle = ink;
    g.textBaseline = 'alphabetic';
    const name = (at) => { g.font = `700 64px ${FONT}`; g.fillText('Iris', SIDE, at); };
    if (look === 'eye') { name(f.foot); return c; }

    // From the bottom up, then the title in what is left.
    let bottom;
    let top = y + R * 0.9;
    if (look === 'player' || look === 'screen') {
      name(f.head);
      if (look === 'screen') topRow(g, f, css, ink, accent, bg);
      bottom = songRow(g, f, song, cover, f.cover - 30, player(g, f, css, logo, ink, accent, bg)) - 34;
      g.globalAlpha = 0.78;
      g.font = `400 48px ${FONT}`;
      g.fillText('Say “Iris”', SIDE, top + 44);
      g.globalAlpha = 1;
      top += 76;
    } else {
      name(f.foot);
      if (logo) g.drawImage(logo, f.w - SIDE - 240, f.foot - 55, 240, 66);
      bottom = f.foot - 116;
      if (song) bottom = songRow(g, f, song, cover, f.cover, bottom) - 40;
    }
    if (song && song.rest) {
      g.globalAlpha = 0.78;
      g.font = `400 46px ${FONT}`;
      line(g, song.rest, SIDE, bottom - 10, f.w - SIDE * 2);
      g.globalAlpha = 1;
      bottom -= 72;
    }
    const t = fitTitle(g, title, f.w - SIDE * 2, bottom - top, look === 'screen' ? 400 : 230); // tall letters, as on a phone
    if (t) {
      g.font = t.font;
      t.lines.forEach((l, i) => g.fillText(l, SIDE, bottom - t.size * (0.2 + 0.92 * (t.lines.length - 1 - i))));
    }
    return c;
  }
  const toFile = (c, name) => new Promise((resolve, reject) => c.toBlob((b) => (b
    ? resolve(new File([b], name, { type: 'image/jpeg' })) : reject(new Error('empty picture'))), 'image/jpeg', 0.93));

  // ------------------------------------------------------------ the dialog
  const dialog = $('share');
  const img = $('sharePic');
  const go = $('shareGo');
  const save = $('shareSave');
  const link = $('shareLink');
  const nameBtn = $('shareName');
  const note = $('shareNote');
  let current = () => null; // the song on the page, from stage.js
  let song = null; // the one in the picture
  let file = null;
  let url = '';
  let drawing = 0;
  let canShare = false;

  // The picture is ready before you tap Share: browsers refuse to share if the tap was too long ago.
  async function refresh() {
    if (!dialog.open) return;
    const id = ++drawing;
    // Read from the page: Firefox keeps the last choice when the page is loaded again.
    const [look, format] = ['shareLook', 'shareFormat'].map((n) => dialog.querySelector(`[name="${n}"]:checked`).value);
    song = current();
    file = null;
    go.disabled = save.disabled = true;
    note.textContent = '';
    link.hidden = !(song && song.url);
    link.textContent = 'Copy song link';
    nameBtn.textContent = 'Copy song name';
    $('shareMusic').hidden = $('shareLooks').hidden = !song;
    dialog.dataset.format = format;
    try {
      const parts = await loadAll(song);
      if (id !== drawing) return;
      const name = `Iris ${song ? song.main : ''} ${format}`.replace(/[\\/:*?"<>|\s]+/g, ' ').trim();
      const made = await toFile(draw(song, song ? look : 'poster', format, parts), `${name}.jpg`);
      if (id !== drawing) return;
      file = made;
      URL.revokeObjectURL(url);
      url = URL.createObjectURL(file);
      img.src = url;
      img.alt = song ? `Picture to share: ${song.name} by ${song.artist}` : 'Picture to share: the Iris eye';
      canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
      go.hidden = !canShare;
      // On an iPhone the share sheet has "Save Image", which goes to Photos; a download would not.
      save.hidden = canShare && !!window.IRIS_IOS;
      save.classList.toggle('secondary', canShare);
      go.disabled = save.disabled = false;
      dialog.querySelectorAll('.share-looks canvas').forEach((thumb) => {
        if (!song || !thumb.offsetParent) return; // phones show only the names of the looks
        const small = draw(song, thumb.dataset.look, format, parts, 0.2);
        thumb.width = small.width;
        thumb.height = small.height;
        thumb.getContext('2d').drawImage(small, 0, 0);
      });
    } catch (err) {
      if (id !== drawing) return;
      console.warn('[Iris share]', err);
      note.textContent = 'The picture could not be made. Close this and try again.';
    }
  }

  function open(getSong) {
    current = getSong;
    img.removeAttribute('src');
    dialog.showModal();
    refresh();
  }

  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); }); // outside the panel
  $('shareClose').addEventListener('click', () => dialog.close());
  dialog.querySelectorAll('[type="radio"]').forEach((r) => r.addEventListener('change', refresh));
  // The small pictures are only drawn while they show, so draw them when the window grows. Same size as in stage.css.
  window.matchMedia('(min-width: 760px) and (min-height: 700px)').addEventListener('change', refresh);
  go.addEventListener('click', async () => {
    try {
      await navigator.share({ files: [file] }); // only the file: with a link beside it some apps drop the picture
    } catch (err) {
      if (err.name === 'AbortError' || err.name === 'InvalidStateError') return; // closed without sharing, or already open
      console.warn('[Iris share]', err);
      note.textContent = 'Sharing did not open. Save the picture and add it from your photos.';
      save.hidden = false;
    }
  });
  save.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
  });
  const copy = (btn, text, done) => btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text());
      btn.textContent = done;
    } catch (err) { note.textContent = 'It could not be copied.'; }
  });
  copy(link, () => song.url, 'Link copied');
  copy(nameBtn, () => `${song.main} ${song.first}`, 'Name copied'); // what their music search finds best

  return { open, refresh };
})();
