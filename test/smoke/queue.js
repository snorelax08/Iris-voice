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
    // While typing, without Enter: one search for a quick word, and songs and playlists.
    await p.focus('#queueText');
    await p.keyboard.type('belie', { delay: 40 });
    check(await waitFor(async () => (await p.$$('#findList li')).length === 4), `${T} results come while typing`);
    check(state.searches.join() === 'belie', `${T} ... with one search, not one for each letter (${state.searches})`);
    await sleep(400);
    await shot(p, `${vp.tag}-search`);
    check(await p.evaluate(() => { const d = document.getElementById('upNext'); return d.scrollWidth <= d.clientWidth; }), `${T} the results fit`);
    await p.click('#findList li:nth-child(1) .q-add');
    check(await waitFor(async () => /\| Believer$/.test(await items(p))) && (await plays(p)) === before, `${T} a song found in the panel goes into the queue`);
    check((await p.$$('#findList li')).length === 0, `${T} ... and the search is ready for another`);
    const search = async (q) => { await p.fill('#queueText', q); await waitFor(async () => (await p.$$('#findList li')).length > 0, 1500); };
    await search('believer');
    await p.click('#findList li:nth-child(4) .q-add');
    check(await waitFor(async () => /let Iris read/.test(await text(p, '#findNote'))), `${T} a playlist that Spotify keeps closed says so`);
    await search('believer');
    await p.click('#findList li:nth-child(3) .q-add');
    check(await waitFor(async () => /\| Kyon \| Na Tum Jaano Na Hum$/.test(await items(p))) && /Added 2 songs/.test(await text(p, '#findNote')), `${T} a playlist's songs go into the queue`);
    check((await plays(p)) === before, `${T} ... and the music goes on`);
    await p.click('#queueList li:nth-child(6) .q-remove');
    await p.click('#queueList li:nth-child(5) .q-remove');
    await p.fill('#queueText', 'nothing like it');
    check(await waitFor(async () => /Nothing found/.test(await text(p, '#findNote'))), `${T} the search says when it finds nothing`);
    await p.fill('#queueText', 'fail');
    check(await waitFor(async () => /Search failed/.test(await text(p, '#findNote'))), `${T} ... and when it fails`);
    await p.fill('#queueText', '');
    check((await text(p, '#findNote')) === '', `${T} an empty field shows nothing`);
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
    // "After that": Spotify's songs, moved by hand.
    const afters = () => p.$$eval('#afterList .choice-title', (l) => l.map((x) => x.textContent).join());
    const dragTo = async (a, b, dy = 0) => {
      const [x, y] = await at(a); const [, to] = await at(b);
      await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x, (y + to) / 2, { steps: 5 }); await p.mouse.move(x, to + dy, { steps: 5 }); await p.mouse.up();
    };
    await (await p.$('#afterList li:nth-child(1) .q-grip')).click();
    check(await p.evaluate(() => SpotifyController.queueItems().length === 1), `${T} a click on a handle changes nothing`);
    await dragTo('#afterList li:nth-child(1) .q-grip', '#afterList li:nth-child(2) .q-grip', 5);
    check((await afters()) === 'rest2,rest1' && (await items(p)) === 'Stronger | rest2 | rest1', `${T} "After that" can be reordered (${await afters()})`);
    check((await text(p, '#dockQueue')) === 'Up next (1)', `${T} ... and does not count as the queue`);
    await dragTo('#afterList li:nth-child(2) .q-grip', '#queueList li:nth-child(1) .q-grip', -5);
    check((await names(p)) === 'rest1 | Stronger' && (await afters()) === 'rest2', `${T} a song can be dragged from there into the queue (${await names(p)})`);
    await sleep(200);
    await shot(p, `${vp.tag}-after`);
    await p.focus('#queueList li:nth-child(1) .q-grip');
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
    check((await names(p)) === 'Stronger' && (await afters()) === 'rest2,rest1', `${T} ... and back with the arrow keys (${await afters()})`);
    await p.click('#afterList li:nth-child(2) .q-remove');
    check((await afters()) === 'rest2' && (await plays(p)) === before, `${T} a song can be taken out of it`);
    await p.keyboard.press('Escape');
    check(await waitFor(async () => !(await visible(p, '#upNext'))), `${T} Escape closes it`);

    // Skipping: the queued song first, two quick skips pass two songs.
    await say(p, 'iris add iris to the queue');
    check(await waitFor(async () => (await items(p)) === 'Stronger | Iris | rest2'), `${T} a queued song goes before what follows`);
    await say(p, 'iris next');
    check(await waitFor(async () => (await text(p, '#dockTitle')) === 'Stronger', 5000), `${T} "next" plays the queued song`);
    check(await waitFor(async () => (await items(p)) === 'Iris | rest2'), `${T} ... which leaves the list`);
    await say(p, 'iris queue believer');
    await waitFor(async () => (await items(p)) === 'Iris | Believer | rest2');
    await p.evaluate(() => { document.getElementById('dockNext').click(); document.getElementById('dockNext').click(); });
    check(await waitFor(async () => (await text(p, '#dockTitle')) === 'Believer', 8000), `${T} two quick skips pass two songs`);
    check((await items(p)) === 'rest2' && (await queued(p)) === 3, `${T} each song was sent once (${await queued(p)})`);
    // The last song that was moved, then Spotify's list goes on behind the songs that played.
    await say(p, 'iris next');
    check(await waitFor(async () => (await text(p, '#dockTitle')) === 'spotify:track:rest2' && (await items(p)) === '', 5000), `${T} what follows plays in the new order`);
    await p.evaluate(() => window.__player._set({ repeat_mode: 2 })); // skipping a song on repeat must not get stuck in it
    await say(p, 'iris next');
    check(await waitFor(() => p.evaluate(() => { const b = window.__plays[window.__plays.length - 1]; return window.__player.state.repeat_mode === 1 && b.offset && b.offset.uri === 'spotify:track:rest2' && b.position_ms === 179500; }), 5000), `${T} then Spotify goes on after them`);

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
    check(await waitFor(async () => (await queued(p)) === 5 + extra), `${T} near the end the next song goes to Spotify`);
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
    // From the code review. "No" after the plus of an option is about the queue, not the music.
    await p.evaluate(() => SpotifyController.queueItems().forEach((i) => SpotifyController.queueRemove(i.id)));
    await say(p, 'iris play stronger');
    await waitFor(() => p.$('#choices .q-add'));
    await p.click('#choices .q-add');
    await waitFor(async () => (await items(p)) === 'Stronger');
    const quiet = await plays(p);
    await say(p, 'iris no');
    check(await waitFor(async () => /^Stronger \(What/.test(await items(p))) && (await plays(p)) === quiet, `${T} "no" after a tapped plus queues the next option (${await items(p)})`);
    // A playlist played from the panel: "no" must not go back to the older request.
    await p.click('#dockQueue');
    await search('believer');
    await p.click('#findList li:nth-child(3) .q-play');
    check(await waitFor(() => p.evaluate(() => window.__plays[window.__plays.length - 1].context_uri === 'spotify:playlist:mix')), `${T} a playlist can be played from the panel`);
    await sleep(300);
    const played = await plays(p);
    await say(p, 'iris no');
    await sleep(400);
    check((await plays(p)) === played, `${T} ... and "no" skips, and plays nothing of the older request`);
    // The list on screen is a moment old: the song that has just begun is not taken along.
    await p.evaluate(() => { SpotifyController.queueItems().forEach((i) => SpotifyController.queueRemove(i.id)); window.__queued.length = 0; window.__player._ctx = 'spotify:artist:x'; window.__player._play('spotify:track:one'); });
    await waitFor(async () => (await afters()) === 'rest1,rest2');
    check(await p.evaluate(() => { window.__player._play('spotify:track:rest1'); SpotifyController.queueMove('spotify:track:rest2', 0, true); return SpotifyController.queueItems().map((i) => i.name).join(); }) === 'rest2', `${T} the song that has just begun is not queued again`);
    await p.evaluate(() => { SpotifyController.queueItems().forEach((i) => SpotifyController.queueRemove(i.id)); SpotifyController.queueAdd({ uri: 'spotify:track:rest1', name: 'rest1' }); window.__player._set({ position: 60000 }); });
    const again = await p.evaluate(() => SpotifyController.control('next'));
    check(again.verified === true, `${T} "next" into the same song again counts as done`);
    // An artist: Spotify can't be sent to one of its songs, so what is behind them plays as a list.
    await p.evaluate(() => { SpotifyController.queueMove('spotify:track:rest2', 0, true); window.__more = ['rest3']; });
    await say(p, 'iris next');
    await waitFor(async () => (await text(p, '#dockTitle')) === 'spotify:track:rest2', 5000);
    await say(p, 'iris next');
    check(await waitFor(() => p.evaluate(() => { const b = window.__plays[window.__plays.length - 1]; return b.uris && b.uris.includes('spotify:track:rest3') && !b.uris.includes('spotify:track:rest2'); }), 5000), `${T} after an artist's reordered songs come others, not the same again (${JSON.stringify(await p.evaluate(() => window.__plays[window.__plays.length - 1]))})`);
    // Clearing it, with the button and by voice.
    await p.evaluate(() => { SpotifyController.queueItems().forEach((i) => SpotifyController.queueRemove(i.id)); window.__player._ctx = 'spotify:album:x'; window.__player._play('spotify:track:one'); });
    const clearShown = () => visible(p, '#queueClear');
    check(!(await clearShown()), `${T} an empty queue has no "Clear"`);
    await say(p, 'iris clear the queue');
    check(await waitFor(async () => /already empty/.test(await text(p, '#phaseCaption'))), `${T} ... and Iris says it is empty`);
    if (!(await visible(p, '#upNext'))) await p.click('#dockQueue');
    const fill3 = () => p.evaluate(() => ['a', 'b', 'c'].forEach((n) => SpotifyController.queueAdd({ uri: `spotify:track:${n}`, name: n, artists: ['X'] })));
    await fill3();
    const [still, skips] = [await plays(p), (await calls(p)).filter((c) => c === 'nextTrack').length];
    await sleep(300);
    await shot(p, `${vp.tag}-clear`);
    check(await p.evaluate(() => { const b = document.getElementById('queueClear').getBoundingClientRect(); return b.width >= 44 && b.height >= 44 && b.right <= innerWidth; }), `${T} "Clear" is big enough for a finger`);
    await waitFor(async () => (await afters()) === 'rest1,rest2,rest3');
    const follows = await afters();
    await p.click('#queueClear');
    check((await items(p)) === '' && (await names(p)) === '' && !(await clearShown()), `${T} "Clear" empties the queue`);
    check(follows === 'rest1,rest2,rest3' && (await afters()) === follows, `${T} ... and leaves "After that" (${await afters()})`);
    check(await p.evaluate(() => document.activeElement.id === 'upNextClose'), `${T} ... and the keyboard focus stays in the panel`);
    await fill3();
    await say(p, 'iris queue khali karo');
    check(await waitFor(async () => (await items(p)) === '' && /Cleared the queue/.test(await text(p, '#phaseCaption'))), `${T} the voice clears it too`);
    check((await text(p, '#dockQueue')) === 'Up next', `${T} ... and the count goes`);
    check((await plays(p)) === still && (await calls(p)).filter((c) => c === 'nextTrack').length === skips, `${T} ... while the music goes on`);
    // A song that Spotify has can't be taken back.
    await fill3();
    await p.evaluate(() => window.__player._set({ position: 200000 }));
    check(await waitFor(() => p.evaluate(() => SpotifyController.queueItems()[0].sent)), `${T} near the end the first song is with Spotify`);
    await say(p, 'iris clear the queue');
    check(await waitFor(async () => (await items(p)) === 'a' && /a is already lined up/.test(await text(p, '#phaseCaption'))), `${T} then clearing keeps that one, and Iris says so`);
    check(!(await clearShown()) && /Spotify has this one/.test(await text(p, '#queueNote')), `${T} ... and so does the panel`);
    await shot(p, `${vp.tag}-clear-kept`);
    check(state.errors.length === 0, `${T} no page errors ${state.errors.join(' | ')}`);
    await ctx.close();
  }
};
