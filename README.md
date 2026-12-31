<div align="center">

<img src="frontend/icon.svg" width="96" alt="Iris logo">

# Iris

### Your music. Your voice. Your language.

Say "Iris, play Believer" or "Iris, gaana roko", and your browser does the rest.

**[▶ Live demo](https://iris-voice-4oww.onrender.com)**

<sub>Anyone can open the page, but only the owner and up to five people added in the Spotify Dashboard can sign in and play music. That is Spotify's limit. Everyone else can watch the ad below or <a href="#set-it-up">set up their own Iris</a>.</sub>

**[What it does](#what-iris-does)** · **[Set it up](#set-it-up)** · **[Make it speak your language](#make-iris-speak-your-language)** · **[How it works](#how-it-works)** · **[Limits](#honest-limits)**

![Iris playing Kesariya: a large eye in the colours of the album cover, with the song name beside it](docs/images/iris-playing.jpg)

</div>

<!-- To get a player here instead: edit this file on github.com and drag the .mp4 onto the empty line below this one. GitHub only plays videos added that way. -->

<div align="center">

[![The Iris ad: an eye opens at the sound of its name, then changes colour with every song](docs/images/iris-ad.webp)](docs/video/iris-ad.mp4?raw=true)

**[⬇ Get the full ad with sound](docs/video/iris-ad.mp4?raw=true)** (56 seconds, 10 MB)

<sub>Iris's real interface, played from a script. The songs, artists and covers are made up, and the voices are computer-generated.</sub>

</div>

## What is Iris?

Iris is a voice assistant for music that runs in your browser. It listens for its name, works out what you want, finds the song on Spotify and plays it. There is no smart speaker to buy: any computer with a microphone and speakers will do.

It started with one annoyance. Voice assistants tend to expect one language, spoken one way. Many people don't talk like that. In India, a normal request sounds like *"Bhai, Kesariya chala do"*, half Hindi and half English. Iris was built for that mix, and it is open source so that you can rebuild it for the way **you** talk.

> [!IMPORTANT]
> Iris is a personal learning project. It is not a Spotify product and is not endorsed by Spotify. Spotify's rules restrict voice-controlled apps, so please read [Spotify's rules](#spotifys-rules) before you use or share it.

## What Iris does

| You want to | Say something like |
|---|---|
| Play a song | "Iris, play Believer" · "Iris, Kesariya wala gaana bajao" |
| Play an artist, album or playlist | "Iris, play some Coldplay" · "Iris, play my workout playlist" |
| Get music for a moment | "Iris, play upbeat Punjabi songs for the gym" · "Iris, koi romantic gaana chalao" |
| Leave something out | "Iris, kuch romantic chalao but Arijit ke alawa" |
| Control the music | "Iris, pause" · "Iris, agla gaana" · "Iris, volume 40" · "Iris, shuffle on" · "Iris, repeat this song" |
| Queue songs | "Iris, add this to the queue" · "Iris, play Kesariya next" · "Iris, clear the queue" |
| Read along | "Iris, show lyrics" · "Iris, lyrics dikhao" · "Iris, hide lyrics" |
| Refer back to something | "Iris, play more songs by that artist" · "Iris, play that again" |
| Find a song from its words | "Iris, play the song whose chorus says don't stop believin" * |

\* Works best when the words are close to the title. Other lines need the [optional AI step](#optional-settings).

A few things make it nicer to live with:

- **It asks when it isn't sure.** "Play Stronger" could be three songs, so Iris shows them. Say "Iris, option two" or tap one.
- **It turns the music down to hear you**, then brings it back up.
- **It checks that things really happened.** After "pause", Iris looks at the player before it says the music is paused.
- **It has a face.** The 3D eye opens wide to listen, blinks between songs and takes its colours from the album cover.
- **It reads along.** Turn on "Lyrics" and the line being sung opens beside the eye, which follows it. Tap a line to jump there.
- **It stays in sight.** On a computer with Chrome or Edge, a button opens a small player that stays on top of your other windows: a record in its sleeve, a folder with lyrics, or a turntable.

![Iris asking "Which one?" with three songs called Stronger](docs/images/iris-which-one.jpg)

<sub>Both pictures show the real interface running on a test player with stand-in album covers.</sub>

## Set it up

You need:

- **Spotify Premium.** Spotify requires it for playing music in a browser.
- **[Node.js](https://nodejs.org/)** 20 or 22 and newer.
- **Chrome or Edge** on a computer. Chrome 139 or newer is best. Other browsers have little or no speech recognition.
- A microphone.

### 1. Get the code

```bash
git clone https://github.com/snorelax08/Iris-voice.git
cd Iris-voice
npm install
```

### 2. Create your own Spotify app

Everyone who runs Iris uses their own free Spotify developer app.

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create an app.
2. If it asks which APIs you will use, choose **Web API** and **Web Playback SDK**.
3. Add this Redirect URI, exactly as written:

   ```text
   http://127.0.0.1:8888/auth/callback
   ```

4. Keep the page open. You need the **Client ID** and **Client Secret** next.

### 3. Fill in your settings

Copy the example file:

```bash
cp .env.example .env          # macOS, Linux
Copy-Item .env.example .env   # Windows PowerShell
```

Now run this **twice**. Each run prints a different random value:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Open `.env` and fill in four lines:

| Setting | What to put there |
|---|---|
| `SPOTIFY_CLIENT_ID` | From your Spotify app |
| `SPOTIFY_CLIENT_SECRET` | From your Spotify app |
| `SESSION_SECRET` | The first random value. It protects your sign-in cookie. |
| `TOKEN_ENCRYPTION_KEY` | The second random value. It encrypts your Spotify tokens. It must be 64 characters from 0-9 and a-f, or Iris won't start. |

`.env` stays on your computer. Never commit it or share it.

### 4. Start Iris

```bash
npm start
```

1. Open **http://127.0.0.1:8888** (not `localhost`, or Spotify sign-in fails).
2. Choose **Connect Spotify** and sign in.
3. Allow the microphone.
4. Say **"Iris, play Believer"**.

**Two tips.** Press `L` to talk without saying "Iris". If Iris struggles to hear you over music, open the **?** menu and download on-device speech recognition under "Hearing you over music".

<details>
<summary><b>Something isn't working?</b></summary>

| What you see | What to do |
|---|---|
| `INVALID_CLIENT` or a redirect error | The Redirect URI in the Spotify Dashboard and in `.env` must match exactly. |
| `TOKEN_ENCRYPTION_KEY must be exactly 64 hexadecimal characters` | Generate a value with the command in step 3. |
| "Connect Spotify" shows again after a restart | Normal on your own computer: sign-ins are kept in memory. |
| Iris doesn't react to your voice | Check the browser's microphone permission, then open **?** and choose **Show Debug Info** to see what it heard. |
| "This Spotify account isn't on the guest list yet" | In the Spotify Dashboard, open your app, then User Management, and add the friend's name and the exact email of their Spotify account. Up to five people besides you. |

</details>

## Make Iris speak your language

Iris knows English and Hinglish (Hindi written in Latin letters) today. You can teach it Spanish, Tamil, Swahili, or the way your family talks.

### First, what "teaching" means here

**Iris has no AI model of its own, so there is nothing to train in the machine-learning sense.** It has two parts, and you adapt each one differently:

| Part | What it is today | How you adapt it |
|---|---|---|
| **Ears:** sound to text | Your browser's speech recognition, made by Google in Chrome | Choose your language and accent, then test with recordings of your voice |
| **Understanding:** text to action | Readable rules and word lists in this repository | Add your own words and example sentences |

This has an upside. You don't need thousands of recordings or a graphics card, and you can see exactly why Iris understood something. Adding a phrase takes minutes.

The examples below use Spanish. These exact changes were tried on a copy of Iris: the commands were understood and all existing tests still passed. That checked the *understanding* part only, not Spanish speech or playback.

### Step 1. Choose your language and accent

In `frontend/index.html`, add this line above the first `<script>`:

```html
<script>window.AKON_SPEECH_LANG = 'es-ES';</script>
```

Use the code for your region, such as `es-MX`, `en-GB` or `en-NG`. The right region is the easiest win for an accent. What is available depends on your browser.

Then set `secondEar: false` in `frontend/flags.js`. It controls an extra Hindi listener that helps with Hindi song names.

### Step 2. Add your words

Everything Iris understands is in `shared/intent.js`:

| To teach | Edit | Example |
|---|---|---|
| Pause, next, and so on | `PAUSE`, `NEXT`, `PREVIOUS`, `RESUME` | Add `pausa` or `siguiente` |
| "Play ..." | `PLAY_PREFIX`, or `PLAY_SUFFIX` if your verb comes last | Add `pon` |
| Moods, genres, activities | `LEXICON` | Add `romantica` to `romantic` |
| Your words for "music" or "song" | `MARKERS` | Add `musica` |
| Different spellings of one word | `SPELLING` | `gane` means `gaane` |

Write words in lower case without accents. Iris removes accents before it compares.

With those words added:

```text
"Pausa"                 → pause
"Siguiente canción"     → next song
"Pon Despacito"         → play "despacito"
"Pon música romántica"  → play romantic music
```

For better picks by mood, add artists you love to `backend/music/discovery-seeds.json`. It takes one line per artist:

```json
["Shakira", "spanish english pop party happy upbeat 2000s"]
```

### Step 3. Build your own dataset

`evaluation/iris_queries.csv` holds 222 example requests, each with the answer Iris should give. Add rows for how people around you really ask for music: slang, short forms, mixed languages. Then see how well Iris does:

```bash
npm run eval              # the score, by language and type of request
npm run eval -- --check   # did anything that used to work break?
```

Mark some of your rows `test` in the `eval_split` column and don't tune your rules to them. They show how Iris does with sentences it hasn't seen. The columns are explained in [evaluation/README.md](evaluation/README.md).

### Step 4. Test it with real voices

Written examples can't tell you how Iris copes with an accent, a child or a noisy kitchen. Recordings can. This opens a page that shows lines to read out and saves each one:

```bash
node evaluation/wake/run.js ../my-voice record
```

Change the `LINES` in `evaluation/wake/record.html` to phrases in your language first. Then open http://127.0.0.1:8899/record.html, record, and play the clips back through Iris's real listening code:

```bash
node evaluation/wake/run.js ../my-voice "lang=es-ES&ear=0&music=none"
```

You get a score for how often Iris woke up, how often it got the command right and how often it woke by mistake. Change something, run it again and compare. On macOS or Linux, add the path to Chrome at the end of that second command.

Recordings are personal data. Ask before you record someone, and keep the files out of git. That is why the folder above sits outside the project.

### If your language doesn't use Latin letters

This takes some programming. The rules keep Latin letters and Devanagari and drop everything else, so Tamil, Arabic or Korean text arrives empty. Iris needs a small converter to Latin letters. `frontend/hindi.js` does this for Hindi in 69 lines and is a good model to copy.

### If you want to train a real model

You can. Replace the browser's speech recognition in `frontend/voice.js` with a model you trained on your own recordings, and leave the rest as it is. This isn't built, but the parts are separate enough to allow it. Use speech you have permission to use, and never Spotify's music or data: its rules forbid training on them.

**Made Iris work in your language?** Please [open a pull request](#contributing). Word lists and example sentences are the most useful contribution there is.

## Where this could go

These are ideas, not features:

- **Languages that big assistants skip.** A community could add its own language with a word list and a few hundred sentences.
- **Hands-free music for more people**, such as someone cooking, or someone who finds a mouse or small buttons difficult.
- **New life for old speakers.** Plug them into any computer that runs Iris.
- **More than Spotify.** The listening and understanding parts don't depend on Spotify. They could control a local music library or another service that allows it.
- **A place to learn.** The code is plain JavaScript, with no framework and no build step.

Next on the list: choosing favourite artists for each mood, a smoother experience overall, and later a phone app.

## How it works

```mermaid
flowchart TD
    A["🎙️ You speak"] --> B["Hears 'Iris'"]
    B --> C["Speech to text<br/>(browser)"]
    C --> D["Works out what<br/>you mean (rules)"]
    D -->|a control| G["Spotify player"]
    D -->|music| E["Searches Spotify<br/>and scores results"]
    D -->|unclear| H["Asks you"]
    E -->|confident| G
    E -->|not sure| H
    H --> D
    G --> I["Checks it<br/>really happened"]
```

Iris doesn't just play the first search result. It compares title, artist and even the *sound* of the words, so "Kesaria" still finds "Kesariya".

### Understanding is not the same as playing

A correct reading of a sentence is only half the job, so the two are measured separately.

**Understanding**, measured with `npm run eval`. This is text only, with no microphone and no Spotify:

| Example requests | Exact meaning right |
|---|---|
| Held-out sentences, mostly not used for tuning | **58 of 67 (87%)** |
| All sentences, including those the rules were written for | 211 of 222 (95%) |

The first number is the fairer one. One of its 58 was a sentence Iris was deliberately improved for.

**Really playing it**, tried by hand with a real voice and a real Premium account:

| What | State |
|---|---|
| Songs, artists, albums, playlists, "that again" | Checked |
| Pause, next, volume, shuffle, repeat | Checked |
| Queueing songs, and the "Up next" list | Not checked yet |
| Live lyrics | Not checked yet |
| The mini player, and the player on phones | Not checked yet |
| Follow-up questions | Checked |
| Waking up and taking commands over music | Checked with one person's voice, in one room |
| Mood, genre and activity requests | Partly checked |
| Finding a song from its words | Partly checked |

Iris has been tuned to one voice so far. Yours may do better or worse, which is what Step 4 above is for. The full list of checks is in [docs/MANUAL_CHECKS.md](docs/MANUAL_CHECKS.md).

### Built with

Plain JavaScript, HTML and CSS · Node.js and Express · the browser's Web Speech API · Spotify Web API and Web Playback SDK · WebGL2 for the eye · [LRCLIB](https://lrclib.net/) for lyrics · Gemini or Anthropic (optional) · PostHog for usage statistics (optional)

<details>
<summary><b>Find your way around the code</b></summary>

| Where | What it does |
|---|---|
| `shared/intent.js` | Turns a sentence into a request. Start here. |
| `frontend/voice.js` | The microphone, the wake word and speech recognition |
| `frontend/voicelevel.js`, `duck.js` | Notice a voice and turn the music down |
| `frontend/hindi.js` | Hindi script to Latin letters |
| `frontend/context.js` | "That artist", "option two" and answers to questions |
| `frontend/app.js` | Connects voice, requests and playback |
| `frontend/spotify.js`, `verify.js` | The Spotify player, and checking that it obeyed |
| `frontend/queue.js` | The songs waiting their turn |
| `frontend/lyrics.js` | The live lyrics |
| `frontend/eye.js`, `palette.js`, `stage.js`, `iris.js` | The eye, the colours and the page |
| `frontend/share.js` | The picture for stories and posts |
| `frontend/widget.js` | The mini player that stays on top, and the full-screen player on phones |
| `frontend/flags.js` | Switches for turning features on and off |
| `backend/auth.js` | Spotify sign-in |
| `backend/music/` | Song search, scoring, playlists, moods and lyrics |
| `evaluation/` | Example requests and voice tests |
| `test/` | Automated tests |

</details>

## Honest limits

- Iris needs Spotify Premium and plays only in its own browser tab. It doesn't control your phone or other speakers.
- Chrome or Edge on a computer works best. On an iPhone it works, but iOS can stop passing sound to web pages for a minute at a time, and only the side buttons change the volume.
- The tab must stay open. While it is hidden behind another tab, Iris doesn't turn the music down to hear you.
- Two requests in one sentence ("skip this and keep the playlist going") often fail.
- Mood requests start from playlists and a hand-made artist list, because Spotify closed its recommendation tools to apps like this one.
- Iris answers on screen. It doesn't speak, and its screens are in English only.

### Spotify's rules

Checked in December 2026, against the policy that takes effect on 7 January 2027. Please read the current versions yourself.

- The [Spotify Developer Policy](https://developer.spotify.com/policy) (section III.3) **does not allow apps that let people control Spotify with their voice**, or that act as assistants. There is no stated exception for personal projects. Iris is shared as code to learn from, not as a service. If you connect it to Spotify, that is your decision and your developer account. Don't offer it to the public without Spotify's permission.
- Section III.5 **does not allow combining Spotify's music with content from another service, and names song lyrics as an example**. The live lyrics do that. `IRIS_LIVE_LYRICS=off` turns them off.
- A new Spotify app is for [its owner and up to five people the owner adds](https://developer.spotify.com/documentation/web-api/concepts/access-tiers). The owner needs Premium.
- Apps that stream Spotify's music can't be sold or carry advertising.
- Spotify's music and data must not be used to train AI models.

### Your privacy

- **Your voice:** Chrome's normal speech recognition sends sound to Google. The on-device download keeps the main recognition on your computer, but the extra Hindi listener still works online unless you set `secondEar: false`.
- **Your Spotify sign-in:** tokens are encrypted and stay on the server you run.
- **Lyrics:** for requests by lyrics, song titles and artists are looked up on LRCLIB. With live lyrics on, that happens for each song you play. Iris's server asks, so LRCLIB doesn't see who you are.
- **Usage statistics:** Iris sends events such as "song played" or "command failed" to PostHog, without what you said or which song it was. Each person gets a code made from their Spotify account, so their use can be told apart; no name, email or Spotify id is sent. They are off unless you set `POSTHOG_KEY` in `.env` to your own PostHog project key. If you run Iris for friends, their events go to your project, so tell them.

## Optional settings

Add these to `.env` if you want them.

| Setting | What it does |
|---|---|
| `IRIS_LLM_PROVIDER=gemini` and `GEMINI_API_KEY=...` | Lets Gemini suggest songs when you remember a line that isn't in the title. Each suggestion is still checked against real lyrics. Off by default. Only the words of your request are sent, and on the free tier Google may use them to improve its products. |
| `IRIS_LLM_PROVIDER=anthropic` and `ANTHROPIC_API_KEY=...` | The same with Anthropic. |
| `IRIS_LLM_DAILY_MAX=200` | The most AI requests per day |
| `IRIS_LYRICS=off` | Turns off the lyrics check |
| `IRIS_LIVE_LYRICS=off` | Takes the live lyrics away for everyone (see [Spotify's rules](#spotifys-rules)) |
| `POSTHOG_KEY=...` | Sends usage statistics to your own PostHog project (US cloud). Empty by default. |

<details>
<summary><b>More AI and search settings</b></summary>

| Setting | Default | What it does |
|---|---|---|
| `IRIS_LLM_MODEL` | `gemini-3.5-flash-lite` for Gemini | Which model to use |
| `IRIS_LLM_FALLBACK_MODEL` | none | A second model for when the first is busy |
| `IRIS_LLM_FOR` | `lyrics` | `all` also uses it for commands Iris missed. In testing that once turned a real song into a command. |
| `IRIS_LLM_TIMEOUT_MS` | `2500` | How long to wait for a command |
| `IRIS_LLM_LYRIC_TIMEOUT_MS` | `9000` | How long to wait for a lyric search |
| `IRIS_LYRICS_TIMEOUT_MS` | `3500` | How long to wait for LRCLIB |
| `AKON_SEARCH_LIMIT` | `10` | Spotify results per search (10 is the maximum) |

Try the AI step before you rely on it: `npm run eval:llm`.

</details>

<details>
<summary><b>Running Iris on a server</b></summary>

Read [Spotify's rules](#spotifys-rules) first. Iris is one Node.js service that also serves the web page. It has run on Render with the build command `npm install` and the start command `npm start`.

Besides the settings from step 3, it needs:

- `NODE_ENV=production`
- `DATABASE_URL`, a PostgreSQL database that keeps people signed in
- `SPOTIFY_REDIRECT_URI=https://YOUR-ADDRESS/auth/callback`, with the same address added in the Spotify Dashboard
- HTTPS, which the microphone and sign-in both require

Iris has not had an independent security review. Keep it to yourself and people you know.

</details>

## Tests

```bash
npm test        # no Spotify account, keys or internet needed
npm run smoke   # clicks through the page in a real browser (needs Playwright)
npm run eval    # scores understanding on the example requests
```

The tests use stand-ins for Spotify and the microphone. Before you call a change finished, also try it with your own voice, using [docs/MANUAL_CHECKS.md](docs/MANUAL_CHECKS.md).

## Contributing

New languages, dialects, example sentences and bug reports are all welcome.

1. Fork the repository and make a branch from `development`.
2. Make one focused change. For a language, include example rows in `evaluation/iris_queries.csv`.
3. Run `npm test` and `npm run eval -- --check`.
4. Open a pull request into `development`. Say what you tried with a real voice and what you didn't.

Never include keys, `.env` files or recordings of people.

## Licence and thanks

Iris is made by Atharwa Vatsyayan and released under the [MIT License](LICENSE). You can use, change and share the code if you keep the licence notice.

The licence doesn't cover the Spotify name and logo, which belong to Spotify, or the Anek Latin and Anek Devanagari fonts, which have their own [SIL Open Font License](frontend/fonts/OFL.txt). Music, covers and lyrics belong to their owners.

Thanks to [LRCLIB](https://lrclib.net/) for free lyrics, and to [Spotify](https://developer.spotify.com/), [PostHog](https://posthog.com/), [Node.js](https://nodejs.org/) and [Express](https://expressjs.com/).

<div align="center">

**Iris. Your music, in your own words.**

</div>
