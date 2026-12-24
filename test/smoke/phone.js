// Smoke scenarios for phones, from the real iPhone logs and screenshot of 2026-12-24.
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';

module.exports = async function phone(browser, h) {
  const { newPage, check, text, calls, say, bodyHas, waitFor, shot } = h;
  const open = async (width, userAgent) => {
    const s = await newPage(browser, { viewport: { width, height: 660 }, userAgent });
    await waitFor(async () => (await text(s.page, '#listeningStatus')) === 'Player ready');
    await waitFor(() => bodyHas(s.page, 'phase-idle'));
    return s;
  };
  const playing = (page) => page.evaluate(() => window.__player.state && window.__player.state.track_window.current_track.uri);

  // Visible things in the bar and the player row that overlap, or stick out of the screen.
  const crowded = (page) => page.evaluate(() => {
    const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const out = [];
    const groups = [['.wordmark', '#micPillLabel', '.mic-dot', '#micRetry', '.top-actions .icon-btn'], ['.transport .t-btn', '.spotify img']];
    for (const sels of groups) {
      const els = sels.flatMap((s) => [...document.querySelectorAll(s)]).filter(seen);
      els.forEach((a, i) => {
        // The text itself, not its box: the name's box is taller than its letters.
        const box = (el) => { if (!el.matches('.wordmark')) return el.getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
        const x = box(a);
        if (x.left < 0 || x.right > innerWidth) out.push(`${a.id || a.className} off screen`);
        els.slice(i + 1).forEach((b) => {
          const y = box(b);
          if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 0.5 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 0.5) out.push(`${a.id || a.className} on ${b.id || b.className}`);
        });
      });
    }
    return out;
  });

  const layoutAt = (width, ua) => async () => {
    const { page, ctx } = await open(width, ua);
    await say(page, 'iris play believer');
    await waitFor(async () => (await playing(page)) === 'spotify:track:believer');
    await waitFor(() => bodyHas(page, 'phase-idle'), 8000);
    const bad = [];
    for (const [phase, reason] of [['idle'], ['listening'], ['off', 'muted'], ['off', 'blocked'], ['off', 'no-mic'], ['off', 'resting']]) {
      await page.evaluate((d) => window.dispatchEvent(new CustomEvent('akon:phase', { detail: d })), { phase, reason });
      (await crowded(page)).forEach((b) => bad.push(`${reason || phase}: ${b}`));
      if (phase === 'idle') await shot(page, `phone-${width}${ua ? '-iphone' : ''}`);
    }
    check(!bad.length, `phone ${width}px${ua ? ' iPhone' : ''}: nothing overlaps or is cut off (${bad.join('; ') || 'ok'})`);
    await ctx.close();
  };

  const scenarios = [
    ...[320, 360, 393, 430].flatMap((w) => [layoutAt(w), layoutAt(w, IPHONE)]),
    async () => {
      const { page, ctx } = await open(393, IPHONE);
      await say(page, 'iris play believer');
      await waitFor(async () => (await playing(page)) === 'spotify:track:believer');
      await waitFor(() => bodyHas(page, 'phase-idle'), 8000);
      await say(page, 'iris volume 40');
      check(await waitFor(async () => /side buttons/.test(await text(page, '#matchHint'))), 'phone: "volume 40" on an iPhone says who can change it');
      check(!(await calls(page)).some((c) => c.startsWith('setVolume')), 'phone: the music is not "lowered" on an iPhone');
      await ctx.close();
    },
    async () => {
      const { page, ctx } = await open(393, IPHONE);
      // Spotify accepts the first request and nothing happens (real log).
      await page.evaluate(() => { const p = window.__player; const real = p._play.bind(p); let n = 0; p._play = (u) => { if (n++) real(u); }; });
      await say(page, 'iris play believer');
      check(await waitFor(async () => (await playing(page)) === 'spotify:track:believer', 8000), 'phone: a song Spotify accepted but did not start is asked for again');
      check(!/isn't playing/.test(await text(page, '#matchHint') || ''), 'phone: and then there is no "isn\'t playing yet"');
      await ctx.close();
    },
    ...[['believer', 'spotify:track:believer'], ['some coldplay', 'spotify:artist:coldplay'], ['some jazz', 'spotify:track:disc0']].map(([what, uri]) => async () => {
      const { page, ctx } = await open(393, IPHONE);
      // The phone's player lost its connection: 404 until it connects again.
      await page.evaluate(() => {
        const p = window.__player;
        const before = p.calls.filter((c) => c === 'connect').length;
        const real = window.fetch;
        window.fetch = (u, o) => (/\/me\/player\/play/.test(String(u)) && p.calls.filter((c) => c === 'connect').length === before
          ? Promise.resolve(new Response('{"error":"Device not found"}', { status: 404 })) : real(u, o));
      });
      await say(page, `iris play ${what}`);
      check(await waitFor(async () => (await playing(page)) === uri, 6000), `phone: a lost Spotify player is connected again and plays (${what})`);
      await ctx.close();
    })
  ];
  const queue = scenarios.slice();
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) await queue.shift()(); }));
};
