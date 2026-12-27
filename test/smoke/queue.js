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
    // "queue" heard as "kyon" (real log, 2026-12-27)
    await say(p, 'iris kyon believer');
    check(await waitFor(async () => (await items(p)) === 'Stronger | Iris | Believer'), `${T} "kyon believer" is "queue believer"`);
    await say(p, 'iris no');
    await waitFor(async () => (await items(p)) === 'Stronger | Iris | Believer - Live');
    await say(p, 'iris no');
    await waitFor(async () => (await items(p)) === 'Stronger | Iris');
    check((await plays(p)) === before, `${T} ... and the music went on`);
    // A real "Kyon" song (user, 2026-12-28): not queued as another song, and the music goes on.
    await say(p, 'iris kyon na hum tum');
    check(await waitFor(async () => /Kyon[^]*Na Tum Jaano Na Hum/.test(await text(p, '#choices'))), `${T} "kyon na hum tum" offers both readings`);
    check((await items(p)) === 'Stronger | Iris' && (await plays(p)) === before, `${T} ... and neither plays nor queues by itself`);
    // Without the voice.
    await p.evaluate(() => window.dispatchEvent(new CustomEvent('akon:resolved', { detail: { action: 'x' } })));
    await say(p, 'iris play stronger');
    await waitFor(() => p.$('#choices .q-add'));
    await sleep(400);
    await shot(p, `${vp.tag}-choices`);
    await p.click('#choices .choice-row:nth-child(2) .q-add');
    check(await waitFor(async () => /\| Stronger \(What/.test(await items(p))) && (await plays(p)) === before, `${T} the plus beside an option queues it`);
    await p.click('#dockQueue');
    await p.fill('#queueText', 'believer');
    await p.keyboard.press('Enter');
    await waitFor(() => p.$('#findList .q-add'));
    await sleep(400);
    await shot(p, `${vp.tag}-search`);
    await p.click('#findList li:nth-child(1) .q-add');
    check(await waitFor(async () => /\| Believer$/.test(await items(p))) && (await plays(p)) === before, `${T} a song found in the panel goes into the queue`);
    check((await p.$$('#findList li')).length === 0, `${T} ... and the search is ready for another`);
    await p.fill('#queueText', 'nothing like it');
    await p.keyboard.press('Enter');
    check(await waitFor(async () => /Nothing found/.test(await text(p, '#findNote'))), `${T} the search says when it finds nothing`);
    await p.click('#queueList li:nth-child(4) .q-remove');
    await p.click('#queueList li:nth-child(3) .q-remove');
    await p.click('#upNextClose');
    await waitFor(async () => !(await visible(p, '#upNext')) && (await items(p)) === 'Stronger | Iris');
    check(await p.evaluate(() => document.getElementById('dockQueue').textContent === 'Up next (2)'), `${T} the button shows how many wait`);
    await say(p, 'iris add songs by arijit to the queue');
    check(await waitFor(async () => /one song at a time/.test(await text(p, '#phaseCaption'))), `${T} a singer can't be queued, and Iris says so`);
    await sleep(300);

    check(!(await p.$('#menu #queueBtn')) && await visible(p, '#dockQueue'), `${T} "Up next" is on the main screen, not in the menu`);
    await p.click('#dockQueue');
    check(await waitFor(() => visible(p, '#upNext')), `${T} the list opens`);
    check((await names(p)) === 'Stronger | Iris', `${T} it shows the queue in order`);
    check(await waitFor(async () => (await p.$$eval('#afterList .choice-title', (l) => l.map((x) => x.textContent).join())) === 'rest1,rest2'), `${T} and what follows, without repeats`);
    await sleep(500);
    await shot(p, `${vp.tag}-up-next`);
    check(await p.evaluate(() => { const d = document.getElementById('upNext'); return d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= window.innerWidth; }), `${T} nothing sticks out sideways`);
    // Drag the first song below the second, by its handle, and back with the keyboard.
    const at = async (sel) => { const r = await (await p.$(sel)).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    const [x1, y1] = await at('#queueList li:nth-child(1) .q-grip');
    const [, y2] = await at('#queueList li:nth-child(2) .q-grip');
    await p.mouse.move(x1, y1); await p.mouse.down();
    await p.mouse.move(x1, y1 + 30, { steps: 3 });
    await shot(p, `${vp.tag}-drag`);
    await p.mouse.move(x1, y2 + 5, { steps: 5 }); await p.mouse.up();
    check((await items(p)) === 'Iris | Stronger' && (await names(p)) === 'Iris | Stronger', `${T} a song can be dragged down (${await items(p)})`);
    await p.focus('#queueList li:nth-child(2) .q-grip');
    await p.keyboard.press('ArrowUp');
    check((await items(p)) === 'Stronger | Iris', `${T} ... and moved with the arrow keys`);
    check(await p.evaluate(() => document.activeElement.closest('li') === document.querySelector('#queueList li')), `${T} ... keeping the focus`);
    check(!(await calls(p)).includes('nextTrack'), `${T} ... without skipping the song`);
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

    // Another song in between: the queue waits, and goes on after it.
    for (const n of ['stronger next', 'iris next']) { await say(p, `iris play ${n}`); if (n[0] === 's') { await waitFor(() => p.$('#choices .choice-num')); await say(p, 'iris option one'); } await sleep(200); }
    await waitFor(async () => (await items(p)) === 'Iris | Stronger');
    await say(p, 'iris play believer');
    await waitFor(async () => (await text(p, '#dockTitle')) === 'Believer');
    await sleep(300);
    check((await items(p)) === 'Iris | Stronger', `${T} playing another song keeps the queue`);
    const sentBefore = await queued(p);
    for (const [left, name] of [['Stronger', 'Iris'], ['', 'Stronger']]) {
      await p.evaluate(() => window.__player._set({ position: 200000 }));
      await waitFor(async () => p.evaluate(() => window.__queued.length === 1));
      await p.evaluate(() => window.__player._move('next'));
      check(await waitFor(async () => (await text(p, '#dockTitle')) === name && (await items(p)) === left), `${T} after it the queue goes on with ${name}`);
    }
    const extra = (await queued(p)) - sentBefore;

    // By itself, near the end of a song.
    await say(p, 'iris queue iris');
    await waitFor(async () => (await items(p)) === 'Iris');
    await p.evaluate(() => window.__player._set({ position: 200000 }));
    check(await waitFor(async () => (await queued(p)) === 4 + extra), `${T} near the end the next song goes to Spotify`);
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
