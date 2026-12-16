// Composites a captured PNG sequence over the timeline's background clip and extracts the cover.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { isAbsolute, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { brollCompositeFfmpegArgs, resolveBackgroundVideo, resolveVideoDimensions } from "../lib/video.mjs";

const [dir, ffmpeg] = process.argv.slice(2);
const timeline = await import(pathToFileURL(join(dir, "timeline.mjs")));
const bgVideoPath = resolveBackgroundVideo(timeline, dir);
const fps = timeline.FPS || 30;
const duration = timeline.DURATION;
const frameCount = Math.round(duration * fps);

try {
  if (!bgVideoPath) throw new Error("Set BACKGROUND_VIDEO in timeline.mjs");
  const args = brollCompositeFfmpegArgs({
    bgVideoPath, framesPattern: "frames/%04d.png", audioPath: "audio.wav", outPath: dir + ".mp4",
    ...resolveVideoDimensions(timeline), fps, duration,
  });
  const frameDir = join(dir, "frames");
  const files = existsSync(frameDir) ? readdirSync(frameDir, { withFileTypes: true }) : [];
  const frames = new Set(files.filter((file) => file.isFile()).map((file) => file.name));
  if (frameCount < 1) throw new Error("B-roll duration must contain at least one frame");
  for (let i = 0; i < frameCount; i++) {
    if (!frames.has(String(i).padStart(4, "0") + ".png")) {
      throw new Error("B-roll PNG frames are incomplete. Run video/build.sh without --skip-frames or --from.");
    }
  }

  const command = !isAbsolute(ffmpeg) && (ffmpeg.includes(sep) || ffmpeg.includes("/")) ? resolve(ffmpeg) : ffmpeg;
  function run(args) {
    const result = spawnSync(command, args, { cwd: dir, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`FFmpeg failed (${result.signal || result.status})`);
  }
  run(args);

  const poster = Math.min(frameCount - 1, Math.max(0, Math.round((timeline.POSTER ?? 0) * fps)));
  run([
    "-hide_banner", "-loglevel", "error", "-y", "-i", dir + ".mp4",
    "-vf", `select=eq(n\\,${poster})`, "-frames:v", "1", "-q:v", "2", "-update", "1", dir + ".jpg",
  ]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
