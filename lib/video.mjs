// Shared helpers for video music tracks, multilingual voice/caption resolution, and resilient Edge TTS.
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { extname, isAbsolute, join, resolve, sep } from "node:path";

const AUDIO_EXTS = ["", ".mp3", ".wav", ".m4a", ".ogg", ".flac"];

export function normalizeLang(lang) {
  if (!lang) return "";
  return String(lang).trim().split(/[-_]/)[0].toLowerCase();
}

export function resolveCaptionLang(timeline = {}, cliArg = "", envLang = "") {
  const raw = cliArg || envLang || timeline.CAPTION_LANG || timeline.LANG || "en";
  return normalizeLang(raw) || "en";
}

// Resolves caption layout style: "strip" (single unified bar with active-word color) or "pills" (per-word boxes).
export function resolveCaptionStyle(timeline = {}, captionData = {}) {
  const raw = String(timeline.CAPTION_STYLE || captionData.style || "strip").trim().toLowerCase();
  return raw === "pills" ? "pills" : "strip";
}

export function buildCaptionCss(top = 1700, style = "strip") {
  const y = Number.isFinite(Number(top)) ? Number(top) : 1700;
  if (style === "pills") {
    return `#sa-cap{position:absolute;left:50px;right:50px;top:${y}px;text-align:center;font-weight:800;font-size:58px;line-height:1.25;color:#fff;z-index:999;pointer-events:none;font-family:var(--caption-font, var(--display-font, sans-serif))}
#sa-cap .k{display:inline-block;padding:4px 16px;margin:4px 2px;border-radius:16px;background:var(--caption-bg, rgba(0,0,0,.65))}
#sa-cap .k.on{background:var(--caption-on-bg, #ffe14d);color:var(--caption-on-fg, #111)}`;
  }
  return `#sa-cap{position:absolute;left:50%;transform:translateX(-50%);top:${y}px;width:max-content;max-width:900px;text-align:center;font-weight:700;font-size:54px;line-height:1.28;color:var(--caption-fg, rgba(255,255,255,.92));z-index:999;pointer-events:none;font-family:var(--caption-font, var(--display-font, sans-serif))}
#sa-cap:not(:empty){padding:16px 32px;border-radius:14px;background:var(--caption-bg, rgba(18,24,30,.90));box-shadow:0 12px 32px rgba(0,0,0,.28)}
#sa-cap .k{display:inline;padding:0 5px}
#sa-cap .k.on{color:var(--caption-on-fg, #f4c542)}`;
}

// Resolves voice settings for a video:
//   config.json -> voice (default)
//   config.json -> voice.voices[lang] (picked from timeline.LANG / CAPTION_LANG)
//   timeline.mjs -> VOICE (per-video override, highest priority)
// Strips the "voices" map from the returned object so cache keys stay stable when new languages are added.
export function resolveVoiceSettings(cfgVoice = {}, timeline = {}) {
  const { voices: cfgVoices, ...base } = cfgVoice || {};
  const { voices: tlVoices, ...override } = timeline.VOICE || {};
  const voices = { ...(cfgVoices || {}), ...(tlVoices || {}) };
  const rawLang = timeline.LANG || timeline.CAPTION_LANG || override.language || base.language || "";

  let entry;
  if (rawLang && Object.keys(voices).length) {
    const exact = String(rawLang).trim();
    const lower = exact.toLowerCase();
    const short = normalizeLang(exact);
    const key = Object.keys(voices).find((k) => k === exact)
      || Object.keys(voices).find((k) => k.toLowerCase() === lower)
      || Object.keys(voices).find((k) => normalizeLang(k) === short);
    if (key) entry = voices[key];
  }

  let langOverride = {};
  if (typeof entry === "string" && entry.trim()) {
    const provider = override.provider || base.provider;
    if (provider === "piper") langOverride = { model: entry.trim() };
    else if (provider === "elevenlabs") langOverride = { voiceId: entry.trim() };
    else if (provider === "command") langOverride = { command: entry.trim() };
    else langOverride = { voice: entry.trim() };
  } else if (entry && typeof entry === "object") {
    langOverride = { ...entry };
  }

  return { ...base, ...langOverride, ...override };
}

// Resolves MUSIC_TRACK (or config.video.musicTrack) to an existing audio file path, or null to use the built-in synth.
export function resolveMusicTrack(track, { videoDir = "", home = "" } = {}) {
  if (track == null || track === false) return null;
  const s = String(track).trim();
  if (!s || s.toLowerCase() === "synth") return null;
  if (isAbsolute(s)) {
    if (existsSync(s)) return s;
    throw new Error(`music track not found: ${s}`);
  }
  const exts = extname(s) ? [""] : AUDIO_EXTS;
  const dirs = [home ? join(home, "music") : "", videoDir].filter(Boolean);
  for (const dir of dirs) {
    const root = resolve(dir);
    for (const ext of exts) {
      const cand = resolve(root, s + ext);
      if (!cand.startsWith(root + sep)) continue;
      if (existsSync(cand)) return cand;
    }
  }
  throw new Error(`music track not found: ${s} (checked ${home ? join(home, "music") : "music/"} and video folder)`);
}

// Builds FFmpeg args to loop/cut a real music file to DURATION with loudnorm and soft fade-in/fade-out -> 44.1 kHz stereo WAV.
export function musicFfmpegArgs(inputPath, outPath, { duration, offset = 0, fadeIn, fadeOut } = {}) {
  const dur = Number(duration);
  if (!Number.isFinite(dur) || dur <= 0) throw new Error(`invalid video DURATION: ${duration}`);
  const off = Number(offset ?? 0);
  if (!Number.isFinite(off) || off < 0) throw new Error(`invalid MUSIC_OFFSET: ${offset}`);
  const fi = fadeIn != null ? Number(fadeIn) : Math.min(0.4, dur / 4);
  const fo = fadeOut != null ? Number(fadeOut) : Math.min(0.8, dur / 4);
  const foStart = Math.max(0, +(dur - fo).toFixed(3));
  const filters = ["asetpts=PTS-STARTPTS", "loudnorm=I=-16:TP=-1.5:LRA=11"];
  if (fi > 0) filters.push(`afade=t=in:st=0:d=${+fi.toFixed(3)}`);
  if (fo > 0) filters.push(`afade=t=out:st=${foStart}:d=${+fo.toFixed(3)}`);
  return [
    "-hide_banner", "-loglevel", "error", "-y",
    "-stream_loop", "-1",
    "-i", inputPath,
    ...(off > 0 ? ["-ss", String(off)] : []),
    "-t", String(dur),
    "-vn",
    "-af", filters.join(","),
    "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le",
    outPath,
  ];
}

// Parses a 16-bit PCM WAV buffer and returns non-silent duration in seconds (matching mix.mjs silenceremove=-45dB).
export function trimmedWavSeconds(buf, { thresholdDb = -45 } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 44) return 0;
  let audioFormat = 1;
  let channels = 1;
  let rate = buf.readUInt32LE(24) || 24000;
  let bitsPerSample = buf.readUInt16LE(34) || 16;
  let dataStart = -1;
  let dataLen = 0;

  let i = 12;
  while (i < buf.length - 8) {
    const id = buf.toString("ascii", i, i + 4);
    const n = buf.readUInt32LE(i + 4);
    if (id === "fmt " && i + 24 <= buf.length) {
      audioFormat = buf.readUInt16LE(i + 8);
      channels = Math.max(1, buf.readUInt16LE(i + 10));
      rate = buf.readUInt32LE(i + 12) || rate;
      bitsPerSample = buf.readUInt16LE(i + 22) || bitsPerSample;
    } else if (id === "data") {
      dataStart = i + 8;
      dataLen = Math.min(n, buf.length - dataStart);
      break;
    }
    i += 8 + n + (n % 2);
  }

  if (dataStart < 0) return buf.length / Math.max(1, rate * channels * 2);
  if (audioFormat !== 1 || bitsPerSample !== 16) return dataLen / Math.max(1, rate * channels * (bitsPerSample / 8));

  const frameBytes = channels * 2;
  const totalFrames = Math.floor(dataLen / frameBytes);
  if (!totalFrames) return 0;
  const threshold = Math.round(10 ** (thresholdDb / 20) * 32768);

  let first = -1;
  let last = -1;
  for (let f = 0; f < totalFrames; f++) {
    const base = dataStart + f * frameBytes;
    let active = false;
    for (let c = 0; c < channels; c++) {
      if (Math.abs(buf.readInt16LE(base + c * 2)) >= threshold) {
        active = true;
        break;
      }
    }
    if (active) {
      if (first < 0) first = f;
      last = f;
    }
  }
  if (first < 0) return 0;
  return (last - first + 1) / rate;
}

// Builds FFmpeg args to mix music.wav with voice-over and optional separate SFX bus into <video-dir>/audio.wav.
export function mixFfmpegArgs(musicPath, outPath, entries = [], { duration, musicUp, musicLevel } = {}) {
  const dur = Number(duration);
  if (!Number.isFinite(dur) || dur <= 0) throw new Error(`invalid video DURATION: ${duration}`);
  if (!entries.length) {
    return ["-hide_banner", "-loglevel", "error", "-y", "-i", musicPath, "-af", `alimiter=limit=0.89,atrim=0:${dur}`, outPath];
  }

  const ins = [];
  const fl = [];
  const voxTags = [];
  const sfxTags = [];

  entries.forEach((e, i) => {
    ins.push("-i", e.src);
    const chain = [];
    const trim = e.trimSilence ?? !e.isSfx;
    if (trim) {
      chain.push("silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse");
    }
    const vol = e.volume != null ? Number(e.volume) : (e.isSfx ? 0.45 : 1);
    if (Number.isFinite(vol) && vol !== 1) chain.push(`volume=${vol}`);
    chain.push("aresample=44100", `adelay=${Math.round(Number(e.at || 0) * 1000)}:all=1`);
    const tag = e.isSfx ? `s${i}` : `v${i}`;
    fl.push(`[${i + 1}:a]${chain.join(",")}[${tag}]`);
    (e.isSfx ? sfxTags : voxTags).push(`[${tag}]`);
  });

  if (voxTags.length) {
    fl.push(`${voxTags.join("")}amix=inputs=${voxTags.length}:normalize=0,highpass=f=80,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,volume=2.2,pan=stereo|c0=c0|c1=c0,apad=whole_dur=${dur}[vox]`);
  }
  if (sfxTags.length) {
    fl.push(`${sfxTags.join("")}amix=inputs=${sfxTags.length}:normalize=0,pan=stereo|c0=c0|c1=c0,apad=whole_dur=${dur}[sfx]`);
  }

  if (voxTags.length) {
    const up = musicUp ?? dur - 1;
    const base = musicLevel ?? 0.26;
    fl.push(`[0:a]equalizer=f=2200:width_type=o:width=1.6:g=-4,volume='if(lt(t,${up}),${base},${base}+0.35*min(1,(t-${up})/0.5))':eval=frame[mus]`);
  } else {
    const base = musicLevel ?? 1;
    fl.push(base === 1 ? "[0:a]anull[mus]" : `[0:a]volume=${base}[mus]`);
  }

  const mixInputs = ["[mus]", ...(voxTags.length ? ["[vox]"] : []), ...(sfxTags.length ? ["[sfx]"] : [])];
  fl.push(`${mixInputs.join("")}amix=inputs=${mixInputs.length}:normalize=0,alimiter=limit=0.89,atrim=0:${dur}[out]`);
  return ["-hide_banner", "-loglevel", "error", "-y", "-i", musicPath, ...ins, "-filter_complex", fl.join(";"), "-map", "[out]", outPath];
}

// Removes ANSI escapes and carriage-return progress bar updates, keeping only real error lines.
export function cleanStderr(raw) {
  if (!raw) return "";
  const text = Buffer.isBuffer(raw) ? raw.toString("utf8") : String(raw);
  const lines = text
    .replace(/\x1b\[[0-9;]*[A-Za-z]/g, "")
    .split("\n")
    .map((l) => l.split("\r").pop().trim())
    .filter((l) => l && !/^\d+%\|/.test(l));
  return lines.slice(-3).join(" | ");
}

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const defaultRun = (cmd, args, opts) => execFileSync(cmd, args, opts);

// Calls edge-tts with quiet stderr and bounded retries for transient errors (e.g. NoAudioReceived), returning 24 kHz mono PCM.
export async function edgeTtsPcm(settings, text, {
  run = defaultRun,
  sleep = defaultSleep,
  delays = [1500, 3000, 4500],
  ffmpeg = process.env.FFMPEG || "ffmpeg",
} = {}) {
  const speed = settings.speed ?? 1;
  const rate = Math.round((speed - 1) * 100);
  if (!Number.isFinite(speed) || speed <= 0 || rate <= -100 || rate > 100) {
    throw new Error("voice.speed must translate to an Edge TTS rate above -100% and at most +100%");
  }
  const bin = settings.edgeTtsBin || "edge-tts";
  const rateHz = 24000;
  const args = ["--voice", settings.voice || "en-US-AndrewNeural", `--rate=${rate >= 0 ? "+" : ""}${rate}%`, "--file", "-"];
  let lastError = "Edge TTS returned no audio";

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    let mp3;
    try {
      mp3 = run(bin, args, { input: text, stdio: ["pipe", "pipe", "pipe"], timeout: 90000, maxBuffer: 16 * 1024 * 1024 });
    } catch (e) {
      if (e.code === "ENOENT") throw new Error("Install edge-tts and make sure it is on PATH (see the setup guide)");
      lastError = cleanStderr(e.stderr) || e.message;
      if (attempt < delays.length) { await sleep(delays[attempt]); continue; }
      throw new Error(`Edge TTS failed after ${attempt + 1} attempts: ${lastError}`);
    }
    if (!mp3?.length) {
      lastError = "Edge TTS returned empty audio";
      if (attempt < delays.length) { await sleep(delays[attempt]); continue; }
      throw new Error(`Edge TTS failed after ${attempt + 1} attempts: ${lastError}`);
    }
    try {
      const pcm = run(ffmpeg, [
        "-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-ar", String(rateHz), "-f", "s16le", "pipe:1",
      ], { input: mp3, stdio: ["pipe", "pipe", "pipe"], timeout: 30000, maxBuffer: 16 * 1024 * 1024 });
      if (pcm?.length) return { pcm, rateHz };
      lastError = "Edge TTS returned no audio";
    } catch (e) {
      if (e.code === "ENOENT") throw new Error("Install ffmpeg and make sure it is on PATH (or set FFMPEG)");
      lastError = cleanStderr(e.stderr) || e.message;
    }
    if (attempt < delays.length) { await sleep(delays[attempt]); continue; }
    throw new Error(`Edge TTS failed after ${attempt + 1} attempts: ${lastError}`);
  }
}
