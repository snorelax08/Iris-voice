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
      // The page slept and Spotify dropped the player: 404 for that device from then on (real log).
      await page.evaluate(() => { window.__drop(); });
      await say(page, `iris play ${what}`);
      check(await waitFor(async () => (await playing(page)) === uri, 6000), `phone: a lost Spotify player is replaced and plays (${what})`);
      await ctx.close();
    }),
    async () => {
      const { page, ctx } = await open(393, IPHONE);
      await say(page, 'iris play believer');
      await waitFor(async () => (await playing(page)) === 'spotify:track:believer');
      await waitFor(() => bodyHas(page, 'phase-idle'), 8000);
      await say(page, 'iris pause');
      await waitFor(() => page.evaluate(() => window.__player.state.paused));
      await page.evaluate(() => {
        const p = window.__player;
        p._set({ position: 61000 });
        window.__drop();
        p.resume = () => Promise.resolve(); // says yes, does nothing
      });
      await say(page, 'iris resume');
      check(await waitFor(async () => (await page.evaluate(() => window.__player.id)) === 'fake-device-2' && (await playing(page)) === 'spotify:track:believer', 8000), 'phone: "resume" on a lost player goes on with the song on a new one');
      const body = await page.evaluate(() => window.__plays[window.__plays.length - 1]);
      check(body.position_ms === 61000, `phone: and from where it was (${JSON.stringify(body)})`);
      const taps = () => page.evaluate(() => window.__player.calls.filter((c) => c === 'activateElement').length);
      await page.mouse.click(5, 300); await page.mouse.click(5, 300);
      check((await taps()) === 1, 'phone: the new player gets its own tap for sound, once');
      await ctx.close();
    },
    async () => {
      const { page, ctx } = await open(393, IPHONE);
      const hide = (on) => page.evaluate((h) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
        document.dispatchEvent(new Event('visibilitychange'));
      }, on);
      const id = () => page.evaluate(() => window.__player.id);
      const later = (ms) => page.evaluate((m) => { const real = Date.now; Date.now = () => real() + m; }, ms);
      await hide(true); await later(60000); await hide(false); await h.sleep(2200);
      check((await id()) === 'fake-device', 'phone: back after a minute, a player that still works is kept');
      await page.evaluate(() => window.__drop());
      const transfers = await page.evaluate(() => window.__api.filter((a) => a === 'PUT /me/player').length);
      await hide(true); await later(60000); await hide(false);
      check(await waitFor(async () => (await id()) === 'fake-device-2', 5000), 'phone: back after a minute, a dropped player is replaced before any command');
      await h.sleep(300);
      check((await page.evaluate(() => window.__api.filter((a) => a === 'PUT /me/player').length)) === transfers, 'phone: and it does not take music from another device');
      await ctx.close();
    },
    async () => {
      const { page, ctx } = await open(393, IPHONE);
      const id = () => page.evaluate(() => window.__player.id);
      // The Play button on a player that Spotify dropped while it played; no pause was reported.
      await say(page, 'iris play believer');
      await waitFor(async () => (await playing(page)) === 'spotify:track:believer');
      await waitFor(() => bodyHas(page, 'phase-idle'), 8000);
      await page.evaluate(() => { const p = window.__player; p._set({ paused: true, position: 5000 }); p.resume = () => Promise.resolve(); window.__drop(); window.__api.length = 0; });
      await page.click('#dockPlay');
      check(await waitFor(async () => (await id()) === 'fake-device-2' && (await playing(page)) === 'spotify:track:believer', 6000), 'phone: the Play button on a lost player goes on with the song');
      // An album that is gone: 404, but the player is fine.
      await page.evaluate(() => { const real = window.fetch; let n = 0; window.fetch = (u, o) => (/player\/play/.test(String(u)) && !n++ ? Promise.resolve(new Response('{"error":{"message":"Resource not found"}}', { status: 404 })) : real(u, o)); });
      await say(page, 'iris play iris');
      await waitFor(async () => (await playing(page)) === 'spotify:track:iris');
      check((await playing(page)) === 'spotify:track:iris' && (await id()) === 'fake-device-2', 'phone: another kind of 404 does not cost the player');
      // Pause while the new player is being made.
      await page.evaluate(() => { window.__drop(); });
      await page.evaluate(() => { const S = window.Spotify.Player.prototype; const c = S.connect; S.connect = function () { this.on = true; setTimeout(() => { this.on = false; c.call(this); }, 1500); return Promise.resolve(true); }; });
      const got = page.evaluate(() => SpotifyController.playTrack('spotify:track:believer'));
      await h.sleep(600);
      await page.evaluate(() => SpotifyController.pause());
      const answer = await got;
      check(answer === null && !(await playing(page)), `phone: a pause wins over a song still waiting for the new player (${answer}, ${await playing(page)})`);
      await ctx.close();
    },
    async () => {
      const { page, ctx } = await open(393, IPHONE);
      await page.evaluate(() => { window.__drop(); window.__noNewPlayer = true; });
      await say(page, 'iris play believer');
      check(await waitFor(async () => /Reload the page/.test(await text(page, '#matchHint')), 16000), 'phone: if even a new player fails, Iris says to reload');
      await ctx.close();
    },
    async () => {
      const { page, ctx } = await open(393, IPHONE);
      // The real log of 10:06 PM: every new player says "ready", and Spotify knows none of them.
      await say(page, 'iris play believer');
      await waitFor(async () => (await playing(page)) === 'spotify:track:believer');
      await waitFor(() => bodyHas(page, 'phase-idle'), 8000);
      await page.evaluate(() => { const p = window.__player; p._set({ paused: true, position: 5000 }); p.resume = () => Promise.resolve(); window.__drop(); window.__deadForGood = true; });
      await say(page, 'iris resume');
      check(await waitFor(async () => /Reload the page/.test(await text(page, '#matchHint')), 16000), 'phone: new players that Spotify does not know end in "Reload the page", not in "Try again?"');
      check((await page.evaluate(() => document.querySelectorAll('iframe[src*="sdk.scdn.co"]').length)) === 0, 'phone: no player that Spotify may still find is left behind');
      // "Resume", then "pause" while the new player is being made: the pause is the newer one.
      await page.evaluate(() => { window.__deadForGood = false; window.__noList = true; window.__plays = []; });
      const resumed = page.evaluate(() => SpotifyController.control('resume'));
      await h.sleep(500);
      const at = Date.now();
      const paused = await page.evaluate(() => SpotifyController.control('pause'));
      check(paused.verified === null && Date.now() - at < 500, `phone: a pause while the player is being made is done at once (${JSON.stringify(paused)})`);
      check(!(await page.evaluate(() => !!SpotifyController.getDeviceId() && window.__plays.length)), 'phone: a new player is not used while Spotify gives no list of devices');
      await page.evaluate(() => { window.__noList = false; });
      const r1 = await resumed;
      await h.sleep(300);
      check(r1.verified === null && (await page.evaluate(() => window.__plays.length)) === 0, `phone: and the older "resume" does not start the music after it (${JSON.stringify(r1)})`);
      await page.evaluate(() => { const p = window.__player; p.resume = () => Promise.resolve(); });
      await waitFor(() => bodyHas(page, 'phase-idle'), 8000);
      await say(page, 'iris resume');
      check(await waitFor(async () => (await playing(page)) === 'spotify:track:believer', 8000), 'phone: and the next "resume" tries again and goes on with the song');
      check((await page.evaluate(() => window.__plays[window.__plays.length - 1].position_ms)) === 5000, 'phone: from where it was');
      check((await page.evaluate(() => document.querySelectorAll('iframe[src*="sdk.scdn.co"]').length)) === 1, 'phone: only one Spotify frame is left in the page');
      await ctx.close();
    }
  ];
  const queue = scenarios.slice();
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) await queue.shift()(); }));
};
