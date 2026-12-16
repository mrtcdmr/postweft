# Build a video

Use Node.js 20+, the project dependencies, FFmpeg and Playwright Chromium.
Run these commands from the repository root with a trusted template containing
`video.html` and `timeline.mjs`. Template scripts run as local code.

```sh
node video/build.mjs "work/my clip"
node video/build.mjs "work/my clip" --from 1.5 --to 4
node video/build.mjs "work/my clip" --skip-frames
```

The first command creates `work/my clip.mp4` and `work/my clip.jpg`.
Bash users can also run `bash video/build.sh` with the same arguments.
On Windows use Node directly. Set `FFMPEG`, `FFPROBE` or `PYTHON` to executable
paths without embedded quotes or flags. FFprobe defaults to the sibling of
`ffmpeg` or `ffmpeg.exe` and is optional.

Use `--from` for partial capture, optionally ending at `--to`. B-roll starts
with a full capture if frame zero is missing. Use `--skip-frames` to reuse
existing frames. A missing JPEG cover frame is still captured. Both modes
still run music, configured voice generation, optional captions, mixing and
encoding. Voice providers may incur charges. Add an empty `no-voice` file
inside the template to skip voice generation. Captions use saved TTS timings
or faster-whisper when available. Set `CAPTION_LANG` to override the language.
