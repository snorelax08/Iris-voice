// Smoke scenarios for the mini player (frontend/widget.js) in a real Document Picture-in-Picture
// window. That needs a secure address, and Playwright can't answer the small window's requests, so
// this file has its own little server on localhost instead of newPage() in run.js.
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const COVER = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#2b5d8a"/><circle cx="150" cy="150" r="90" fill="#e3b04b"/></svg>';
const song = (id, name, artist) => ({ uri: `spotify:track:${id}`, name, artists: [artist], art: '/cover.svg' });
const BELIEVER = song('believer', 'Believer', 'Imagine Dragons');
const STRONGER = [song('k', 'Stronger', 'Kanye West'), song('c', "Stronger (What Doesn't Kill You)", 'Kelly Clarkson'), song('b', 'Stronger', 'Britney Spears')];
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };

function answer(url, body) {
  if (url === '/auth/status') return { logged_in: true };
  if (url === '/auth/token') return { access_token: `fake-${Date.now()}` };
  if (url === '/api/resolve') {
    return /stronger/i.test(JSON.parse(body).query)
      ? { action: 'choose', options: STRONGER, confidence: 0.6, message: 'Did you mean one of these?' }
      : { action: 'play', track: BELIEVER, alternatives: [], confidence: 0.9, message: 'Playing Believer by Imagine Dragons.' };
  }
  return url.startsWith('/auth/') || url.startsWith('/api/') ? {} : null;
}
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  let body = '';
  req.on('data', (d) => { body += d; }).on('end', () => {
    const json = answer(url, body);
    if (json) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(json)); }
    if (url === '/config.js') { res.setHeader('content-type', TYPES['.js']); return res.end(''); }
    if (url === '/cover.svg') { res.setHeader('content-type', TYPES['.svg']); return res.end(COVER); }
    const file = url === '/' ? 'frontend/index.html' : url.startsWith('/shared/') ? url : `frontend${url}`;
    if (!fs.existsSync(path.join(ROOT, file))) { res.statusCode = 404; return res.end(); }
    let out = fs.readFileSync(path.join(ROOT, file));
    if (url === '/') out = String(out).replace(/<script src="https:\/\/sdk\.scdn\.co[^>]*>/, '<script>window.__installFakeSdk();');
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
    return res.end(out);
  });
});

module.exports = async function widget(browser, h) {
  const { check, text, calls, say, bodyHas, waitFor, sleep } = h;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const open = async (before = '', { address = '', ...how } = {}) => {
    const ctx = await browser.newContext({ viewport: null, ...how });
    const page = await ctx.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(fs.readFileSync(path.join(__dirname, 'fakes.js'), 'utf8'));
    await page.addInitScript(`${before};if (location.protocol === 'http:') localStorage.setItem('iris.firstRunDone', '1');
      ${JSON.stringify([BELIEVER, ...STRONGER])}.forEach((t) => { window.__catalog[t.uri] = { name: t.name, artists: t.artists, art: t.art, albumUri: 'spotify:album:x' }; });`);
    await page.goto(`http://localhost:${server.address().port}/${address}`);
    await waitFor(() => bodyHas(page, 'phase-idle'), 8000);
    return { ctx, page, errors };
  };

  try {
    // ---- phones: no such window there, so the player fills the page
    const NO_PIP = 'delete window.documentPictureInPicture';
    const onPhone = async ([width, height]) => {
      const at = `player ${width}x${height}`;
      const { ctx, page, errors } = await open(NO_PIP, { viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      check(await page.isHidden('#widgetBtn'), `${at}: no button for a window this browser does not have`);
      await say(page, 'iris play believer');
      await waitFor(() => page.evaluate(() => document.body.classList.contains('has-track') && document.getElementById('dockPlay').classList.contains('is-playing')), 9000);
      await waitFor(() => bodyHas(page, 'phase-idle'), 8000);
      await page.click('#menuBtn');
      await page.click('#playerBtn');
      check(await page.isHidden('#menu') && await page.isVisible('.player .w-record'), `${at}: opens from the menu`);
      check(await text(page, '.player .w-title') === 'Believer' && await page.isHidden('.player .w-vol'), `${at}: shows the song, and no volume, which a page can't change there`);
      const angle = () => page.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.player .w-arm')).transform); return Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI); });
      const spin = () => page.evaluate(() => getComputedStyle(document.querySelector('.player .w-label')).animationPlayState);
      const slid = () => page.evaluate(() => getComputedStyle(document.querySelector('.player .w-record')).transform !== 'none');
      const order = () => page.evaluate(() => {
        const bad = [];
        const parts = ['.w-title', '.w-artist', '.w-seek', '.w-time', '.w-ctrl', '.w-brand', '.w-close', '.w-look', '.w-switch', '.w-art']
          .map((s) => [s, document.querySelector(`.player ${s}`).getBoundingClientRect()]).filter(([, r]) => r.width);
        parts.forEach(([s, r]) => { if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) bad.push(`${s} is cut off`); });
        parts.forEach(([a, x], i) => parts.slice(i + 1).forEach(([b, y]) => { if (!(a === '.w-switch' && b === '.w-art') && Math.min(x.right, y.right) - Math.max(x.left, y.left) > 4 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 8) bad.push(`${a} on ${b}`); }));
        document.querySelectorAll('.player button:not([aria-hidden])').forEach((b) => { const r = b.getBoundingClientRect(); if (Math.min(r.width, r.height) < 43) bad.push(`${b.className} is ${Math.round(r.width)} px`); });
        return bad.join(', ');
      });
      for (const look of ['sleeve', 'folder', 'table']) {
        check(await page.isVisible(`.look-${look}`), `${at}: ${look}`);
        await sleep(1000);
        const bad = await order();
        check(!bad, `${at}: the ${look} is in order (${bad})`);
        check(await spin() === 'running' && (look === 'table' ? await angle() > 5 : !await slid()), `${at}: ${look}, playing: the record turns, ${look === 'table' ? 'the arm is on it' : 'and is out of its cover'}`);
        if (look !== 'table') check(await page.evaluate(() => { const i = document.querySelector('.player .w-art'); return i.naturalWidth > 0 && i.getBoundingClientRect().width > 100; }), `${at}: ${look}: the cover of the song is on the ${look}`);
        if (process.env.WSHOT) await page.screenshot({ path: `${process.env.WSHOT}/phone-${width}-${look}-playing.png` });
        await page.click('.player .w-switch', { position: { x: 60, y: 60 } }); // a tap on the record
        await waitFor(async () => await spin() === 'paused');
        await sleep(1000);
        check(await spin() === 'paused' && (look === 'table' ? await angle() === 0 : await slid()), `${at}: ${look}, paused: the record stops, ${look === 'table' ? 'the arm is off it' : 'and goes back in'}`);
        if (process.env.WSHOT) await page.screenshot({ path: `${process.env.WSHOT}/phone-${width}-${look}-paused.png` });
        await page.click('.player .t-play');
        await waitFor(async () => await spin() === 'running');
        await page.click('.player .w-look');
      }
      check(await page.evaluate(() => document.getElementById('col').inert), `${at}: the page behind can't be tapped`);
      await page.press('.player', 'Escape');
      check(await page.locator('.player').count() === 0 && await page.evaluate(() => !document.getElementById('col').inert), `${at}: Escape closes it`);
      await page.click('#artBox');
      check(await page.isVisible('.player'), `${at}: a tap on the cover opens it`);
      await page.click('.w-close');
      check(await page.locator('.player').count() === 0, `${at}: its button closes it`);
      await page.click('#artBox');
      await say(page, 'iris play stronger');
      check(await waitFor(async () => await page.locator('.player').count() === 0 && await page.isVisible('#choices'), 9000), `${at}: makes room when Iris asks which song`);
      check(!errors.length, `${at}: no errors (${errors.join(' | ')})`);
      await ctx.close();
    };
    await Promise.all([[320, 550], [393, 660], [660, 320]].map(onPhone));
    const tile = await open(NO_PIP, { hasTouch: true, address: '?player', viewport: { width: 393, height: 660 } });
    check(await tile.page.locator('.player').count() === 0, 'player: at "/?player" the page stays until there is a song');
    await tile.page.evaluate(() => { document.getElementById('menuBtn').click(); document.getElementById('playerBtn').click(); });
    check(await text(tile.page, '.w-title') === 'Nothing playing' && await tile.page.isHidden('.player .w-ctrl'), 'player: with no song it says so, without buttons');
    if (process.env.WSHOT) { await sleep(1200); await tile.page.screenshot({ path: `${process.env.WSHOT}/phone-empty.png` }); }
    await tile.page.click('.w-close');
    await say(tile.page, 'iris play believer');
    check(await waitFor(() => tile.page.isVisible('.player'), 9000), 'player: at "/?player" the first song opens it');
    await tile.ctx.close();

    const { ctx, page, errors } = await open();
    const [w] = await Promise.all([ctx.waitForEvent('page'), page.click('#widgetBtn')]);
    check(await waitFor(async () => (await text(w, '.w-title')) === 'Nothing playing'), 'widget: opens, with nothing playing yet');
    check(await page.getAttribute('#widgetBtn', 'aria-pressed') === 'true', 'widget: its button shows that it is open');
    check(await w.isHidden('.w-ctrl'), 'widget: no player buttons before the first song');
    check(await page.evaluate(() => window.__player.opts.enableMediaSession === true), 'player: tells the system which song it is (lock screen, media keys)');

    await say(page, 'iris play believer');
    check(await waitFor(async () => (await text(w, '.w-title')) === 'Believer' && (await text(w, '.w-artist')) === 'Imagine Dragons', 9000), 'widget: shows the song and the artist');
    check(await waitFor(() => w.evaluate(() => { const i = document.querySelector('.w-label img'); return i.naturalWidth > 0 && getComputedStyle(document.querySelector('.w-label')).animationPlayState === 'running'; })), 'widget: the cover is the label of the turning record');
    check(await w.isVisible('.w-brand') && await w.evaluate(() => document.querySelector('.w-brand img').naturalWidth > 0), "widget: shows Iris's icon and name");
    const same = await page.evaluate(() => { const v = (d) => getComputedStyle(d.documentElement).getPropertyValue('--bg'); return v(document) === v(documentPictureInPicture.window.document) && v(document); });
    check(same && same !== '#1a2126', 'widget: takes the colours of the cover');
    const shot = async (name) => { if (process.env.WSHOT) { await sleep(1200); fs.writeFileSync(`${process.env.WSHOT}/${name}.png`, Buffer.from((await (await ctx.newCDPSession(w)).send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } };
    const seen = (sel) => w.evaluate((x) => Number(getComputedStyle(document.querySelector(x)).opacity), sel);
    check(await waitFor(async () => await seen('.w-time') === 1 && await seen('.w-ctrl') === 0), 'widget: the sleeve shows the time while it plays');
    await shot('sleeve-playing');

    // From here the tab counts as hidden behind another one.
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    const at = await w.inputValue('.w-seek');
    check(await waitFor(async () => Number(await w.inputValue('.w-seek')) > Number(at), 2500), 'widget: the time goes on while the tab is hidden');
    await w.click('.t-play');
    check(await waitFor(async () => (await calls(page)).includes('pause') && (await w.getAttribute('.t-play', 'aria-label')) === 'Play'), 'widget: pause works');
    check(await w.evaluate(() => getComputedStyle(document.querySelector('.w-label')).animationPlayState) === 'paused', 'widget: the record stops too');
    check(await waitFor(async () => await seen('.w-time') === 0 && await seen('.w-ctrl') === 1), 'widget: and the buttons when it is paused or under the pointer');
    await shot('sleeve-paused');
    await w.click('.t-play');
    check(await waitFor(async () => (await w.getAttribute('.t-play', 'aria-label')) === 'Pause'), 'widget: play works');
    await w.$eval('.w-seek', (el) => { el.value = '60000'; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
    check(await waitFor(() => page.evaluate(() => window.__player.state.position >= 60000)), 'widget: moves through the song');

    // Every look: its parts lie inside the window and don't cover each other.
    const clash = () => w.evaluate(() => {
      const parts = ['.w-title', '.w-artist', '.w-seek', '.w-ctrl', '.w-brand', '.w-art', '.w-lines', '.w-tab', '.w-switch', '.w-vol']
        .map((s) => [s, document.querySelector(s)]).filter(([, e]) => e.getClientRects().length).map(([s, e]) => [s, e.getBoundingClientRect()]);
      const bad = !parts.length ? ['nothing'] : parts.filter(([, r]) => r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5).map(([s]) => `${s} is cut off (window ${innerWidth}x${innerHeight})`);
      parts.forEach(([a, x], i) => parts.slice(i + 1).forEach(([b, y]) => { if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 4 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 6) bad.push(`${a} on ${b}`); }));
      return bad.join(', ');
    });
    const sleeve = await clash();
    check(!sleeve, `widget: the sleeve is in order (${sleeve})`);
    await w.click('.w-look');
    check(await w.isVisible('.w-folder') && await w.isVisible('.w-art'), 'widget: the look button changes to the folder, with the whole cover');
    await sleep(300);
    const folder = await clash();
    check(!folder, `widget: the folder is in order (${folder})`);
    await shot('folder');
    await page.evaluate(() => {
      window.IrisLyrics.ready = () => true;
      document.getElementById('lyrics').innerHTML = '<ol><li>one</li><li class="now">and I leave the light on for you</li><li>until the morning comes</li></ol>';
    });
    check(await waitFor(async () => (await text(w, '.w-now')) === 'and I leave the light on for you' && (await text(w, '.w-then')) === 'until the morning comes'), 'widget: the folder shows the line being sung and the next one');
    await shot('folder-lyrics');
    await w.click('.w-look');
    check(await w.isVisible('.w-deck'), 'widget: then to the turntable');
    await sleep(300);
    const table = await clash();
    check(!table, `widget: the turntable is in order (${table})`);
    await shot('table-playing');
    await w.$eval('.w-vol', (el) => { el.value = '30'; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
    check(await waitFor(() => page.evaluate(() => Math.round(window.__player.vol * 100) === 30)), 'widget: the slider sets the volume');
    await w.click('.w-switch');
    check(await waitFor(async () => (await w.getAttribute('.t-play', 'aria-label')) === 'Play'), 'widget: the switch stops the record');
    await shot('table-paused');
    check(await page.evaluate(() => localStorage.getItem('iris.widget')) === 'table', 'widget: remembers the look');

    await w.press('body', ' ');
    check(await waitFor(async () => (await w.getAttribute('.t-play', 'aria-label')) === 'Pause'), 'widget: Space plays');
    await page.evaluate(() => document.getElementById('widgetBtn').click());
    check(await waitFor(() => page.evaluate(() => !window.IrisWidget.isOpen() && document.getElementById('widgetBtn').getAttribute('aria-pressed') === 'false')), 'widget: the button closes it again');
    await sleep(300);
    check(!errors.length, `widget: no errors (${errors.join(' | ')})`);
    await ctx.close();
  } finally {
    server.close();
  }
};
