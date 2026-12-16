# PostWeft Studio

Studio edits one trusted work directory based on the updated Starter or Carousel template. The work directory needs its own `video.html` and `timeline.mjs`. Install the root package dependencies for the existing queue and rendering commands.

```sh
node bin/studio.mjs --browser /absolute/path/to/work/draft
```

Open the printed URL on the same computer. The server binds to `127.0.0.1` on an ephemeral port and uses a private session token. Keep the URL private.

For a host that supports MCP Apps over stdio, install the Studio package with `npm install --prefix studio`. Configure the host to launch `node /absolute/path/to/postweft/bin/studio.mjs --stdio /absolute/path/to/work/draft` and call `open_studio`. The View needs app-only tools, a local `data:` preview frame and `blob:` media playback. Use the browser mode if the host blocks those capabilities. [MCP Apps sandbox and CSP](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)

## Edit, render and review

- Edit the hook, points or tips, and closing text. Starter also supports timing, narration text and music level. In **Timing and music**, choose a local MP3 or WAV and an MP4 background from the project’s assets folder. Generated tracks and clips appear there after generation. Save and render to hear the mix and see the background. Play or scrub the live Starter artwork, or move through the carousel slides. Save writes validated `studio-overrides.json` beside the timeline. The live artwork is silent. Generated images are available as files for custom layouts.
- Render saved edits. Carousel calls `node video/capture.mjs DIR slides` and expects `DIR-slides/NN.jpg`. Starter calls `node video/build.mjs DIR` and expects fresh `DIR.mp4` and `DIR.jpg`. The Starter build must use local audio and previously approved speech artifacts. Rendering needs the repository's local browser and media tools.
- Enter the platform, caption and schedule in the configured PostWeft time zone, then stage the final preview. Studio uses `queue-add --review` to snapshot the media and show the effective platform caption, title, schedule and any X charge estimate. Inspect the final media and use the platform's **Approve and queue** button. TikTok queues delivery to drafts. X is text-only. Edits require a fresh review, and each platform can be approved once per Studio run.
- Request a quote to generate Gemini image, music or video, or Starter narration. Approve the displayed cost explicitly to run the quoted command. Gemini uses `bin/generate-media.mjs` with `--dir DIR --type TYPE --prompt TEXT` and appends `--approve ID` on confirmation. Narration calls `video/voice.mjs DIR --quote` and then `video/voice.mjs DIR --approve ID`. Quotes return JSON with `id` and `summary`. Gemini can return a `path` inside the work directory for preview. Re-render after adding generated assets to the project.

## Verification and limits

Local tests cover override validation and persistence, template-backed preview HTML, browser request authentication, mocked render and quote commands, exact staged content and stale or duplicate approval rejection. Review media is capped at 128 MiB per file. Sessions keep approval receipts in memory, so reopening requires a fresh preview. Work on a directory in one Studio process at a time.
