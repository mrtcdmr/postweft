# Optional Gemini features

Everything here is optional and uses `GEMINI_API_KEY` from the PostWeft data directory's `.env` (or the environment).
Each feature is a paid Gemini API call unless noted. Ask the user before turning one on, and keep secrets out of prompts.
Media generation (images, music, B-roll video) has its own page: [media.md](media.md).

| Feature | Model | Where |
| --- | --- | --- |
| Voice-over | `gemini-3.8-flash-tts` | `config.json` → `"voice": { "provider": "gemini" }` |
| Caption timings | `gemini-transcribe-1` | `timeline.mjs` → `export const CAPTION_SOURCE = "gemini"` |
| Reply safety check | `gemini-decision-2` | `config.json` → `"ai": { "triage": true }` |
| Pre-publish video score | `gemini-decision-2` | `node bin/score-video.mjs VIDEO.mp4 --yes` |
| Trend and competitor video notes | `gemini-api analyze` | Shell, with the `gemini-api` CLI |

## Voice-over (Gemini 3.8 TTS)

```json
"voice": { "provider": "gemini", "voice": "Kore", "instructions": "warm, upbeat, medium pace" }
```

`voice` is a prebuilt voice (Kore, Puck, Charon, Aoede, ...) or a designed voice ID (`voice_...`). `instructions`
is sent as the delivery style; the text is read word for word. The language follows the text.
`model` defaults to `gemini-3.8-flash-tts`; `gemini-3.8-flash-lite-tts` is cheaper.
The older `gemini-2.5-flash-preview-tts` and `gemini-3.1-flash-tts-preview` models shut down on December 18, 2026.

To design a lasting brand voice once (needs the [`gemini-api` CLI](#the-gemini-api-cli-and-agent-skills)):

```sh
gemini-api voices create --store=true --voice '{"type":"prompted","prompted":{"input":"A friendly, energetic young narrator, clear diction, natural Turkish"}}' --output-format json
```

Put the returned `voice_...` ID in `"voice"`. Stored voices expire after a year without use.

## Caption timings (Gemini Transcribe 1)

```js
export const CAPTION_SOURCE = "gemini";
export const CAPTION_VOCAB = ["PostWeft"]; // optional: brand names the recognizer should know
```

`video/captions.mjs` sends each voice line (WAV) to `gemini-transcribe-1` with word timestamps. Capitalized words and
numbers in the script are added to the custom vocabulary automatically. Only the timings are used; the words on screen
always come from your script. Results are cached per WAV, so rebuilding does not call the API again.
Cost is about $0.003 per minute of audio. If the call fails, that line's timing is spread by word length.
Without this setting, captions use faster-whisper (local) or Edge TTS subtitles as before.

## Reply safety check (Gemini Decision 2)

```json
"ai": { "provider": "claude", "triage": true }
```

Before an automatic comment or DM reply is sent, the message is classified with calibrated probabilities
(complaint, business offer, safety/legal, question, small talk, spam). If complaint + business + safety reach the
threshold (default 0.35; `"triage": { "threshold": 0.5 }` to change), the reply is not sent and the message goes to
your phone. If the check fails, the message also goes to your phone. It only ever blocks replies, never sends one.
Each message is one small request with no output tokens.

## Pre-publish video score (Gemini Decision 2)

```sh
node bin/score-video.mjs work/my-video/out.mp4         # explains the call, sends nothing
node bin/score-video.mjs work/my-video/out.mp4 --yes   # sends the video, prints the report
```

Scores the hook (first two seconds), readability and clarity, and gives the probability of cut-off text and on-screen
typos. Lists what to check before publishing. The video is sent inline at low resolution (90 MB limit) and is not
stored. It is a second opinion for the user, not a publishing gate.

## Trend and competitor video notes

With the `gemini-api` CLI, an agent can read a public YouTube video by URL and describe its structure
(hook, scene lengths, on-screen text, call to action) to inform your own plan:

```sh
gemini-api analyze -i "https://www.youtube.com/watch?v=VIDEO_ID" "List the hook, every scene with its length, on-screen text and the call to action."
```

Use it for public videos and your own posts only. It is analysis, not copying: never reuse someone else's footage,
script or music.

## The gemini-api CLI and agent skills

Google's [`gemini-api`](https://github.com/google-gemini/gemini-api-cli) CLI calls every Gemini model from the shell,
writes media to disk, and previews any request offline with `--dry-run`. Install it from the
[release page](https://github.com/google-gemini/gemini-api-cli/releases) (check `checksums.txt`) and set `GEMINI_API_KEY`.

Optional agent skills from Google, for Claude Code, Codex and Antigravity alike:

| Skill | Use |
| --- | --- |
| [`gemini-api-cli`](https://github.com/google-gemini/gemini-skills/tree/main/skills/gemini-api-cli) | Shell recipes for the CLI above |
| [`gemini-api-dev`](https://github.com/google-gemini/gemini-skills/tree/main/skills/gemini-api-dev) | Current model names and request formats when changing PostWeft's Gemini code |
| [`gemini-omni-flash-api`](https://github.com/google-gemini/gemini-skills/tree/main/skills/gemini-omni-flash-api) | B-roll video: first/last frame transitions, extensions, edits |
| [`gemini-frontend-design`](https://github.com/google-gemini/demolab/tree/main/skills/gemini-frontend-design) | Design direction for HTML templates and carousels, tuned for Gemini models (useful in Antigravity) |

Install them with `npx skills add google-gemini/gemini-skills --skill NAME` (and `google-gemini/demolab` for
`gemini-frontend-design`), or copy the skill folder into `~/.claude/skills`, `~/.agents/skills` (Codex) or
`~/.gemini/config/skills` (Antigravity). In Antigravity the Gemini API skills are also available under
Customizations → Build with Google Plugins.
