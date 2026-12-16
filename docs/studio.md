# PostWeft Studio

Studio edits one trusted work directory based on the updated Starter or Carousel template. The work directory needs its own `video.html` and `timeline.mjs`. Install the root package dependencies for the existing queue and rendering commands.

```sh
node bin/studio.mjs --browser /absolute/path/to/work/draft
```

Open the printed URL on the same computer. The server binds to `127.0.0.1` on an ephemeral port and uses a private session token. Keep the URL private.

## Codex and other MCP clients

Install the optional MCP dependencies with `npm ci --prefix studio`. For image previews also install the root dependencies and run `npx playwright install chromium`. Use a **trusted copy** of an updated Starter or Carousel template. The timeline runs as local Node.js code when it loads and when it changes.

For Codex, add an entry like this to your MCP configuration, replacing both absolute paths. Use an absolute Node executable path if the client does not inherit your shell environment.

```toml
[mcp_servers.postweft]
command = "node"
args = ["/absolute/path/to/postweft/bin/studio.mjs", "--auto", "/absolute/path/to/work/draft"]
```

For other stdio hosts use the same command and arguments. Ask the client to call `open_studio` or `preview_studio`.

| Mode | What happens when you call `open_studio` |
| --- | --- |
| `--auto` | Uses an embedded view if the client advertises the MCP Apps HTML MIME type. Otherwise tries the local browser on a desktop. Falls back to a JPEG overview on headless systems or if opening the browser fails. |
| `--chat` | Returns the JPEG overview directly. Use this for remote sessions or clients that report success without showing the view. |
| `--stdio` | Requests the embedded editor even when support is unadvertised. This is experimental and cannot force a client to display HTML. |

`preview_studio` returns an image in every MCP mode. Omit arguments for a labelled overview, pass `{"slide":2}` for a one-based slide or scene, or `{"time":3.5}` for a video frame. Previewing uses saved artwork only. It does not mix audio, run paid generation, render a full video or queue a post. Ask your coding agent to edit the trusted project files and call the tool again. The image and labels are sent to your MCP client. Use local browser mode for private work you do not want shared in chat.

The embedded editor requires a host that supports app-only tools, tool-result metadata, a local `data:` frame and `blob:` media. [MCP Apps sandbox and CSP](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx). A text response alone does not confirm that the host displayed the editor. Use `preview_studio` if the view is blocked.

## Live updates and phone access

While visible, the editor checks for changes about every two seconds. Changes to the timeline, HTML, overrides or assets refresh a clean editor. Saved overrides take precedence over template defaults. Edit `studio-overrides.json` for fields already saved by Studio. If you have unsaved design changes, copy anything you want to keep before choosing Reload. A change invalidates earlier quotes and staged reviews. A fresh render is still required for final media.

To use the panel remotely without opening a network listener, run `node bin/studio.mjs --browser work/draft --port 4317` on the server. Forward the same port over SSH from your phone or computer to `127.0.0.1:4317` on the server, then open the full printed URL on that device. Keep the tunnel and Studio running.

For direct access on a trusted LAN or VPN, set `POSTWEFT_STUDIO_CERT` and `POSTWEFT_STUDIO_KEY` in the server process environment to PEM file paths outside the repository. Use a certificate trusted by the phone with the server's IP address in its subject alternative names. Supply the actual private interface address. This example uses a private LAN address.

```sh
node bin/studio.mjs --browser work/draft --host 192.168.1.20 --port 4317
```

Only literal private IPv4 addresses and the 100.64.0.0/10 range are accepted for network access. HTTPS is required. Do not expose the port publicly. Anyone with the complete link and network access can edit, approve costs and queue posts. Keep the link out of chat and logs. Stop the server to revoke it. Automatic browser mode only binds to loopback.

## Edit, render and review

- Edit the hook, points or tips, and closing text. Starter also supports timing, narration text and music level. In **Timing and music**, choose a local MP3 or WAV and an MP4 background from the project’s assets folder. Generated tracks and clips appear there after generation. Save and render to hear the mix and see the background. Play or scrub the live Starter artwork, or move through the carousel slides. Save writes validated `studio-overrides.json` beside the timeline. The live artwork is silent. Generated images are available as files for custom layouts.
- Render saved edits. Carousel calls `node video/capture.mjs DIR slides` and expects `DIR-slides/NN.jpg`. Starter calls `node video/build.mjs DIR` and expects fresh `DIR.mp4` and `DIR.jpg`. The Starter build must use local audio and previously approved speech artifacts. Rendering needs the repository's local browser and media tools.
- Enter the platform, caption and schedule in the configured PostWeft time zone, then stage the final preview. Studio uses `queue-add --review` to snapshot the media and show the effective platform caption, title, schedule and any X charge estimate. Inspect the final media and use the platform's **Approve and queue** button. TikTok queues delivery to drafts. X is text-only. Edits require a fresh review, and each platform can be approved once per Studio run.
- Request a quote to generate Gemini image, music or video, or Starter narration. Approve the displayed cost explicitly to run the quoted command. Gemini uses `bin/generate-media.mjs` with `--dir DIR --type TYPE --prompt TEXT` and appends `--approve ID` on confirmation. Narration calls `video/voice.mjs DIR --quote` and then `video/voice.mjs DIR --approve ID`. Quotes return JSON with `id` and `summary`. Gemini can return a `path` inside the work directory for preview. Re-render after adding generated assets to the project.

## Verification and limits

Local tests cover override validation and persistence, template-backed preview HTML, browser request authentication, mocked render and quote commands, exact staged content and stale or duplicate approval rejection. Review media is capped at 128 MiB per file. Sessions keep approval receipts in memory, so reopening requires a fresh preview. Work on a directory in one Studio process at a time.
