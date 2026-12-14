// Mixes music.wav with the voice-over lines and optional SFX cues into <video-dir>/audio.wav.
// Each LINES[i] in timeline.mjs is placed at "at" seconds:
//   - speech line -> voice/<i>.wav (silences trimmed, speech compressor + 2.2x makeup gain, ducks music)
//   - { at, sfx: "stamp|telex|marker|whoosh|pop|shutter|cut", volume? } -> auto-generated in <video-dir>/sfx/
//   - { at, file: "assets/...", sfx?: boolean, volume?, trimSilence? } -> custom WAV/audio file
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { HOME } from "../lib/data-home.mjs";
import { ensureSfxFile } from "../lib/sfx.mjs";
import { mixFfmpegArgs } from "../lib/video.mjs";

const V = resolve(process.argv[2]);
const FF = process.env.FFMPEG || "ffmpeg";
const M = await import(pathToFileURL(join(V, "timeline.mjs")).href + "?" + Date.now());
const cfgFile = join(HOME, "config.json");
const cfg = existsSync(cfgFile) ? JSON.parse(readFileSync(cfgFile, "utf8")) : {};

const sfxDir = join(V, "sfx");
const entries = [];
for (const [i, l] of (M.LINES || []).entries()) {
  if (!l?.file && typeof l?.sfx === "string" && l.sfx.trim()) {
    entries.push({
      src: ensureSfxFile(l.sfx, sfxDir),
      at: l.at,
      isSfx: true,
      volume: l.volume,
      trimSilence: l.trimSilence ?? false,
    });
    continue;
  }
  const src = l?.file ? join(V, l.file) : join(V, "voice", `${i}.wav`);
  if (!existsSync(src)) continue;
  entries.push({
    src,
    at: l.at,
    isSfx: Boolean(l.sfx ?? false),
    volume: l.volume,
    trimSilence: l.trimSilence,
  });
}

const args = mixFfmpegArgs(join(V, "music.wav"), join(V, "audio.wav"), entries, {
  duration: M.DURATION,
  musicUp: M.MUSIC_UP,
  musicLevel: M.MUSIC_LEVEL ?? cfg.video?.musicLevel,
});
writeFileSync(join(V, "mix.args.json"), JSON.stringify(args));
const r = spawnSync(FF, args, { stdio: "inherit" });
process.exit(r.status ?? 1);
