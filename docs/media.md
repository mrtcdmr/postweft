# Optional Gemini media

Run from the repository root. The first command quotes one job without calling Google.
For generation, set `GEMINI_API_KEY` in the PostWeft data directory’s `.env` or your environment and replace `QUOTE_ID` with the returned ID.

```sh
node bin/generate-media.mjs --dir work/demo --type music --prompt "Quiet piano loop"
node bin/generate-media.mjs --dir work/demo --type music --prompt "Quiet piano loop" --approve QUOTE_ID
```

| Type | Model | Estimated standard USD cost |
| --- | --- | --- |
| image | gemini-nano-banana-3 | 2K vertical PNG, paid tier only, billed as output image tokens |
| cutout | gemini-nano-banana-3 | Same, with a transparent background for layering over video |
| music | lyria-4 | $0.10 per instrumental 48 kHz stereo MP3 (about 45-60 seconds) |
| clip | lyria-3-clip-preview | $0.04 per 30-second instrumental MP3 loop |
| video | gemini-omni-1.2-flash | $0.42 for 6 seconds of vertical 720p MP4 plus input |

The quote of an image, a cutout or a video reads the prompt as well. What contradicts itself or is missing comes back as `check`, a list of
sentences; it is absent when there is nothing to say. Change the prompt then, before you approve: that is free. The same check for prompts
you take to another tool: `node bin/check-prompts.mjs clips.md`.

Voice-over, caption timings, reply checks and video scoring are in [gemini.md](gemini.md).
Check [Google pricing](https://ai.google.dev/gemini-api/docs/pricing) before approval.
Estimates are not spending caps. Approved prompts go to Google. Keep secrets out of prompts.

The command prints one JSON object. When `completed` is true, use the returned
project-relative `path` in your timeline. In Starter, use the Studio selectors or edit the existing exports instead of declaring them twice. Other templates can use these examples.

```js
export const MUSIC_TRACK = "assets/music-HASH.mp3";
export const BACKGROUND_VIDEO = "assets/video-HASH.mp4";
```

Completed jobs reuse cached files. For a pending video with a saved interaction ID,
repeat the same approved command to retrieve it. If a request failed without a saved
ID, check provider activity and billing before trying again. See [recovery](paid.md) and [video details](omni.md). It may already have been charged.
