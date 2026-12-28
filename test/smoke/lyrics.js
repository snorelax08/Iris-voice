// Live lyrics through the real UI. LRCLIB's answer is a fake with made-up lines, and the song's
// position is set by hand (the fake Spotify doesn't play).
module.exports = async function lyrics(browser, h) {
  const { newPage, check, sleep, text, visible, calls, say, bodyHas, waitFor, shot } = h;
  const now = (p) => p.evaluate(() => { const e = document.querySelector('.lyrics .now'); return e ? e.textContent || '(pause)' : null; });
  const at = (p, s) => p.evaluate((ms) => window.__player._set({ position: ms }), s * 1000);
  const play = (p, uri) => p.evaluate((u) => window.__player._play(u), uri);
  const singing = (p) => bodyHas(p, 'singing');

  for (const vp of [{ width: 1440, height: 900, tag: 'desktop' }, { width: 390, height: 844, tag: 'mobile' }, { width: 320, height: 568, tag: 'small' }]) {
    const T = `lyrics ${vp.tag}:`;
    const { page: p, ctx, state } = await newPage(browser, { viewport: vp });
    await waitFor(async () => (await text(p, '#listeningStatus')) === 'Player ready');
    await sleep(300);
    await play(p, 'spotify:track:iris');
    check(await waitFor(() => visible(p, '#dockLyrics')), `${T} the button is there`);
    await sleep(3000);
    check(!state.lyrics && !(await singing(p)), `${T} off at first, and nothing is asked`);

    await say(p, 'iris show lyrics');
    check(await waitFor(() => singing(p), 8000), `${T} "show lyrics" shows them`);
    check(state.lyrics.length === 1 && state.lyrics[0].title === 'Iris' && state.lyrics[0].seconds === 215, `${T} asked once, with title and length`);
    check((await p.getAttribute('#dockLyrics', 'aria-pressed')) === 'true' && (await text(p, '#dockTitle')) === 'Iris', `${T} the song is still the same and the button is on`);
    await at(p, 1);
    check(await waitFor(async () => (await now(p)) === '(pause)'), `${T} the intro is a pause`);
    await at(p, 9.5);
    check(await waitFor(async () => /^A made up line/.test(await now(p))), `${T} the line follows the song`);
    await sleep(900);
    const fits = await p.evaluate(() => {
      const box = document.getElementById('lyrics').getBoundingClientRect();
      const li = document.querySelector('.lyrics .now').getBoundingClientRect();
      const dock = document.getElementById('dock').getBoundingClientRect();
      return { inside: li.top >= box.top && li.bottom <= box.bottom && li.right <= innerWidth, dock: box.bottom <= dock.top + 1, wide: document.documentElement.scrollWidth <= innerWidth, h: Math.round(box.height) };
    });
    check(fits.inside && fits.dock && fits.wide, `${T} the whole line is on the page (${JSON.stringify(fits)})`);
    const row = await p.$eval('#dock', (el) => { const a = [...el.querySelectorAll('.song > *')].filter((x) => x.offsetWidth).map((x) => x.getBoundingClientRect()); return a.every((r, i) => r.right <= innerWidth && (!i || r.left >= a[i - 1].right - 1)); });
    check(row, `${T} the song, Lyrics and Up next fit side by side`);
    await shot(p, `${vp.tag}-lyrics`);
    const look = () => p.evaluate(() => (IrisEye.look ? IrisEye.look.getBoundingClientRect().left : null));
    const a = await look();
    await sleep(700);
    const b = await look();
    check(a !== null && b > a, `${T} the eye reads along the line (${Math.round(a)} -> ${Math.round(b)})`);
    await at(p, 20);
    check(await waitFor(async () => (await now(p)) === '(pause)' && (await look()) === null), `${T} a long pause, and the eye looks up`);
    await at(p, 27.5);
    await waitFor(async () => /नकली/.test(await now(p)));
    check(await waitFor(() => p.evaluate(() => document.fonts.check("700 40px 'Anek Devanagari'", 'यह'))), `${T} Hindi letters have their font`);
    await sleep(700);
    await shot(p, `${vp.tag}-lyrics-hindi`);

    await p.click('#ambientBtn');
    check(await waitFor(async () => /नकली/.test(await text(p, '#ambientText'))), `${T} the full-screen eye shows the line`);
    await p.keyboard.press('Escape');
    await waitFor(async () => !(await bodyHas(p, 'ambient')));

    await p.click('.lyrics li:has-text("Paper boats") button');
    check((await calls(p)).includes('seek:14000') && await waitFor(async () => /^Paper/.test(await now(p))), `${T} tapping a line moves the song there`);
    // The page doesn't scroll back while you read on.
    await p.hover('#lyrics');
    await p.mouse.wheel(0, 500);
    await sleep(500);
    const far = await p.$eval('#lyrics', (e) => e.scrollTop);
    await at(p, 33.5);
    await sleep(700);
    check(Math.abs((await p.$eval('#lyrics', (e) => e.scrollTop)) - far) < 3, `${T} scrolling yourself holds the page for a moment`);
    check(await waitFor(async () => Math.abs((await p.$eval('#lyrics', (e) => e.scrollTop)) - far) > 20, 5000), `${T} ... and then it returns to the line being sung`);
    const widths = () => p.$$eval('.lyrics ol > li', (l) => l.map((x) => x.style.fontStretch).join());
    const w = await widths();
    await p.setViewportSize({ width: vp.width, height: vp.height - 20 });
    await sleep(300);
    await p.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(300);
    const w2 = await widths();
    check(w2 === w, `${T} the lines keep their width when the window changes and comes back${w2 === w ? '' : ` (${w} / ${w2})`}`);

    await say(p, 'iris', { final: false });
    check(await waitFor(async () => !(await singing(p))), `${T} your words take their place while you talk`);
    await say(p, 'iris pause');
    check(await waitFor(() => singing(p), 9000), `${T} ... and the lyrics come back`);
    await play(p, 'spotify:track:believer');
    check(await waitFor(async () => !(await singing(p))) && await waitFor(async () => /No lyrics found/.test(await p.$eval('body', (e) => e.innerText))), `${T} a song without lyrics says so`);
    check(await waitFor(async () => /Believer/.test(await text(p, '#big'))), `${T} ... and shows its name`);
    await play(p, 'spotify:track:strongerk');
    check(await waitFor(async () => /didn.t load/.test(await p.$eval('body', (e) => e.innerText))), `${T} a failure says what to do`);
    const tries = state.lyrics.length;
    await say(p, 'iris show lyrics');
    check(await waitFor(() => state.lyrics.length === tries + 1), `${T} "show lyrics" again tries again`);
    await play(p, 'spotify:track:kyon');
    await sleep(100);
    check(!(await singing(p)), `${T} a new song shows its name first`);
    check(await waitFor(() => bodyHas(p, 'singing'), 5000) && (await p.$$('.lyrics button')).length === 0 && (await now(p)) === null, `${T} words without times just scroll`);
    await shot(p, `${vp.tag}-lyrics-untimed`);
    await say(p, 'iris hide lyrics');
    check(await waitFor(async () => (await p.getAttribute('#dockLyrics', 'aria-pressed')) === 'false') && !(await singing(p)), `${T} "hide lyrics" hides them`);
    const errs = state.errors.filter((e) => !/Iris lyrics/.test(e));
    check(!errs.length, `${T} no errors ${errs.join(' ')}`);
    await ctx.close();
  }

  { // keyboard, remembered choice, reduced motion
    const { page: p, ctx } = await newPage(browser, { reducedMotion: 'reduce', init: ["try { localStorage.setItem('iris.lyrics', '1'); } catch (e) {}"] });
    await waitFor(async () => (await text(p, '#listeningStatus')) === 'Player ready');
    await play(p, 'spotify:track:iris');
    check(await waitFor(() => singing(p), 6000), 'lyrics: the choice is remembered');
    await at(p, 9.5);
    await waitFor(async () => /^A made up/.test(await now(p)));
    check(await p.evaluate(() => IrisEye.look === null || IrisEye.look === undefined), 'lyrics: with reduced motion the eye stays still');
    check((await p.$$('.lyrics button[tabindex="0"]')).length === 1, 'lyrics: one stop for the Tab key');
    await p.focus('.lyrics .now button');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('ArrowDown');
    check(await p.evaluate(() => /नकली/.test(document.activeElement.textContent)), 'lyrics: arrow keys walk through the lines, past a pause');
    await p.keyboard.press('Enter');
    check((await calls(p)).includes('seek:27000'), 'lyrics: Enter moves the song there');
    await ctx.close();
  }
  { // switched off on the server
    const { page: p, ctx, state } = await newPage(browser, { liveLyrics: false });
    await waitFor(async () => (await text(p, '#listeningStatus')) === 'Player ready');
    await play(p, 'spotify:track:iris');
    await sleep(500);
    check(!(await visible(p, '#dockLyrics')), 'lyrics: switched off on the server, there is no button');
    await say(p, 'iris show lyrics');
    check(await waitFor(async () => /turned off/.test(await text(p, '#phaseCaption'))) && !state.lyrics, 'lyrics: ... and Iris says so');
    await ctx.close();
  }
};
