# Manual checks — real microphone + real Spotify Premium (v6)

The automated tests use a scripted fake recognizer and a fake Spotify SDK. These ten
checks cover what only a real voice, a real mic and a real Premium account can prove.
Use desktop Chrome, music speakers on, normal room noise. Open the Diagnostics drawer
(sliders icon, top right) and press "Show Debug Info" to watch the log while you test.

| # | Do this | Pass when |
|---|---|---|
| 1 | With nothing playing, say "Iris". Wait 2 seconds, then say "play Believer". | The eye opens wide on "Iris", stays listening through the pause (no "Closing the utterance" line in the log before you speak), then Believer plays. |
| 2 | Say "Iris iris". | Listening opens and **no song plays**; the log shows `listening for a command`, not a search for "iris". Then say "play Iris" — The Goo Goo Dolls' Iris plays. |
| 3 | While music plays at a normal level, say "Iris, pause". | The music dips to about a quarter as soon as you say "Iris", then playback pauses; the log shows "Lowered music" then "Restored music". Say "Iris, resume". |
| 4 | Say "Iris, next", then "Iris, volume up". | The track skips; the volume goes up from the level you had before the dip (not from 25%). |
| 5 | Press "Start listening" (or tap the eye, or press L). Say "play Kesariya" with no wake word. | It plays. The button is filled in and says "Listening… (tap to cancel)" when you hover; tapping again cancels. |
| 6 | Press "Mute microphone", say "Iris, pause", then press "Turn on microphone" and say it again. | Nothing happens while muted (pill "Muted"); after unmuting the pause works. |
| 7 | Hide the tab (switch tabs) for a full minute while music plays, come back, say "Iris, next". | Music kept playing at full volume while hidden; the command works on return without a reload. |
| 8 | Say "Iris, play Stronger" (an ambiguous title). | "Which one?" appears with all three options if Iris asks, or a "Not it?" line with the runners-up if it picked one. Tapping one plays that song; saying "Iris, option two" does the same. |
| 9 | Click the full-screen icon. Leave the mouse still for 3 s, then press Esc. | Only the eye and the song name remain, the cursor hides, the screen does not sleep; Esc (or any tap) brings everything back. |
| 10 | Leave the page open for over an hour, then say "Iris, play Believer". | It plays; if the token had expired the log shows "Access token refreshed after 401 — retrying". |

Also worth a glance: unplug or switch the microphone while idle. The pill should show
"No mic" and then "Ready" again within ~30 s of plugging it back in, without a reload.
Deny the microphone in the address bar: the pill shows "Blocked" with Retry, and nothing
retries in a loop.

## AI integration, Phases 1–2 (real mic + real Spotify Premium)

Sign out and back in once first: Phase 2 adds the `playlist-read-private` scope, which takes effect at the next sign-in. No Spotify Dashboard change is needed.

**Step 1: lookup check (no playback).** With Iris open and signed in, paste `docs/local-checks/collection-check.js` into the DevTools console. Every row should read PASS. Rows marked CHECK have no fixed answer: confirm the name looks right.

**Step 2: say these.** Keep the debug log open. The "Pass when" column describes what you should hear and see.

| # | Say | Pass when |
|---|---|---|
| 1 | "Iris, agla gaana chalao" | The track skips. The log shows `NEXT_TRACK`, not a search for "agla gaana". |
| 2 | "Iris, pause kar zara", then "Iris, music phir se chalu karo" | It pauses, then resumes. |
| 3 | "Iris, awaaz thodi tez karo", then "Iris, bhai volume zara kam kar" | The volume goes up, then down. |
| 4 | "Iris, play some Coldplay" | Coldplay songs play, with the artist as the context ("Playing Coldplay"). |
| 5 | "Iris, mujhe After Hours album sunna hai" | The After Hours album plays from its first track. |
| 6 | "Iris, play my *(one of your playlist names)* playlist" | Your own playlist plays. |
| 7 | "Iris, play Believer", then "Iris, ye gaana dobara chalao" | Believer jumps back to 0:00. |
| 8 | "Iris, play that again" | The current song starts again from the top. No search appears in the log. |
| 9 | "Iris, play a song from this album" | The current track's album plays. |
| 10 | "Iris, uska naya gaana chalao" | The current artist plays as the context. |
| 11 | "Iris, woh movie wala gaana chalao" | Iris asks "Which song do you mean?" and nothing plays. |
| 12 | "Iris, play more songs like this" | A queue of similar songs plays (Phase 5, see below). |
| 13 | "Iris, play Stronger", then "Iris, nahi doosra nahi, teesra wala" | Option three plays. |
| 14 | Music at 70% on speakers: listen for two minutes without speaking, then talk to someone without saying "Iris" | The music does not dip by itself; it dips at most three times for the talking |
| 14 | "Iris, shuffle on karo" | Shuffle turns on (Phase 3, see below). The log shows `SHUFFLE_ON`, not a song search. |

## AI integration, Phase 3: verified playback (real Spotify Premium)

Every control now reads the Iris player's own state afterwards. The debug log says `Verified: <action>` when Spotify's state matches, or `Unverified: <action>` and Iris says "the player doesn't show it" when it doesn't. Pass = the action happens AND the log says `Verified`. Open the Spotify app on your phone as a second view to confirm shuffle and repeat.

| # | Say (while a song plays) | Pass when |
|---|---|---|
| 1 | "Iris, play Believer" | Believer plays; log `Verified: playing spotify:track:…`. |
| 2 | "Iris, pause" / "Iris, resume" | Pauses, resumes; `Verified: pause`, `Verified: resume`. |
| 3 | "Iris, next" / "Iris, previous" | Skips once (never twice), goes back; `Verified: next`, `Verified: previous`. |
| 4 | "Iris, volume 40", "Iris, volume up", "Iris, mute", "Iris, unmute" | Each level changes; `Verified: volume` each time. |
| 5 | "Iris, restart" | Back to 0:00; `Verified: restart`. |
| 6 | "Iris, shuffle on karo", then "Iris, stop shuffling" | Shuffle on, then off (phone app agrees); `Verified: shuffle` twice. |
| 7 | "Iris, repeat this song", "Iris, repeat this playlist", "Iris, repeat off" | Repeat one, repeat all, off; `Verified: repeat` three times. |
| 8 | "Iris, play some Coldplay" | Coldplay plays; `Verified: playing spotify:artist:…`. |
| 9 | "Iris, pause" with nothing loaded (fresh page, no song yet) | Iris says the player doesn't show it, instead of pretending. |

## AI integration, Phase 4: context and clarifying questions (real mic + Premium)

| # | Say | Pass when |
|---|---|---|
| 1 | "Iris, play that song by Arijit", then "Iris, Kesariya" | Iris asks "Which Arijit song do you mean?", then Kesariya by Arijit plays. The log shows `Answer to the last question (song): "kesariya arijit"`. |
| 2 | "Iris, play that Arijit song from Aashiqui 2", then "Iris, Tum Hi Ho" | Asks "Which Arijit song from Aashiqui 2?", then Tum Hi Ho plays. |
| 3 | "Iris, play Believer", then "Iris, now play more songs by that artist" | Imagine Dragons plays as the artist context. |
| 4 | "Iris, wahi artist ka ek aur gaana laga do" (while a song plays) | The current artist plays. |
| 5 | Refresh the page, then "Iris, more songs by that artist", then "Iris, Lucky Ali" | Asks "Which artist do you mean?", then Lucky Ali plays. |
| 6 | "Iris, play Stronger" (options show), then "Iris, jo abhi suggest kiya tha, uska second version play karo" | Option two plays. Without "second", Iris asks which option. |
| 7 | "Iris, play sad happy songs" | Iris asks "Do you want it sad or happy?" and nothing plays. |
| 8 | "Iris, play that song by Arijit", then "Iris, pause" | The music pauses; the answer rule never swallows a command. |
| 9 | "Iris, play Kesariya", then "Iris, play Believer", then "Iris, previous song" | Kesariya plays again; the log shows `Back to the song before the last play`. Repeat with the dock's previous button. |

## AI integration, Phase 5: discovery (real mic + Premium, rated by you)

Discovery has no single right answer, so this is a rating, not pass/fail. For each request, listen to the first 5 songs (say "next" to skip through) and score 1–5 on each of:
- **Fits:** does it match what you asked for?
- **Language:** is it in the language you asked for (or implied)?
- **Respected:** were the "not X" / "X ke alawa" parts kept out?

The debug log shows `Discover "<label>" -> play, N songs (playlists: …; seeds: …)` so you can see where the songs came from. Target: an average of 4/5 or better.

| # | Say | Fits | Language | Respected |
|---|---|---|---|---|
| 1 | "Iris, play upbeat Punjabi songs for the gym" | | | n/a |
| 2 | "Iris, koi romantic Hindi song chalao" | | | n/a |
| 3 | "Iris, I'm feeling low. Play something romantic but not too sad" | | | |
| 4 | "Iris, play something energetic, preferably Hindi, but not the usual Bollywood songs" | | | |
| 5 | "Iris, kuch romantic chalao but Arijit ke alawa" | | | |
| 6 | "Iris, play some lo-fi music for study" | | n/a | n/a |
| 7 | "Iris, play 90s Bollywood romantic songs" | | | n/a |
| 8 | "Iris, play something like The Weeknd" | | | n/a |
| 9 | While a song plays: "Iris, play more songs like this" | | | n/a |
| 10 | After #1: "Iris, same vibe, but choose a different singer" | | | |
| 11 | "Iris, shaam ke liye relaxing ghazals chalao" | | | n/a |
| 12 | "Iris, play sad happy songs" | Iris should ask "sad or happy?" and play nothing | | |

## AI integration, Phase 6: lyrics (real mic + Premium)

How it works now: the remembered words are pulled out of the sentence, the normal song search runs on them, and each of its top picks is checked against that song's real lyrics on LRCLIB (free, no key). The top 6 results are checked. A song plays only if it is the one song whose lyrics contain the words. If its covers have the words too, Iris asks which one. A song LRCLIB has no lyrics for is offered as an option, never played. The debug log shows `Lyrics "<words>" -> <song>: has the words | not in lyrics | no lyrics`.

Limit, on purpose: Iris can only find songs whose **title** is close to the line. A line that isn't in the title ("is this the real life" for Bohemian Rhapsody) needs a source that knows lyrics, which is the LLM step next. Those rows should say "I couldn't find a song with those words", never play something wrong.

| # | Say | Expected |
|---|---|---|
| 1 | "Iris, find the song that goes something like tum hi ho, I think it's from Aashiqui 2" | Tum Hi Ho, Arijit Singh |
| 2 | "Iris, woh gaana jisme channa mereya mereya aata hai" | Channa Mereya |
| 3 | "Iris, kaunsa gaana hai jisme tera hone laga hoon aata hai" | Tera Hone Laga Hoon |
| 4 | "Iris, play the song whose chorus says don't stop believin" | Don't Stop Believin', Journey |
| 5 | "Iris, that old song with stand by me, play it" | Stand by Me, Ben E. King |
| 6 | "Iris, play the song with the line we found love in a hopeless place" | We Found Love, Rihanna |
| 7 | "Iris, find the song that says I came in like a wrecking ball" | Wrecking Ball, Miley Cyrus |
| 8 | "Iris, play the song that goes hello darkness my old friend" | Not Adele's "Hello". Without the LLM, "couldn't find" or a cover is possible |
| 9 | "Iris, which song has the line is this the real life" | Nothing wrong plays. Without the LLM, "couldn't find" is fine |

## LLM step: bake-off (your machine, your Gemini key)

1. In `.env`: `IRIS_LLM_PROVIDER=gemini` and `GEMINI_API_KEY=...` (free key from Google AI Studio). Don't paste the key anywhere else.
2. `npm run eval:llm` (about 7 minutes: it waits 4.5 s between calls to stay inside the free tier). Optional: `npm run eval:llm -- --model gemini-3.1-flash-lite` to compare. If Google keeps saying "high demand", the script waits and retries; calls that still fail are shown as SKIP and left out of the numbers. If the summary warns that over 10% failed, run it again later, or add `-- --fallback gemini-3.1-flash-lite`.
3. Paste the "Summary" block back. It has no key or account data.

Pass to switch it on: "real songs turned into commands" is 0, lyric top 3 >= 80%, and the speed is acceptable for a voice command. Control commands the rules already understand never reach the LLM.

Then a spoken check with the server restarted (below).

Bake-off result 2026-12-21 (gemini-3.5-flash-lite): lyrics 16/17 right first guess; commands fixed 4/9 but turned 1 real song into a command, median 5 s. Decision: **lyric lines only** (`IRIS_LLM_FOR=lyrics`, the default). Expect a few seconds' wait on lyric requests.

| # | Say | Expected |
|---|---|---|
| 1 | "Iris, which song has the line is this the real life" | Bohemian Rhapsody, with `has the words` in the Lyrics line |
| 2 | "Iris, play the song that goes hello darkness my old friend" | The Sound of Silence (or a question), never Adele's Hello |
| 3 | "Iris, find the song that says I came in like a wrecking ball" | Wrecking Ball, Miley Cyrus |
| 4 | "Iris, woh gaana jisme channa mereya mereya aata hai" | Channa Mereya |
| 5 | "Iris, play Kesariya" | Plays as before, no wait |
| 6 | "Iris, woh konsa gaana tha tum paas aaye" | Kuch Kuch Hota Hai, played or offered as an option |
| 7 | "Iris, skip this one and keep the playlist going" | Same as before this step (LLM not asked for commands) |

## Small bug pass (2026-12-22, real mic + Premium)

Restart the server and reload the page first.

| # | Do | Expected |
|---|---|---|
| 1 | "Iris, play Kesariya song" | Kesariya plays, not an artist |
| 2 | "Iris, play Arijit Singh song" | Arijit Singh plays |
| 3 | "Iris, play Rap God" / "Iris, play Party in the USA" | That song |
| 4 | "Iris, volume up by 20" / "Iris, volume fifty" | +20 / 50% |
| 5 | Play a song, play another, then next, previous, previous | Ends on the first song |
| 6 | Reload, then "Iris, option two" | Says there is nothing to pick from |
| 7 | Restart the server with the page open, then "Iris, play Believer" | Says you're signed out; reload shows Connect Spotify |

## Wide awake (new design, 2026-12-22)

Needs a real Spotify Premium account, a microphone and a computer with a graphics card. Not run yet.

| # | Do this | Expect |
|---|---|---|
| 1 | Open the page signed in, wait | A 3D eye, moving smoothly, following the pointer. "Say “Iris”" beside it |
| 2 | "Iris, play Believer" | Eye opens wide, your words appear big, then a blink, the page takes the cover's colours, "Believer" is big |
| 3 | Play a song with a very long name | The whole name fits beside the eye |
| 4 | Next, previous (buttons and voice) | A blink per song; skipping quickly ends on the song that is playing |
| 5 | Drag the progress bar and let go | The song continues from there |
| 6 | Shuffle button, then "Iris, shuffle off" | The dot appears, then goes away |
| 7 | "Iris, play Stronger" | "Which one?" with options; voice "option two" and tapping both work |
| 8 | Microphone button | The eye shuts; pressing again opens it |
| 9 | Full-screen button, wait 3 s, then tap | Eye fills the screen with the song name, cursor hides, tap leaves |
| 10 | Iris menu (top right), Log out of Spotify | Music stops, "Connect Spotify" shows; signing in again works |
| 11 | The same on a phone | Eye on top, words and controls below, nothing cut off |
| 12 | Leave it playing for 10 minutes, then say "Iris, pause" | Music never stutters, the fan stays reasonable, and Iris still hears you |
| 13 | Music at 70% on speakers, say "Iris, pause" five times, playing again in between | Iris hears at least four. Debug info says "Microphone: echo cancelling on" and few "Recognizer stalled" lines |
| 14 | "Iris, gaana roko", "Iris, gaana chalu karo", "Iris, gaana roko", "Iris, gaana wapas chalu karo" | Pauses, continues the same song, pauses, continues; no song search |

## Wake word (2026-12-23)

Needs Chrome 139+, a microphone, speakers and Spotify Premium. Not run yet.

| # | Do this | Expect |
|---|---|---|
| 1 | Open the ? drawer, "Hearing you over music", Download | "Done." Debug info says "Speech recognition: on this device" |
| 2 | Reload | The same line appears by itself, the Download button is gone |
| 3 | Music at 70% on speakers, "Iris, pause" five times, playing again in between | Pauses at least four times |
| 4 | The same with "Iris, next", "Iris, volume up", "Iris, play Believer" | At least four of five right |
| 5 | "Iris, play Kesariya", "Iris, gaana roko", "Iris, play Tum Hi Ho" | The right song or a pause. Debug info may say "Online recognition heard ..." |
| 6 | Talk normally for five minutes with music on, say "Irish" once | Iris runs no command |

## Several people (2026-12-24)

Needs a second Spotify Premium account and a second device. Not run yet.

| # | Do this | Expect |
|---|---|---|
| 1 | A friend who is not under User Management signs in | "This Spotify account isn't on the guest list yet" |
| 2 | Add them in the Spotify Dashboard, they sign in again | Iris opens and plays on their device |
| 3 | You and the friend play different songs at the same time | Each device plays its own song; "next" and "pause" change only one's own |
| 4 | Both say "Iris, play my <name> playlist" | Each gets their own playlist |
| 5 | The friend logs out | Your music goes on |
| 6 | Both keep Iris open for more than an hour, then ask for a song | Both still work without signing in again |
| 7 | On one computer: log out, Connect Spotify | Spotify shows the account and offers to use another one |
| 8 | Look at Persons in PostHog | One entry per person, with a code instead of a name |

## iPhone (2026-12-24)

Needs an iPhone and Spotify Premium. Close Iris on every other device first: each open Iris hears you and plays. Not run yet.

| # | Do this | Expect |
|---|---|---|
| 1 | Look at the top bar and the player row | "Ready" under "Iris", nothing touches, the whole Spotify logo shows |
| 2 | "Iris, play Mr. Rager", five times | The Kid Cudi song each time, also when Debug info shows "mr raju" |
| 3 | Leave it quiet for two minutes, then "Iris, next" | It skips; no "Recognizer stalled" lines in Debug info |
| 4 | Ten commands in a row over music, without touching the phone | Note how many work. This is the number the fix is about |
| 5 | Open another app for 20 s, come back, "Iris, pause" | It pauses, without pressing Retry |
| 6 | "Iris, volume 40" | "Only the side buttons can change the volume on this device." |
| 7 | Play a song, "Iris, pause", lock the phone for 10 minutes, unlock, "Iris, play Mr. Rager" | It plays, perhaps after one tap. Debug info shows "making a new one" with the old device id, then "ready" with another id, and no "Device not found" after that. Repeat with "Iris, resume" |

## Share (2026-12-24)

Needs a phone with Instagram and WhatsApp, on the hosted Iris (sharing needs https). Not run yet.

| # | Do this | Expect |
|---|---|---|
| 1 | Play a song, tap the small iris at the top right | The menu opens; tapping elsewhere closes it |
| 2 | Share this screen | A picture with this song's eye, colours, name, cover and Spotify's logo |
| 3 | Share picture, Instagram, Story | The picture fills the screen; no words are under Instagram's buttons |
| 4 | Share picture, WhatsApp, My status | The same |
| 5 | Post, Share picture, Instagram, Post | The whole 4:5 picture |
| 6 | iPhone: Share picture, Save Image | It is in Photos |
| 7 | Copy song link, then a Link sticker in the story | The sticker opens the song on Spotify |
| 8 | Close it and say "Iris, next" | Iris still hears you and the eye is there |
| 9 | Looks "Player" and "Screen", Story | The same time, buttons and colours as on the Iris screen; the sender's name and the reply bar cover none of it |
| 10 | Look "Eye", Copy song name, Share picture, Instagram Story, music sticker, paste | The song is found, and its sticker fits under the eye |

## Your own playlists (2026-12-27)

| # | Do this | Pass when |
|---|---|---|
| 1 | Say "Iris, play my decd playlist", three times. | Your playlist plays each time. The log shows `"intent":"PLAY_PLAYLIST"` and `Collection (playlist) -> play`. |
| 2 | Say "Iris, play my ... playlist" with another of your playlists. | That one plays. |
| 3 | Say "Iris, play Decade". | A song plays, not your playlist. |

## Queue (2026-12-27)

Needs Spotify Premium. Play a song first, with more songs after it (an album or a playlist).

| # | Do this | Pass when |
|---|---|---|
| 1 | Say "Iris, add Believer to the queue". | The music goes on, and Iris says "Added Believer to the queue." |
| 2 | Say "Iris, play Kesariya next", then open "Up next". | Kesariya is first, Believer second, and the rest of the album under "After that". |
| 3 | Say "Iris, next", twice. | Kesariya plays, then Believer, then the album goes on. |
| 4 | Say "Iris, add this to the queue", and remove it with the cross. | It is gone, and it doesn't play. |
| 5 | Queue a song and let the current one end by itself. | The queued song follows. Debug info shows "Queued on Spotify" about 20 seconds before the end. |
| 6 | The same with the tab in the background, or the phone locked. | The queued song follows. |
| 7 | "Iris, Kesariya queue mein daal do", "Iris, iske baad Believer bajao". | Both are in the list. |
| 8 | Say "Iris, queue Phir Le Aya Dil", then "Iris, queue Kabira next". | Both are queued and the music goes on, also when the debug info shows "kyon". |
| 9 | Say "Iris, play Kyun Main Jaagoon". | It plays: a real "Kyun" title is not queued. |
| 9a | Say "Iris, play Kyon Na Hum Tum", then the same without "play". | Both times Iris asks, and the first option is "Kyon" (Barfi!). The music goes on until you pick. |
| 10 | In "Up next", search for a song and tap its plus. Drag songs up and down, on the laptop and on a phone. | The list keeps the new order, and the songs play in it. |
| 11 | Queue three songs, play the first with "next", then play a song that isn't in the queue. | After that song the queue goes on with the second one, not with the song's album. |
| 12 | In "Up next", type a few letters of a song, then of one of your own playlists. | Results come while you type, your playlist first. |
| 13 | Tap the plus of your own playlist, then the play button of a public one. | The first adds its songs to the queue and the music goes on. The second plays. |
| 14 | Play a playlist, open "Up next", and drag two songs in "After that". Say "Iris, next" a few times. | The songs play in your order, each once. |
| 15 | Remove all but one song from "After that", then skip past that one. | The playlist goes on behind the songs that were listed, without repeating them. |
| 16 | Queue three songs, open "Up next", and tap "Clear" beside "Your queue". | The queue is empty, "After that" is still there, and the music goes on. |
| 17 | Queue three songs and say "Iris, clear the queue". Again with "Iris, queue khali karo". | Iris says "Cleared the queue." both times. |
| 18 | Queue two songs, jump to the last 10 seconds of the current one, wait for "Queued on Spotify" in the debug info, and clear the queue. | Iris says that the first song is already lined up. Only that one plays, then the album goes on. |

## Live lyrics (2026-12-28)

| # | Do this | Pass when |
|---|---|---|
| 1 | Play a well-known English song and say "Iris, show lyrics". | The name shows first, then the lyrics. Each line opens as it is sung, not clearly early or late, and the eye follows it. |
| 2 | Tap a line further down. | The song jumps to that line. |
| 3 | Scroll with the wheel or your finger. | The page stays where you put it for about 4 seconds, then returns to the line being sung. |
| 4 | Play a Hindi song, for example Kesariya, then Tum Hi Ho. | Lyrics in Hinglish where they exist, else in Hindi letters. |
| 5 | Say "Iris, pause" while the lyrics are on. | Your words show large, the music pauses, and the lyrics come back. |
| 6 | Say "Iris, next". | The next song shows its name, then its own lyrics or "No lyrics found for this song." |
| 7 | Say "Iris, lyrics band karo", then "Iris, lyrics dikhao". | They go and come back; the song plays on. |
| 8 | The same on a phone, and with the full-screen eye. | Everything fits. The full-screen eye shows the line being sung. |

## Repeat (2026-12-30)

Needs Spotify Premium. Play an album or a playlist first.

| # | Do this | Pass when |
|---|---|---|
| 1 | Tap the repeat button three times, slowly. | It lights up, then shows a "1", then goes out. |
| 2 | With the "1" on, drag the bar near the end and wait. | The same song starts again. |
| 3 | With the "1" on, press next. | The next song plays. The button shows what Spotify made of it (its own apps go to repeat all). |
| 4 | Repeat all, on the last song of a short album; let it end. | The album starts again. |
| 5 | Say "Iris, repeat this song", then "Iris, repeat off". | The button follows both times. |
| 6 | With the "1" on, queue a song and let the current one end. Then turn repeat off and let it end again. | First the same song plays again, then the queued one. |
| 7 | Look at the row of buttons on the phone. | All buttons and the Spotify logo are in one row, easy to tap. |

## Volume max (2026-12-31)

| # | Do this | Pass when |
|---|---|---|
| 1 | With music on at about 50%, say "Iris, volume max", three times (lower it in between). | The volume goes to 100% each time and the song stays. The log shows `"type":"volume_set"`. |
| 2 | Say "Iris, set volume to 40". | The volume goes to 40%. |

## Mini player (2026-12-31)

Chrome or Edge on the laptop, signed in, Spotify Premium.

| # | Do this | Pass when |
|---|---|---|
| 1 | Play a song and click the mini player button in the top bar. | A small window opens with the record. The cover is the label, and it turns. It stays on top of other programs. |
| 2 | Point at the sleeve, then use previous, play and next, and drag the line. | The buttons come, and the music follows each time. |
| 3 | Click the button in the corner twice. | It changes to the folder, then the turntable, and the window takes their shape. |
| 4 | On the turntable, use the switch and the slider. | The switch stops and starts the song, the arm goes aside and comes back, the slider changes the volume. |
| 5 | Say "Iris, show lyrics", then look at the folder with Iris's tab behind another one. | The line being sung shows beside the cover and moves on. |
| 6 | Play a song with a long name and a Hindi one. | The names are cut with dots, not over other parts. |
| 7 | Make the window smaller and larger, and leave it on top for a few songs. | Everything scales, each new song shows, and the laptop stays quick. |
| 8 | Close it with its X, open it again, then close Iris's tab. | The music goes on after the X, the look is remembered, and the small window goes with the tab. |

## Phone player (2026-12-31)

The iPhone, on the live site, signed in. Tested so far only in Chrome at phone sizes with a stand-in Spotify.

| # | Do this | Pass when |
|---|---|---|
| 1 | Play a song and tap its cover. Close it and open it again from the menu. | A dark player fills the screen both times, with the song's cover on the sleeve and on the record. |
| 2 | Tap the record, wait, tap it again. | The music pauses and the record slides in; then it comes out and turns again. |
| 3 | Tap the button at the top right twice, and pause in each look. | The folder does the same. On the turntable the arm moves off the record and back on. |
| 4 | Use previous and next, and drag the line. | The music follows, and the new cover shows. |
| 5 | Say "Iris, play Stronger" with the player open. | The player closes and Iris's question shows. |
| 6 | Turn the phone on its side. | The record is on the left, the words on the right, nothing is cut off. |
| 7 | Leave it open for three songs. | It stays smooth, and the phone doesn't get hot. |
| 8 | Open Iris from the Home Screen tile and play a song. | The player opens with that song. |

## Lock screen (2026-12-31)

An iPhone reaches only the live site, so this waits until the change is there. Whether iOS shows all of it is not known.

| # | Do this | Pass when |
|---|---|---|
| 1 | Play a song in Iris on the iPhone and lock it. | The music goes on. The lock screen shows the song, the artist and the cover. |
| 2 | Press pause, play, next and previous there. | The music follows. Note which buttons are missing. |
| 3 | Unlock and look at Iris. | It shows the same song and state. |
| 4 | On the laptop, use the play and next keys of the keyboard. | The music follows and Iris shows it. |
