# PostWeft

[Türkçe](README.tr.md)

Run a small brand's Instagram, Threads, Facebook Page, YouTube Shorts, TikTok and X with an AI coding agent as your social media assistant:
**Claude Code, OpenAI Codex or Google Antigravity / Gemini CLI**, or switch between them. Free and open source (MIT).

- **[Adaptive Learning](docs/adaptive.md).** Track six checkpoints, test posting times and openings, and review changes with live sources at 48 hours and seven days. Choose manual, guided or autonomous mode.
- **[Scene review](docs/scene-review.md).** Map retention changes to scenes and review titles, related videos and evergreen posts.
- **Video and carousels from HTML.** Vertical 1080x1920 videos and 1080x1350 carousel or image posts from simple
  HTML templates (`starter`, `explainer`, `carousel`). Includes visual storytelling helpers (`/_lib/story.js` for camera
  zooms, hand-drawn SVG sketch markers, CC0 Natural Earth maps and route arcs), built-in license-free music and SFX generators (`stamp`, `telex`, `marker`, `whoosh`, `pop`, `shutter`, `cut`),
  voice-over from ElevenLabs, OpenAI, Gemini, Piper, Ahenk, Edge TTS or a local TTS, and word-by-word captions.
- **[Film studio](skill/postweft/references/promo-film.md).** Launch films that start with [an idea worth telling](skill/postweft/references/directing.md), planned as a storyboard that is checked with a director's questions, drawn frame by frame and lit like a set, with their own score, several openings, a live preview in the
  browser and checks for pace, readable text and sync. When an idea needs them: 500 ready transitions, phones, parcels and letters with real depth, things that
  fall and are heard when they land, Lottie animations, a recorded orchestra and eight [ready looks](docs/looks.jpg) from cut paper to embroidery. It also edits
  [a recording of somebody who speaks](skill/postweft/references/recorded-person.md): by its words, without the "um"s if you like, with captions, better colours
  and a cleaner voice, in their room or cut out into a drawn world. The recording stays on your machine.
- **Posting queue with best times.** Each post is a small JSON file. It goes into the next free slot from your own
  "best times" table and is published on time by cron: Instagram (including Trial Reels), Threads, your Facebook Page and X directly, YouTube Shorts scheduled on
  YouTube, and TikTok as a draft in your TikTok app (TikTok allows direct posting only for audited apps). Pictures carry alt
  text, and posts with an AI voice or photo-like AI pictures get the "AI info" label the platforms ask for.
- **Replies with judgment & keyword DMs.** An AI of your choice (Claude, Codex, Gemini or any command) answers comments on your
  own Instagram, Threads, Facebook Page and YouTube posts and Instagram DMs. Optional keyword rules trigger official Instagram Private Reply DMs
  with per-user cooldowns. Complaints, offers and anything unclear are sent to your phone instead, with a suggested answer that one tap sends (iOS and Android, no public server needed).
- **Statistics & learning loop.** Best posts, results per format, best days and hours, a 72-hour review that compares styles of
  posts (question, how-to, offer ...) and proposes a lesson for your approval only when a style clearly does better or worse, a
  shared memory store, an optional official Business Discovery niche outlier scanner,
  Instagram token permission auditing, and a two-step pre-publish copy verification gate.
- **One guide for every agent.** `AGENTS.md` (Codex, Antigravity, Cursor...), `CLAUDE.md` and `GEMINI.md` all load the
  same workflow: plan, write, render, show you, and publish only after you say yes. A shared `HANDOFF.md` lets you
  switch agents mid-week (for example when one runs out of quota) without losing track.

Social media publishing and account management use the **official** APIs: Instagram Graph API, Threads API, Facebook Pages API, YouTube Data API, TikTok Content Posting API and X API v2. There is no browser automation, no scraping, no
auto-following and no commenting on strangers' posts. Those get accounts banned, and they are spam.

> v0.1.0 is the first early release. The code was extracted from a setup that runs a real brand's accounts daily, then rewritten to be
> brand-neutral. Read what a script does before you put it in cron, and start with the `--dry` modes.

X text posts can include links. Preview the exact caption, scheduled time and estimated publish charge with
`node bin/queue-add.mjs --platform x --caption-file x.txt --dry`. After the user explicitly approves the post and
its API charge, use the previewed time with
`--at` and omit `--dry`. The daily summary shows the post link. If a publish attempt has an uncertain result,
check the X account before trying again. [X setup](skill/postweft/references/setup.md#5-accounts-and-tokens-the-user-does-this-you-guide) ·
[X API pricing](https://docs.x.com/x-api/getting-started/pricing)

## PostWeft Studio

Copy `video/templates/starter` or `video/templates/carousel` to `work/draft`.
Run `node bin/studio.mjs --browser work/draft` and open the private link locally.
Edit text, adjust timing and music, render, then review the final post before
approving it for the queue. For [Codex and other MCP clients](docs/studio.md), `--auto` selects an embedded panel, a local browser or chat images. The live editor also supports phone access over SSH or private HTTPS.
Use [the Node build command](docs/build.md) on Linux, macOS or Windows.

[Paid speech](docs/paid.md) requires a quote and approval before generation.
[Optional Gemini media](docs/media.md) adds images (including transparent cutouts), instrumental music and
video clips with `GEMINI_API_KEY`. Built-in music and stock assets remain available.
[Optional Gemini features](docs/gemini.md) add Gemini 3.8 voice-over and designed voices, brand-aware caption timings,
a second-opinion check before automatic replies, a pre-publish video score, and the Google agent skills
(including `gemini-frontend-design` for Antigravity users).

## Try a narrated video and review it on your phone

After installing Node dependencies, Playwright Chromium and FFmpeg, run `bash video/demo.sh tr` for Turkish or
`bash video/demo.sh en` for English. The first run uses Python 3 and uv or pip to download Piper and its voice.
The command prints the path to a ten-second MP4 with narration, music and timed captions. To try the entire
approval flow in a separate demo queue, run `bash video/demo.sh tr --review PRIVATE_IP`. Replace
`PRIVATE_IP` with the server's address on your phone's LAN or VPN.

For your own content, add `--review NAME` to the usual per-platform `queue-add` commands. Use one name for
all destinations of a single post, then run `node bin/review.mjs NAME PRIVATE_IP`. Open the printed private
link on the phone to play the media, read each caption and time, and approve individual platforms. Anyone with
the link can approve while the process runs. Use local media files. To revise the mix, lower `MUSIC_LEVEL` in the
timeline, run `bash video/build.sh work/my-video --skip-frames` and repeat the staging commands. Refresh the page
to review the new version. Approved media stays in the data directory's `reviews/` folder.

Films from `video/film/` can be shown on the same page with `node bin/review.mjs NAME --film FILE`. While you watch, write a
note; it keeps the second at which you began to write, and **Pin spot** (or Shift+click on the video) records the exact `(x%, y%)`
frame coordinate for the agent. Pass `--transcript words.json` to click words on the page, strike them
out, preview playback skipping cut stretches, and retrieve the saved ranges with `node bin/review.mjs NAME --cuts`. The
assistant has to list and fix what it found itself first, and it answers every note before the next version appears.
What you say about a film as a whole is kept in your own words (`node bin/taste.mjs`) and read before the next idea.

For fast single-pass edits of raw camera recordings (cutting pauses and fillers, picking numbered sentences, 9:16 framing with
optional `--focus auto` face/subject tracking, `--broll clip.mp4@4-8` overlays, `--lut film.cube` color grading, active-word ASS captions, audio cleanup/LUFS and a
before/after report), use `node bin/quick-edit.mjs talk.mp4 --for reels --focus auto --no-pauses --clean -o out.mp4`. Run
`node bin/pick-cover.mjs out.mp4` to automatically pick the sharpest cover frame, `node bin/interview.mjs split|switch` for
two-speaker split-screen or active-speaker camera switching, and `node bin/repurpose.mjs talk.words.json --out-dir pack` to turn
one transcript or article into Threads, Bluesky, X, LinkedIn, carousel slides and YouTube chapters. For long talks or interviews,
`node bin/highlights.mjs talk.mp4 --transcript words.json --count 3 --render` extracts the top hook-strong short clips locally.
When a speaker records multiple takes, `node bin/takes.mjs scan DIR` groups repeated lines across takes so you can pick the best
readings (`plan --picks ...`), render the assembled cut in one pass (`render edl.json -o out.mp4`), or export the timeline to
DaVinci Resolve, Premiere Pro or Final Cut Pro (`export edl.json --format fcpxml|otio`).

Official API publishing also supports **Bluesky** (AT Protocol, text + up to 4 images) and **LinkedIn** (Posts REST API, text + image),
and `node bin/mcp.mjs` exposes PostWeft's queue, quick-edit, multi-take, highlight and NLE export tools over stdio MCP
(works with Antigravity `~/.gemini/config/mcp_config.json`, Claude Code/Desktop, Codex `~/.codex/config.toml`, Cursor and VS Code).

Ask the assistant “What's scheduled for Friday?”, “Move that reel to Saturday at eleven” or “Cancel just X”.
It uses `node bin/queue.mjs list [YYYY-MM-DD]`, `move ID YYYY-MM-DDTHH:MM` and `cancel ID` in the account time zone.
For next week's plan, `node bin/insights.mjs --weekly` compares opening lines within each platform and format.
It shows sample sizes and proposes a test when enough comparable posts exist. The optional weekly notification
is in `examples/crontab.txt`.

## Why this one?

Most social media tools for AI agents publish through their own hosted service, with an account and often a monthly
plan, and they only schedule. PostWeft talks to Instagram, Threads, Facebook, YouTube, TikTok and X directly, runs on your
own machine, and also makes the content (videos and carousels) and answers comments carefully. The catch: you need your
own developer apps and tokens (the agent walks you through it), a public place for Instagram and
Threads media files, and a machine that is always on. TikTok videos arrive as drafts that you post from the app.

## How it fits together

```
you ── talk to ──> Claude Code / Codex / Antigravity (AGENTS.md, CLAUDE.md, GEMINI.md)
                      │ writes captions, edits templates, renders videos, asks before queueing
                      v
video/build.sh ──> work/my-video.mp4 ──> bin/queue-add.mjs ──> ~/.config/postweft/queue/*.json
                                                                     │  cron, every 5 min
                                                                     v
                                                    bin/publish-queue.mjs ──> the platforms' own APIs

cron ──> bin/reply-comments.mjs, bin/reply-dms.mjs ──> AI (claude | codex | gemini | command) ──> reply via API, or ntfy
cron ──> bin/phone-answers.mjs <── one tap on "Send" in the ntfy message <── your phone
cron ──> bin/summary.mjs ──> daily summary to your phone
```

## Requirements

- Linux or macOS with Node.js 20+ and ffmpeg
- At least one AI: [Claude Code](https://claude.com/claude-code), [Codex CLI](https://github.com/openai/codex), or a
  Gemini API key (works well alongside Antigravity, which has no headless mode for cron jobs)
- For Instagram, Threads or a Facebook Page, the corresponding account and a Meta developer app with the permissions in `config/env.example`
- For YouTube, a channel and a Google Cloud project with the YouTube Data API (OAuth client "Desktop app"). For TikTok,
  an app with Login Kit and the Content Posting API. For X, a developer app with OAuth 2.0 and API credits.
- For Instagram or Threads media, a place to host files at a public URL while Meta downloads them: a folder your web server
  publishes, or any bucket you can upload to from the command line (`media` in config)
- Optional: Python 3 + `pip install faster-whisper` for captions with other voice providers. Edge TTS needs no caption setup.
- Optional: [ntfy](https://ntfy.sh) app for phone notifications.

## Setup

```bash
git clone https://github.com/mrtcdmr/postweft.git
cd postweft
npm install
npx playwright install chromium

mkdir -p ~/.config/postweft
cp config/config.example.json ~/.config/postweft/config.json
cp config/slots.example.json  ~/.config/postweft/slots.json
cp config/env.example         ~/.config/postweft/.env && chmod 600 ~/.config/postweft/.env
cp prompts/brand.example.md   ~/.config/postweft/brand.md
```

Existing installations can keep their data in place. PostWeft still accepts `SOCIAL_AUTOPILOT_HOME` and can use an
existing `~/.config/social-autopilot` directory. Use `POSTWEFT_HOME` to select a directory explicitly.

1. **config.json**: time zone, brand language, your Instagram user id, media hosting, ntfy topic, and `ai.provider`
   for the reply bots: `claude` (default), `codex`, `gemini` (needs `GEMINI_API_KEY`) or `command` (any program that
   reads the prompt on stdin and prints the answer, for example a local model).
2. **.env**: your long-lived tokens. Edit the file yourself. Never paste tokens into a chat.
3. **brand.md**: the facts the reply bot may use. Anything missing is sent to you instead of guessed.
4. **slots.json**: when to post. The example times are placeholders. Use your own account insights.
5. **Your agent**: open the repo folder in Claude Code, Codex or Antigravity; it picks up `CLAUDE.md`, `AGENTS.md`
   or `GEMINI.md` by itself. To install the skill globally so any workspace can use it:
   ```bash
   # Claude Code
   mkdir -p ~/.claude/skills && cp -r skill/postweft ~/.claude/skills/
   # Antigravity / Gemini
   mkdir -p ~/.gemini/config/skills && cp -r skill/postweft ~/.gemini/config/skills/
   # Codex / .agents
   mkdir -p ~/.agents/skills && cp -r skill/postweft ~/.agents/skills/
   ```
   Optional Google skills for any of these agents (Gemini API, Omni video, Gemini frontend design): see
   [docs/gemini.md](docs/gemini.md#the-gemini-api-cli-and-agent-skills).
   `node bin/setup-check.mjs` warns if a global skill copy falls behind the repo, and `node bin/setup-check.mjs --online`
   also checks GitHub for new updates. Ask your agent *"update PostWeft"* to pull updates and refresh skill copies.
   Then ask things like *"plan next week"*, *"make a reel about our new blend"*, *"what's scheduled tomorrow?"*.
6. **Cron**: see `examples/crontab.txt`.

Or let your agent do it: after `npm install`, open the folder in your agent and say *"set me up"*. It asks about
your brand, writes the files, and gives you one checklist of all missing keys and settings for your chosen
features. Enter keys directly in `.env`. The agent checks the result with `node bin/setup-check.mjs`.

## Try it without any account

```bash
cp -r video/templates/starter work/demo
bash video/build.sh work/demo          # -> work/demo.mp4 and work/demo.jpg (music only, ~1 minute)
node video/capture.mjs work/demo stills 0.5 4 11   # quick preview frames in work/demo/stills/
```

## Voice-over

Set `voice` in `config.json` once and every video gets a voice-over from its `LINES` texts:

| provider | settings | key in `.env` |
|---|---|---|
| `elevenlabs` | `voiceId` (from your ElevenLabs voice library), `model`, `language`, `speed`, `stability` | `ELEVENLABS_API_KEY` |
| `openai` | `voice` (e.g. `alloy`), `model`, `instructions` (tone, e.g. "warm and upbeat"), `speed` | `OPENAI_API_KEY` |
| `gemini` | `voice` (e.g. `Kore`), `model`, `instructions` | `GEMINI_API_KEY` |
| `piper` | `model`, `speed`, optional `piperBin` for an existing installation | none |
| `ahenk` | Turkish only: `style` (`neutral`, `calm`, `cheerful` ...), `speed`, `seed` | none |
| `edge-tts` | `voice` (e.g. `en-US-AndrewNeural`), `speed` | none |
| `command` | `command`: any local TTS that reads text on stdin and writes `{out}` | none |
| `none` | no generated voice (default) | none |

A single video can use different settings with `export const VOICE = { ... }` in its `timeline.mjs` (another voice,
another speed). Lines are only generated again when their text or the settings change, and recordings you put in
`voice/<i>.wav` yourself are never overwritten. If a line is longer than its slot (`until - at`), the build tells
you so you can shorten the text or raise `speed`. Try it alone first: `node video/voice.mjs work/demo`.

For free offline voice-over with [Piper](https://github.com/OHF-Voice/piper1-gpl), run
`bash video/install-piper.sh` once. It installs Piper and the English example voice under `work/piper/`.
The installer uses Python 3 with `venv` and pip, or `uv` if available. Then set:

```json
{ "voice": { "provider": "piper", "model": "en_US-lessac-medium", "speed": 1.0 } }
```

To install another voice, pass its name to the installer. For an existing installation, set `voice.piperBin` and
the absolute model path in `voice.model`. Keep the model's `.onnx.json` file next to it. Check the chosen
[voice's model card](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md) for its license before publishing.

For a free Turkish voice that speaks on your own computer, run `bash video/install-ahenk.sh` once. It puts
[Ahenk Cep](https://github.com/ozguradmin/ahenk-turkish-tts) under `work/ahenk/` (about 150 MB, no graphics card needed).
It reads prices, dates and percentages the way people say them, and it knows when every word is heard, so the captions
need nothing else.

```json
{ "voice": { "provider": "ahenk", "style": "neutral", "speed": 1.0 } }
```

A brand in two languages can use it for Turkish only: `"voices": { "en": "en-US-AndrewNeural", "tr": { "provider": "ahenk" } }`.
Now and then it swallows a word: listen to every line, and set another `seed` for another take. The voice is a designed
one, not a person, and its license (CC BY 4.0) asks for a credit where you use it. The installer prints the line. The
makers of the model it was built on have not said which recordings they trained it with.

For Edge TTS, install the community CLI with `pipx install edge-tts` and make sure it is on your PATH.
It sends the narration text to Microsoft Edge's online speech service. The build generates word-by-word
captions without an API key or separate caption setup. Use this voice configuration.

```json
{ "voice": { "provider": "edge-tts", "voice": "en-US-AndrewNeural", "speed": 1.0 } }
```

For Turkish, set `voice` to `tr-TR-AhmetNeural`. [Edge TTS documentation](https://github.com/rany2/edge-tts)

**Listen before you choose.** `node video/compare-voices.mjs "Your text" ahenk edge-tts:tr-TR-AhmetNeural "ElevenLabs=work/launch/voice/1.wav"`
makes one short video, `work/voices.mp4`, in which each voice says the same text, equally loud and with its name on the
screen. Free voices are made on the spot, a paid one is added as a recording.

### Multi-language videos (`LANG` + `voice.voices`)

If a brand publishes in more than one language, map language codes once in `config.json`:

```json
{
  "voice": {
    "provider": "edge-tts",
    "voice": "en-US-AndrewNeural",
    "voices": { "en": "en-US-AndrewNeural", "tr": "tr-TR-AhmetNeural" },
    "speed": 1.0
  }
}
```

Then put a single `export const LANG = "tr";` in `timeline.mjs`: `video/voice.mjs` picks the matching voice/model (or a
per-language object `{ "voice": "...", "speed": 1.05 }`) and `video/build.sh` uses the same language for word-by-word
captions automatically (`CAPTION_LANG` still overrides it). Works with Piper (`model`), ElevenLabs (`voiceId`),
OpenAI/Gemini/Edge TTS (`voice`), Ahenk (`style`) and `command`.

## Commands

| Command | What it does |
|---|---|
| `bash video/build.sh <dir>` | music + voice-over + captions + frames + mix -> `<dir>.mp4` and cover `<dir>.jpg` |
| `bash video/build.sh <dir> --skip-frames` | rebuild audio and MP4 without re-rendering frames (after music/mix edits) |
| `bash video/build.sh <dir> --from <sec> [--to <sec>]` | re-render only changed frame slice (e.g. edited CTA) and rebuild MP4 |
| `node video/voice.mjs <dir> [--force]` | generate the voice-over only, to listen first |
| `node video/compare-voices.mjs "text" ahenk edge-tts:VOICE NAME=file.mp3` | the same text in several voices, one after another, as a short video |
| `node video/sfx.mjs <dir> [preset ...]` | generate procedural WAV sound effects (`stamp`, `telex`, `marker`, `whoosh`, `pop`, `shutter`, `cut`) |
| `node video/capture.mjs <dir> stills 1 2.5` | preview frames only |
| `node video/capture.mjs <dir> range <start> [end]` | render frames only between `<start>` and `[end]` seconds |
| `node video/capture.mjs <dir> slides` | carousel / image template -> `<dir>-slides/01.jpg ...` |
| `node bin/queue-add.mjs --platform instagram --video x.mp4 --caption-file x.txt [--at 2026-12-01T19:00] [--dry]` | add a post (next best slot if no `--at`) |
| `node bin/queue-add.mjs --platform instagram --video x.mp4 --caption-file x.txt --test launch --opening question` | publish one opening of a film as a Trial Reel; after three days `bin/analyze-posts.mjs` tells you which opening of the test people stayed for |
| `node bin/queue-add.mjs --platform instagram --video x.mp4 --caption-file x.txt --trial [manual\|auto]` | add an Instagram Trial Reel (tested on non-followers first) |
| `node bin/publish-queue.mjs` | publish what is due (cron, every 5 min) |
| `node bin/queue.mjs list [date]` / `move ID TIME` / `cancel ID` | what is scheduled; a post can be moved or cancelled until it is sent |
| `node bin/reply-comments.mjs [--dry]` | answer comments on your own 100 newest posts, and questions below your own answers (15 per run, the rest next time) |
| `node bin/reply-dms.mjs [--dry]` | answer Instagram DMs (needs messaging permission; 10 conversations per run, the rest next time) |
| `node bin/phone-answers.mjs` | does what the buttons in the phone messages say: send a suggested answer, publish a missed post (cron, every minute) |
| `node bin/summary.mjs [--print]` | last/next 24 hours to your phone |
| `node bin/queue-add.mjs --platform instagram --media <dir>-slides --caption-file x.txt --alt-file alt.txt` | add a carousel, with one alt text per slide (`--alt "..."` for a single picture) |
| `... --ai-label yes\|no` | the "AI info" label the platforms want on AI voices, photos and videos that look or sound real; found out by itself for videos and slides built with the templates |
| `node bin/connect.mjs youtube\|tiktok\|x` | connect an account (the refresh token goes into `.env`) |
| `node bin/queue-add.mjs --platform youtube --video x.mp4 --title "..." --caption-file x.txt` | add a YouTube Short |
| `node bin/queue-add.mjs --platform tiktok --video x.mp4 --caption-file x.txt` | add a TikTok (sent to the app as a draft) |
| `node bin/queue-add.mjs --platform x --caption-file x.txt --dry` | preview an X text post, including its time and estimated publish charge |
| `node bin/insights.mjs [--days 60] [--weekly] [--json]` | best posts, formats, days/hours and weekly experiments (read-only) |
| `node bin/analyze-posts.mjs [--dry] [--all]` | 72-hour results next to the account's median for the same kind of post; a style of post (at least five posts) that clearly gets more or fewer views becomes a lesson to approve, a single post never does |
| `node bin/analyze-posts.mjs --recheck [--dry]` | once after an update: rate the saved posts again by their own kind, measure again what was saved without views, list the lessons that rest on a single post |
| `node bin/check-prompts.mjs clips.md [--write]` | finds contradictions and gaps in the prompts of generated clips before they cost credits, writes every recurring person and place out in full, and says which clips to make again after a change |
| `node bin/taste.mjs [add FILM "words" "what about" --liked\|--disliked]` | what you liked and did not like in earlier films, in your own words, with your notes from the review page |
| `node bin/memory.mjs [summary\|approve\|reject\|add-lesson]` | inspect and approve/reject shared learning memory (hooks, topics, lessons) |
| `node bin/scan-niche.mjs [--dry] [--no-ai]` | scan niche Business/Creator Reels via official Business Discovery API for `>= 3x` outliers |
| `node bin/verify-copy.mjs [--platform <p>] [--ad-safe] [--timeline <dir>] [--ai] <file\|text>` | guardrail, ad-safety ("yellow-dollar") and optional AI claim check before TTS or publishing |
| `node bin/refresh-tokens.mjs [--status\|--permissions]` | renew Threads/TikTok tokens or audit Instagram API scopes and feature readiness |
| `node bin/setup-check.mjs [--online]` | what is set up, missing or outdated (`--online` also tests tokens and checks GitHub for updates) |
| `npm run check` | syntax check + tests |

## More than one account

Each account gets its own data directory. Point the commands at it with `POSTWEFT_HOME`, and add one set of
cron lines per account with different lock files:

```bash
POSTWEFT_HOME=~/.config/postweft/shop node bin/publish-queue.mjs
POSTWEFT_HOME=~/.config/postweft/cafe node bin/publish-queue.mjs
```

Tell your agent which account you mean ("for the cafe account...") so it uses the right directory.

## Making your own templates

A template is a folder with `video.html` and `timeline.mjs`. Keep your brand's templates in `$POSTWEFT_HOME/templates/<name>/`
so the open-source `postweft` repo stays clean, and copy one into `work/<date>-<slug>` when making a post.

- **Pure frames & local assets:** `video.html` defines `window.render(t)` (pure function of second `t`) and `window.ready`
  (resolves when images and fonts are loaded). For safety, `video/capture.mjs` only serves files inside the video folder
  (plus `/_lib/` -> `video/lib/`) and blocks `../` paths, so keep images and local `.woff2` fonts inside the template's
  own `assets/` folder. Don't use emoji in templates; use SVG.
- **Aspect ratio** is set in `timeline.mjs` with `export const ASPECT = "9:16"` (default vertical), `"16:9"`
  (landscape), or `"1:1"` (square).
- **Stock backgrounds** use the official Pixabay API. Add `PIXABAY_API_KEY` to `.env` and use
  `node bin/fetch-stock.mjs --dir work/demo --query "clouds" --type video`. Set `BACKGROUND_VIDEO` in
  `timeline.mjs` to the downloaded clip's relative path in `assets/`.
- **Music:** by default `video/music.mjs` synthesizes a license-free track with effects from `POPS`, `CUTS`, `STAMPS`,
  `BELLS`, `SUCCESS`, `TYPES` and `RISES`. To use a real `.mp3`/`.wav` file instead, put tracks in `$POSTWEFT_HOME/music/`
  and set `export const MUSIC_TRACK = "calm.mp3"` (or an absolute path, or `video.musicTrack` in `config.json`), with
  optional `MUSIC_OFFSET` (start second) and `MUSIC_LEVEL` (default `0.26` under speech). FFmpeg loops/trims to
  `DURATION`, normalizes loudness (`loudnorm`), and applies soft fade-in/fade-out. Set `MUSIC_TRACK = "synth"` to force
  the built-in generator for a single video.
- **Caption theme:** word-by-word captions support CSS variables in `video.html`: `--caption-font`, `--caption-bg`,
  `--caption-on-bg`, and `--caption-on-fg`.
- **Visual storytelling (`/_lib/story.js`, `explainer`):** load `<script src="/_lib/story.js"></script>` and `fetch("/_lib/world-110m.json")`
  for deterministic SVG sketch annotations (`sketchUnderline`, `sketchEllipse`, `drawAt`), Natural Earth/Mercator maps
  (`renderMap`, `routeArc`), virtual camera zooms (`cameraAt`), and tabular counters (`countAt`). Try `cp -r video/templates/explainer work/demo-explainer`.
- **SFX mix bus & partial re-renders:** add `{ at: 3.85, sfx: "stamp", volume: 0.5 }` cues in `LINES`; `mix.mjs` generates the WAV automatically and routes SFX through a dedicated uncompressed bus separate from voice makeup gain. After changing only late scenes, run `bash video/build.sh <dir> --from <sec>` to re-capture only changed frames.
- **Faster audio tweaks:** after changing only music or mix levels, run `bash video/build.sh <dir> --skip-frames` to
  reuse existing frames.

## Safety notes

- The agent asks for explicit approval before any paid API action, including X publishing and billable TTS.
- The reply bots see comments and messages only as data, with every tool disabled, and every reply passes a filter
  (length, no foreign links, no @ or #) before it is sent. Daily limits are in `config.json`.
- A post goes out once. The answer of a platform can get lost although the post is out, so the publisher asks what became
  of it before it sends anything again. During an outage a post waits up to three hours.
- The first real run of each reply script only marks existing comments and messages as seen, so the bot never answers
  your history.
- E-mail addresses and phone numbers are masked before text goes to the model.
- Read Meta's [Platform Terms](https://developers.facebook.com/terms/) and automation rules. You are responsible for
  what your account posts.

## License

MIT. Contributions welcome. Keep it brand-neutral and on official APIs.
