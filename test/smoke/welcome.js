// Smoke scenarios for the first-time welcome (welcome.js, own-eye.js).
module.exports = async function welcome(browser, h) {
  const { newPage, check, sleep, text, visible, say, bodyHas, waitFor, shot, light } = h;
  // The 3D eye is drawn by the processor here, so only the eye's own scenario has it.
  const FLAT = `localStorage.setItem('iris.flags', '{"eye3d":false}')`;
  const open = async (opts) => {
    const s = await newPage(browser, { welcomeDone: false, firstRunDone: false, init: [FLAT], ...opts });
    await waitFor(() => bodyHas(s.page, 'welcoming'));
    return s;
  };
  const rows = (p) => p.$$eval('#wList li:not(.none) span', (l) => l.map((x) => x.textContent));
  const picks = (p) => p.$$eval('#wPicks button span', (l) => l.map((x) => x.textContent));
  const big = (p, t) => waitFor(async () => (await text(p, '#wBig')) === t && !(await p.$eval('#wCol', (e) => e.classList.contains('away'))), 6000);
  const stored = (p, k = 'iris.profile') => p.evaluate((key) => JSON.parse(localStorage.getItem(key)), k);
  const lids = (p) => p.evaluate(() => window.IrisOwnEye.guide);
  const go = (p) => p.click('#wActs .go');
  // Type something, wait for its rows, press Enter.
  const pick = async (p, t) => { const n = (await picks(p)).length; await p.fill('#wBox', t); await p.press('#wBox', 'Enter'); return waitFor(async () => (await picks(p)).length === n + 1); };
  const middle = (p) => p.evaluate(() => { const g = window.IrisOwnEye.goal; return { x: g.x, y: g.y, R: g.R }; });
  const box = (p, sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });

  const scenarios = [
    // ---- the whole way through, by keyboard and voice
    async () => {
      const { page: p, ctx, state } = await open();
      check((await text(p, '#wBig')) === 'I’m Iris.' && !(await visible(p, '#micBtn')) && !(await visible(p, '#big')), 'welcome: opens on the name, the normal page is hidden');
      check((await light(p, { x: 5, y: 5 })) === 0, 'welcome: the page is true black');
      check(await p.evaluate(() => window.__speech.log.length === 0), 'welcome: the microphone is not asked for yet');
      await p.fill('#wBox', 'Atharwa');
      await p.press('#wBox', 'Enter');
      check(await big(p, 'Who do you never skip?') && /Atharwa/.test(await text(p, '#wSub')), 'welcome: then the artists, by name');
      check(await waitFor(async () => (await rows(p)).length === 5) && (await rows(p))[0] === 'Arijit Singh', `welcome: five artists to start from (${await rows(p)})`);
      check(await pick(p, 'weeknd') && (await picks(p))[0] === 'The Weeknd', 'welcome: type and Enter picks, even before the answer is there');
      await p.click('#wList li');
      check(await waitFor(async () => (await picks(p)).length === 2), 'welcome: tapping a suggestion picks it');
      check(!(await rows(p)).includes('The Weeknd'), 'welcome: a pick is no longer offered');
      await p.press('#wBox', 'ArrowDown');
      await p.press('#wBox', 'ArrowDown');
      const second = (await rows(p))[1];
      await p.press('#wBox', 'Enter');
      check(await waitFor(async () => (await picks(p)).includes(second)), 'welcome: arrow keys and Enter pick too');
      await p.click(`#wPicks button[aria-label="Remove ${second}"]`);
      check((await picks(p)).length === 2, 'welcome: tapping a pick takes it out');
      await p.fill('#wBox', 'zzz');
      check(await waitFor(async () => /Nothing on Spotify/.test(await text(p, '#wList'))), 'welcome: says when Spotify has nothing');
      await p.fill('#wBox', '');
      await go(p);
      for (const [title, count] of [['Happy', 1], ['Sad', 2], ['Chill', 0], ['Energy', 3]]) {
        check(await big(p, title), `welcome: ${title}`);
        await waitFor(async () => (await rows(p)).length > 0);
        if (title === 'Happy') check(/^The Weeknd song/.test((await rows(p))[0]), `welcome: songs by the picked artists come first (${(await rows(p)).slice(0, 2)})`);
        for (let i = 0; i < count; i++) { await p.click('#wList li'); await waitFor(async () => (await picks(p)).length === i + 1); }
        if (count === 3) check(await p.isDisabled('#wBox') && (await rows(p)).length === 0, 'welcome: three songs are enough');
        if (title === 'Energy') { await p.reload(); await big(p, 'Energy'); check((await picks(p)).length === 3, 'welcome: a reload keeps your place and your picks'); }
        if (count) await go(p); else await p.click('#wActs button:text("Skip")');
      }
      check(await big(p, '“Iris, play The Weeknd”'), `welcome: then says what to say ("${await text(p, '#wBig')}")`);
      check(await waitFor(() => bodyHas(p, 'phase-idle')), 'welcome: and only now listens');
      const saved = await stored(p);
      check(saved.picks.artists.length === 2 && saved.picks.energy.length === 3 && saved.picks.artists[0].px.length === 16 && (await stored(p, 'iris.welcome')) === null, 'welcome: the picks are saved');
      await say(p, 'iris play the weekend');
      check(await waitFor(async () => (await text(p, '#dockTitle')) !== 'Nothing playing', 6000), 'welcome: the first command plays');
      check(state.resolves.length === 0 && (await p.evaluate(() => window.__player.state.context.uri)) === 'spotify:artist:TheWeeknd', 'welcome: it plays the artist, not a song that sounds like the name');
      check(await waitFor(async () => !(await bodyHas(p, 'welcoming')) && !(await visible(p, '#welcome')) && await visible(p, '#micBtn') && !(await visible(p, '#firstRun'))), 'welcome: the normal page takes over');
      await say(p, 'iris play something sad');
      check(await waitFor(() => state.discovers.length === 1), 'welcome: a mood request goes to discovery');
      const f = state.discovers[0].favourites;
      check(f && f.sad.length === 2 && f.sad[0].uri.startsWith('spotify:track:') && f.artists[0] === 'The Weeknd' && !JSON.stringify(f).includes('px'), 'welcome: and takes the picks along');
      await p.reload();
      await waitFor(() => bodyHas(p, 'phase-idle'));
      check(!(await bodyHas(p, 'welcoming')) && (await text(p, '#big')) === 'Say “Iris”', 'welcome: it does not come back');
      check(state.errors.length === 0, `welcome: no errors ${state.errors.join(' | ')}`);
      await ctx.close();
    },
    // ---- the eye: shut, half asleep, shut again on Finish, then open in their colours
    async () => {
      const { page: p, ctx, state } = await open({ init: [], viewport: { width: 1000, height: 640 } });
      const iris = async () => { const g = await middle(p); return light(p, { x: g.x + g.R * 0.3, y: g.y + 4 }); };
      await sleep(800);
      check((await lids(p)).open === 0 && (await iris()) < 12, 'welcome: the eye is shut');
      await p.fill('#wBox', 'Atharwa');
      check((await lids(p)).open > 0, 'welcome: typing a name opens the eye a crack');
      await shot(p, 'welcome-name');
      await p.press('#wBox', 'Enter');
      await big(p, 'Who do you never skip?');
      for (const n of ['weeknd', 'cold', 'arijit']) await pick(p, n);
      await go(p);
      check(await waitFor(async () => (await iris()) > 12, 8000), 'welcome: half open while they pick');
      await shot(p, 'welcome-picking');
      for (const t of ['Happy', 'Sad', 'Chill', 'Energy']) { await big(p, t); await p.click('#wActs button:text("Skip")'); }
      check(await waitFor(async () => (await iris()) < 12), 'welcome: Finish shuts the eye');
      check(await waitFor(async () => (await iris()) > 25, 9000), 'welcome: then it opens');
      await sleep(1500);
      await shot(p, 'welcome-say');
      check(state.errors.length === 0, `welcome: the eye, no errors ${state.errors.join(' | ')}`);
      await ctx.close();
    },
    // ---- skipping everything, tapping instead of talking, doing it again
    async () => {
      const { page: p, ctx, state } = await open();
      for (let i = 0; i < 6; i++) { await p.click('#wActs button:text("Skip")'); await sleep(400); }
      check(await big(p, '“Iris, play something happy”'), 'welcome: everything can be skipped');
      await waitFor(() => bodyHas(p, 'phase-idle'));
      await p.click('#wActs button:text("Play it for me")');
      check(await waitFor(() => state.discovers.length === 1) && state.discovers[0].preferences.mood === 'happy', 'welcome: "Play it for me" does what you would have said');
      check(await waitFor(async () => (await text(p, '#dockTitle')) !== 'Nothing playing', 6000), 'welcome: and it plays');
      const before = await stored(p);
      await p.click('#diagBtn');
      await p.click('#welcomeAgainBtn');
      check(await waitFor(() => bodyHas(p, 'welcoming')) && await big(p, 'I’m Iris.'), 'welcome: can be done again from the help drawer');
      check((await stored(p)).seed === before.seed, 'welcome: what you had stays until you finish');
      await p.click('#wActs button:text("Keep what I had")');
      check(await waitFor(async () => !(await bodyHas(p, 'welcoming')) && await bodyHas(p, 'phase-idle')), 'welcome: and you can change your mind');
      check(state.errors.length === 0, `welcome: skip, no errors ${state.errors.join(' | ')}`);
      await ctx.close();
    },
    // ---- things going wrong
    async () => {
      const { page: p, ctx, state } = await open({ suggestFails: 1 });
      await p.fill('#wBox', 'A');
      await go(p);
      check(await waitFor(async () => /didn’t answer/.test(await text(p, '#wList'))), 'welcome: says when Spotify does not answer');
      check(await pick(p, 'cold'), 'welcome: and typing tries again');
      for (let i = 0; i < 5; i++) { await p.click(i ? '#wActs button:text("Skip")' : '#wActs .go'); await sleep(400); }
      await big(p, '“Iris, play Coldplay”');
      await waitFor(() => bodyHas(p, 'phase-idle'));
      await p.evaluate(() => window.__speech.error('not-allowed'));
      check(await waitFor(async () => /microphone is blocked/.test(await text(p, '#wActs .by'))) && await visible(p, '#wActs button:text("Play it for me")'), 'welcome: a blocked microphone says so and leaves a way on');
      check(state.errors.length === 0, `welcome: failures, no errors ${state.errors.join(' | ')}`);
      await ctx.close();
      const off = await newPage(browser, { welcomeDone: false, init: [`localStorage.setItem('iris.flags', '{"welcome":false}')`] });
      check(await waitFor(() => bodyHas(off.page, 'phase-idle')) && !(await bodyHas(off.page, 'welcoming')), 'welcome: the flag switches it off');
      await off.ctx.close();
    },
    // ---- it fits, with five long names
    async () => {
      for (const [w, hgt] of [[1440, 900], [1280, 620], [1024, 700], [390, 844], [360, 640]]) {
        const { page: p, ctx } = await open({ viewport: { width: w, height: hgt } });
        await p.evaluate(() => document.body.classList.remove('no-own-eye')); // measure the layout people with the eye get
        await p.fill('#wBox', 'Atharwa');
        await go(p);
        await big(p, 'Who do you never skip?');
        for (const n of ['Pandit', 'Royal', 'Nusrat', 'Shankar']) await pick(p, n);
        await waitFor(async () => (await rows(p)).length > 0);
        const four = (await rows(p)).length, list = await box(p, '#wList'), row = await box(p, '#wList li');
        await shot(p, `welcome-long-${w}x${hgt}`);
        await pick(p, 'Vishwa');
        const m = { col: await box(p, '#wCol'), acts: await box(p, '#wActs'), picks: await box(p, '#wPicks'), under: await box(p, '#wUnder'), eye: await middle(p), over: await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) };
        const clear = w > 820 ? m.col.right <= m.eye.x - m.eye.R : m.col.top >= m.eye.y + m.eye.R * 0.8;
        check(four >= 1 && row.bottom <= list.bottom + 1 && m.picks.bottom <= m.under.bottom + 1 && m.acts.bottom <= hgt && m.over <= 0 && clear, `welcome: five long names fit at ${w}x${hgt} (${four} suggestions beside four of them)`);
        await ctx.close();
      }
    }
  ];
  // Separate pages, so they can run side by side.
  await Promise.all(scenarios.map((s) => s()));
};
