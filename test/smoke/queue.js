// The queue through the real UI: voice, the "Up next" list, and the hand-over to (fake) Spotify.
module.exports = async function queue(browser, h) {
  const { newPage, check, sleep, text, visible, calls, say, waitFor, shot } = h;
  const names = (p) => p.$$eval('#queueList .choice-title', (l) => l.map((x) => x.textContent).join(' | '));
  const plays = (p) => p.evaluate(() => (window.__plays || []).length);
  const queued = (p) => p.evaluate(() => window.__api.filter((a) => a.startsWith('POST /me/player/queue')).length);
  const items = (p) => p.evaluate(() => SpotifyController.queueItems().map((i) => i.name).join(' | '));

  for (const vp of [{ width: 1440, height: 900, tag: 'desktop' }, { width: 390, height: 844, tag: 'mobile' }]) {
    const T = `queue ${vp.tag}:`;
    const { page: p, ctx, state } = await newPage(browser, { viewport: vp });
    await waitFor(async () => (await text(p, '#listeningStatus')) === 'Player ready');
    await sleep(300);

    await say(p, 'iris add believer to the queue');
    check(await waitFor(async () => (await text(p, '#dockTitle')) === 'Believer'), `${T} with nothing playing, the song just plays`);
    const before = await plays(p);

    await say(p, 'iris add iris by the goo goo dolls to the queue');
    check(await waitFor(async () => (await items(p)) === 'Iris'), `${T} "add X to the queue" puts it in the list`);
    check(await waitFor(async () => /Added Iris to the queue/.test(await text(p, '#phaseCaption'))), `${T} Iris says so`);
    await sleep(700);
    await shot(p, `${vp.tag}-queued`);

    await say(p, 'iris play stronger next');
    check(await waitFor(() => p.$('#choices .choice-num')), `${T} an unclear title still asks which one`);
    await say(p, 'iris option one');
    check(await waitFor(async () => (await items(p)) === 'Stronger | Iris'), `${T} "play X next" goes before the others, also after a choice (${await items(p)})`);
    await say(p, 'iris add this to the queue');
    check(await waitFor(async () => (await items(p)) === 'Stronger | Iris | Believer'), `${T} "add this" queues the song playing`);
    check((await plays(p)) === before && (await text(p, '#dockTitle')) === 'Believer', `${T} the music went on all the while`);
    check((await queued(p)) === 0, `${T} nothing is sent to Spotify yet`);
    await say(p, 'iris no');
    check(await waitFor(async () => (await items(p)) === 'Stronger | Iris'), `${T} "no" takes the last one out again`);
    check(!(await calls(p)).includes('nextTrack'), `${T} ... and does not skip`);
    await say(p, 'iris add songs by arijit to the queue');
    check(await waitFor(async () => /one song at a time/.test(await text(p, '#phaseCaption'))), `${T} a singer can't be queued, and Iris says so`);
    await sleep(300);

    if (vp.tag === 'desktop') await p.click('#dockQueue');
    else { check(!(await visible(p, '#dockQueue')), `${T} no extra button in the tight row`); await p.click('#menuBtn'); check((await text(p, '#queueBtn')) === 'Up next (2)', `${T} the menu shows how many wait`); await p.click('#queueBtn'); }
    check(await waitFor(() => visible(p, '#upNext')), `${T} the list opens`);
    check((await names(p)) === 'Stronger | Iris', `${T} it shows the queue in order`);
    check(await waitFor(async () => (await p.$$eval('#afterList .choice-title', (l) => l.map((x) => x.textContent).join())) === 'rest1,rest2'), `${T} and what follows, without repeats`);
    await sleep(500);
    await shot(p, `${vp.tag}-up-next`);
    check(await p.evaluate(() => { const d = document.getElementById('upNext'); return d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= window.innerWidth; }), `${T} nothing sticks out sideways`);
    await p.click('#queueList li:nth-child(2) .q-remove');
    check(await waitFor(async () => (await names(p)) === 'Stronger'), `${T} the cross removes a song`);
    await p.keyboard.press('Escape');
    check(await waitFor(async () => !(await visible(p, '#upNext'))), `${T} Escape closes it`);

    // Skipping: the queued song first, two quick skips pass two songs.
    await say(p, 'iris add iris to the queue');
    await waitFor(async () => (await items(p)) === 'Stronger | Iris');
    await say(p, 'iris next');
    check(await waitFor(async () => (await text(p, '#dockTitle')) === 'Stronger', 5000), `${T} "next" plays the queued song`);
    check(await waitFor(async () => (await items(p)) === 'Iris'), `${T} ... which leaves the list`);
    await say(p, 'iris queue believer');
    await waitFor(async () => (await items(p)) === 'Iris | Believer');
    await p.evaluate(() => { document.getElementById('dockNext').click(); document.getElementById('dockNext').click(); });
    check(await waitFor(async () => (await text(p, '#dockTitle')) === 'Believer', 8000), `${T} two quick skips pass two songs`);
    check((await items(p)) === '' && (await queued(p)) === 3, `${T} each song was sent once (${await queued(p)})`);

    // By itself, near the end of a song.
    await say(p, 'iris queue iris');
    await waitFor(async () => (await items(p)) === 'Iris');
    await p.evaluate(() => window.__player._set({ position: 200000 }));
    check(await waitFor(async () => (await queued(p)) === 4), `${T} near the end the next song goes to Spotify`);
    await p.evaluate(() => window.__player._move('next'));
    check(await waitFor(async () => (await items(p)) === ''), `${T} and leaves the list when it starts`);

    // While paused.
    const n = await plays(p);
    await say(p, 'iris pause');
    await waitFor(async () => (await text(p, '#playbackStatus')) === 'Paused');
    await say(p, 'iris play believer next');
    check(await waitFor(async () => (await items(p)) === 'Believer'), `${T} works while paused`);
    await sleep(300);
    check((await plays(p)) === n && (await text(p, '#playbackStatus')) === 'Paused', `${T} ... and stays paused`);
    check(state.errors.length === 0, `${T} no page errors ${state.errors.join(' | ')}`);
    await ctx.close();
  }
};
