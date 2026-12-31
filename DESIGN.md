# Iris — "Wide awake"

The page is an eye. A 3D eyeball looks out through it, takes its colours from the album cover,
and shows what Iris is doing by how it behaves. Next to it is one column with one small line and
one very big line: the song name, your own words while you speak, or what Iris needs from you.

## Files

| File | Role |
|---|---|
| `frontend/eye.js` | The 3D eye: one WebGL2 shader, no library. Lids, gaze, pupil, blink. `window.IrisEye`. |
| `frontend/palette.js` | Album cover pixels -> page and iris colours (OKLCH). Pure, tested in `test/palette.test.js`. |
| `frontend/stage.js` | Which words are big, how they fit, player buttons, options, notes, full screen, menu, log out. |
| `frontend/share.js` | The picture for stories and posts, and its dialog. `window.IrisShare`. |
| `frontend/lyrics.js` | Live lyrics: fetches them, follows the song, moves the eye along the line. `window.IrisLyrics`. |
| `frontend/widget.js` | The mini player: a small window on top of the others that copies the page. `window.IrisWidget`. |
| `frontend/stage.css` | The only stylesheet. (`style.css` and `polish.css` are gone; what was still used moved here.) |
| `frontend/iris.js` | Captions, `body.phase-*`, and the 2D eye used when the 3D one can't run. |
| `frontend/polish.js` | Toasts, recent commands, hint text, keyboard. Unchanged. |
| `frontend/fonts/` | Anek Latin (variable width and weight), SIL Open Font License, served by us. Anek Devanagari (weight only) loads when Hindi letters are on the page. JetBrains Mono (one weight, same licence) is for the mini player's sleeve. |
| `frontend/icon.svg`, `icon-192.png`, `icon-512.png` | "Sound iris": an iris made of sound bars. The SVG has fewer, thicker bars so it reads at tab size. |

Script order: `flags.js`, `analytics.js`, Spotify SDK, `intent.js`, `verify.js`, `context.js`, `spotify.js`,
`voice.js`, `voicelevel.js`, `duck.js`, `app.js`, `polish.js`, `palette.js`, `eye.js`, `share.js`, `lyrics.js`, `stage.js`, `widget.js`, `iris.js`.
`stage.js` must come before `iris.js`: it decides whether the 2D eye is needed.

## What the eye means

| The eye | Means |
|---|---|
| Blinks, opens in new colours that spread over the page | A new song |
| Wide open, big pupil, ring of light, looks at you | Listening |
| Small pupil, light sweeping round | Thinking |
| Looks at each option in turn | Which one did you mean? |
| Half shut | Paused |
| Shut | Microphone off, blocked or missing |
| Glances left or right | Previous or next |
| Moves along a line of lyrics | That line is being sung |

The reflection in the eye is a window whose five panes are sound bars, like the icon.
Every song gets its own iris pattern, and the same song always gets the same one.
Nothing moves "to the beat": Spotify gives no audio data to apps like this one.

## Words

`#phaseCaption`, `#heardText` and `#dockTitle` hold the words for screen readers and are visually
hidden. `headline()` in `stage.js` picks what people see (`#said`, `#big`, `#suffix`):

| When | Small line | Big line |
|---|---|---|
| Signed out | | Connect Spotify to begin |
| Nothing played yet | | Say "Iris" |
| Listening / thinking | Listening / Thinking | your words |
| Song just found | You said "..." | song name |
| Song playing | Say "Iris" | song name |
| Choosing | You said "..." | Which one? |
| Not found, a question | You said "..." | what Iris answers |

`fit()` tries five letter widths and keeps the best one: short names stretch wide, long names get
narrow and use more lines. Above 26 letters the eye also gets smaller and moves aside. "(From ...)",
"- Live" and similar go on the smaller third line.

## Lyrics

With "Lyrics" on, a new song still shows its name for 2.6 seconds. Then the lyrics take the place of the big
words, and the name moves to the player. The line being sung opens like an eyelid; the others are smaller and
dimmer, and nothing wraps anew when a line opens. Short lines stretch wide and long ones get narrow, like song
names. A pause of 4 seconds or more shows sound bars. Your own words, questions and answers always go first.

LRCLIB knows when a line starts, not when each word does. The eye's pace along a line is a guess from its
length, so no word is marked as the one being sung. Without times, the words are a plain page to scroll.
With `prefers-reduced-motion` the eye stays still and the lines jump instead of glide.

## Mini player

A small window that the browser keeps on top (Document Picture-in-Picture), for playback only. It copies the
song, colours and state from the page and presses the page's buttons, so nothing is decided in it.

One set of parts, three looks: `look-sleeve`, `look-folder`, `look-table`. `stage.css` places the parts in a fixed
size and `widget.js` scales that size to the window. The record is drawn once on a canvas; only its label turns,
and it stops when the music stops. The sleeve uses JetBrains Mono, the other two Anek Latin.

The label cuts the cover round, which Spotify's design rules don't allow. The owner chose it. The folder also shows
the cover whole, and every look carries Iris's icon and name. The owner chose that over Spotify's logo, which
Spotify's rules ask for; the logo and the link to the song stay on the page itself.

On phones, where no such window exists, the same parts fill the page (`.full`), upright at 352 x 590 or on their side
at 704 x 320, scaled to the screen. The rules there: near black, one card for the record, words in the same place in
every look, and the song's accent colour only on what moves. The cover stands whole on the sleeve and on the folder.
Movement always says something: the record out and turning, or the arm on it, means playing.

## Menu and sharing

The last button in the bar is a small iris in the song's colours. Its menu and the shared picture open like
an eye: from a slit to the whole shape. `IrisEye.still()` draws the eye of the current song at any size, and
`share.js` sets the words, cover and logos around it. A long name makes the eye smaller, as on the page. In a
story all words stay out of the top 200 px, where Instagram and WhatsApp put the
sender's name. Their reply bar sits below the picture on phones taller than 16:9.
There are four looks: "poster" (eye, name, cover), "player" (with the controls), "screen" (the whole phone
screen; icons come from `stage.css`, time and buttons from the page) and "eye" (nothing else, so a music sticker fits).
The picture is ready before you tap Share, because browsers refuse to share long after a tap.

## Colours

`--bg`, `--ink`, `--accent` come from the cover. Lightness is fixed, so text stays at 11:1 or better and
buttons at 7.8:1 or better on the covers tested. Black and white covers give a silver eye. With no
cover, or if its pixels can't be read, the page is slate.

## Spotify's rules

Covers are never cropped, covered, tinted, dimmed or animated. Spotify's own logo sits by the player and
links to the song on Spotify. The shared
picture follows the same rules; a picture can't hold a link, so the dialog offers "Copy song link".

## When things are limited

- No WebGL2, a software-only graphics card, or the card is lost: the 2D eye (`iris.js`) takes over, same page.
- Slow graphics card: the eye is drawn at a lower resolution (down to half) instead of dropping frames.
- About 30 frames a second at rest; nothing is drawn while the tab is hidden.
- `prefers-reduced-motion`: no blink, no colour wave, no moving words, no idle eye movement.

## Events

Names and payloads are unchanged: `akon:phase`, `akon:wake`, `akon:hearing`, `akon:heard`, `akon:state`,
`akon:match`, `akon:resolved`, `akon:autoplay-blocked`, `iris:listen`, `iris:select {index}`,
`iris:near-miss {text}`, `iris:server {state}`, `iris:login-failed`.

`SpotifyController.seek(ms)` is new (progress bar). Shuffle uses the existing `control('shuffle', on)`, so the
button only lights up when Spotify's own state says so. Log out uses the existing `POST /auth/logout`.

## Flags (`frontend/flags.js`)

| Flag | Default | Turns off |
|---|---|---|
| `fuzzyWake` | `true` | Fuzzy wake matching (exact wake words still work) |
| `nearMiss` | `true` | The "Almost heard" line (misses are still logged) |
| `duck` | `true` | Lowering music while listening |
| `earlyDuck` | `true` | Lowering it as soon as a voice is heard |
| `coldStart` | `true` | `/auth/status` retries + "Waking the server" |
| `eye3d` | `true` | The 3D eye (the 2D one is used) |
| `tint` | `true` | Colours from the cover (the page stays slate) |
| `didYouMean` | `true` | Tappable options (voice "option two" still works) |
| `firstRun` | `true` | First-visit steps |
| `ambient` | `true` | Full-screen eye button |
| `diagnostics` | `true` | The help and diagnostics drawer |
| `eyeThrottle` | `true` | 30 fps at rest |

`arc` (progress ring) is gone: the progress bar can be dragged now.

Per-browser override without editing code:
`localStorage.setItem('iris.flags', JSON.stringify({ eye3d: false }))`, then reload.
