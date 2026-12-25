// Build a template directory into a sibling MP4 and JPEG cover.
import { spawnSync } from "node:child_process";
import { copyFileSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolveBackgroundVideo } from "../lib/video.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const isFile = path => statSync(path, { throwIfNoEntry: false })?.isFile();

function parseArgs([folder, ...args]) {
  if (!folder || folder.startsWith("--")) {
    throw new Error("Usage: node video/build.mjs <video-dir> [--skip-frames | --from <sec> [--to <sec>]]");
  }
  const options = { dir: resolve(folder) };
  while (args.length) {
    const flag = args.shift();
    if (flag === "--skip-frames") options.skip = true;
    else if (flag === "--from" || flag === "--to") {
      const value = args.shift();
      if (!value?.trim() || !Number.isFinite(Number(value))) throw new Error(`Expected seconds after ${flag}`);
      options[flag.slice(2)] = value;
    } else throw new Error(`unknown option: ${flag}`);
  }
  return options;
}

function hasTimings(dir) {
  return readdirSync(dir, { withFileTypes: true }).some(file => {
    if (!file.isFile() || !file.name.endsWith(".json")) return false;
    try {
      const { timings } = JSON.parse(readFileSync(join(dir, file.name), "utf8"));
      return Array.isArray(timings) && timings.length > 0;
    } catch {
      return false;
    }
  });
}

export async function build(argv, env = process.env, spawn = spawnSync) {
  const { dir, skip, from, to } = parseArgs(argv);
  const html = readFileSync(join(dir, "video.html"), "utf8");
  if (/[\u2600-\u27bf\u{1f000}-\u{1ffff}]/u.test(html)) {
    throw new Error("Emoji found in video.html, replace them with SVG");
  }
  const timeline = join(dir, "timeline.mjs");
  const config = await import(pathToFileURL(timeline));
  const background = resolveBackgroundVideo(config, dir);
  const ff = env.FFMPEG || "ffmpeg";
  const probe = env.FFPROBE || (/(?:^|[\\/])ffmpeg(\.exe)?$/i.test(ff)
    ? ff.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1") : "ffprobe");
  const mediaEnv = { ...env, FFMPEG: ff };

  function run(command, args, childEnv = env) {
    const result = spawn(command, args, { env: childEnv, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`${command} failed (${result.signal || result.status})`);
  }
  const localMusic = join(dir, "music.mjs");
  run(process.execPath, [isFile(localMusic) ? localMusic : join(here, "music.mjs"), timeline], mediaEnv);
  run(process.execPath, [join(here, "voice.mjs"), dir], mediaEnv);

  const voice = join(dir, "voice");
  const hasSilentScriptLines = (config.LINES || []).some((l, i) => !(i === 0 && !config.CAPTION_HOOK) && l.text && !l.file && !l.sfx && Number.isFinite(l.until) && l.until > l.at);
  const shouldRunCaptions = !isFile(join(dir, "no-captions")) && (
    config.CAPTION_SOURCE === "script"
    || hasSilentScriptLines
    || (statSync(voice, { throwIfNoEntry: false })?.isDirectory()
      && (hasTimings(voice) || spawn(env.PYTHON || "python3", ["-c", "import faster_whisper"], { env, stdio: "ignore" }).status === 0))
  );
  if (shouldRunCaptions) {
    try {
      run(process.execPath, [join(here, "captions.mjs"), dir, env.CAPTION_LANG || ""]);
    } catch {
      console.warn("captions failed, continuing without");
    }
  }

  const frame = name => join(dir, "frames", name);
  const capture = (...args) => run(process.execPath, [join(here, "capture.mjs"), dir, ...args]);
  if (!skip) {
    if (from && (!background || isFile(frame("0000.png")))) capture("range", from, ...(to ? [to] : []));
    else capture("all");
  }

  const fps = config.FPS || 30;
  if (!background) {
    const seconds = config.POSTER ?? 0;
    const poster = frame(String(Math.round(seconds * fps)).padStart(4, "0") + ".jpg");
    if (!isFile(poster)) capture("range", String(seconds), String(seconds));
    copyFileSync(poster, dir + ".jpg");
    if (poster !== frame("0000.jpg")) copyFileSync(poster, frame("0000.jpg"));
  }

  run(process.execPath, [join(here, "mix.mjs"), dir], mediaEnv);
  const output = dir + ".mp4";
  if (background) run(process.execPath, [join(here, "composite.mjs"), dir, ff]);
  else run(ff, [
    "-hide_banner", "-loglevel", "error", "-y", "-framerate", String(fps), "-i", frame("%04d.jpg"),
    "-i", join(dir, "audio.wav"),
    "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd,format=yuv420p",
    "-c:v", "libx264", "-preset", "slow", "-crf", "18",
    "-pix_fmt", "yuv420p", "-profile:v", "high",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-c:a", "aac", "-b:a", "192k",
    "-movflags", "+faststart", "-shortest", output,
  ]);
  // Size, loudness, glitches, still stretches and flashing. A missing probe must not fail the build.
  spawn(process.execPath, [join(here, "check.mjs"), output], { env: { ...mediaEnv, FFPROBE: probe }, stdio: "inherit" });
  console.log(`done: ${output}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
