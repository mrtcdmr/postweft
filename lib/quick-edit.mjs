// Single-pass FFmpeg editor for recorded camera/speaker videos: silence/filler cuts,
// sentence selection, aspect-ratio framing, active-word ASS captions, audio cleanup/LUFS,
// post-encode verification, and a before/after visual report strip.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ASPECT_SIZES = new Map([
  ["9:16", [1080, 1920]],
  ["16:9", [1920, 1080]],
  ["1:1", [1080, 1080]],
  ["4:5", [1080, 1350]],
]);

const PLATFORM_PRESETS = {
  reels: { aspect: "9:16", lufs: -14, maxSeconds: 90 },
  tiktok: { aspect: "9:16", lufs: -14, maxSeconds: 180 },
  shorts: { aspect: "9:16", lufs: -14, maxSeconds: 60 },
  youtube: { aspect: "16:9", lufs: -14, maxSeconds: 0 },
  x: { aspect: "16:9", lufs: -14, maxSeconds: 140 },
  feed: { aspect: "4:5", lufs: -14, maxSeconds: 60 },
};

const FILLERS = {
  tr: /^(?:ı+h*|e{2,}h*|e+h+|[ıeöa]h*m{2,}|ı+m+|h[ıi]?m{2,}|m{2,}|ö{2,})$/,
  en: /^(?:u+h+m*|u+m+|e+r+m*|h+m+|m{2,})$/,
  de: /^(?:ä+h+m*|ä+m+|ö+h+m*|e+h+m+|h+m+|m{2,})$/,
  fr: /^(?:e+u+h+|h+e+u+|h+u+m+|h+m+|m{2,})$/,
  es: /^(?:e+h+|e{2,}m*|h+m+|m{2,})$/,
  default: /^(?:u+h+m*|e+h+m+|ə+m*|h+m+|m{2,})$/,
};

export function resolveFfmpeg() {
  return process.env.FFMPEG || "ffmpeg";
}

export function resolveFfprobe() {
  if (process.env.FFPROBE) return process.env.FFPROBE;
  const ff = resolveFfmpeg();
  if (ff !== "ffmpeg" && ff.endsWith("ffmpeg")) {
    const candidate = ff.slice(0, -6) + "ffprobe";
    if (existsSync(candidate)) return candidate;
  }
  return "ffprobe";
}

export function normalizeWord(word, lang = "en") {
  let s = String(word || "");
  if (lang === "tr" || lang === "az") s = s.replace(/I/g, "ı").replace(/İ/g, "i");
  return s.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

export function isFiller(word, lang = "en") {
  const clean = normalizeWord(word, lang);
  if (!clean) return false;
  const rx = FILLERS[lang] || FILLERS.default;
  return rx.test(clean);
}

export function parseTime(value) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  const raw = String(value ?? "").trim();
  if (!raw) throw new Error("Empty time value");
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  const parts = raw.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0) || parts.length < 2 || parts.length > 3) {
    throw new Error(`Invalid time format: ${value}`);
  }
  return parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + parts[2];
}

export function mergeRanges(ranges, gap = 0.02) {
  const valid = ranges
    .map((r) => ({ ...r, start: Number(r.start), end: Number(r.end) }))
    .filter((r) => Number.isFinite(r.start) && Number.isFinite(r.end) && r.end > r.start + 0.005)
    .sort((a, b) => a.start - b.start);
  const out = [];
  for (const r of valid) {
    const prev = out[out.length - 1];
    if (prev && prev.file === r.file && r.start <= prev.end + gap) {
      prev.end = Math.max(prev.end, r.end);
    } else {
      out.push({ ...r });
    }
  }
  return out;
}

export function parseRanges(spec) {
  if (!spec) return [];
  const list = String(spec)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.indexOf("-");
      if (idx <= 0) throw new Error(`Invalid range "${part}" (expected start-end)`);
      const start = parseTime(part.slice(0, idx));
      const end = parseTime(part.slice(idx + 1));
      if (end <= start) throw new Error(`Range end must be after start: "${part}"`);
      return { start, end };
    });
  return mergeRanges(list, 0);
}

export function invertRanges(cuts, from, to) {
  const merged = mergeRanges(cuts, 0);
  const kept = [];
  let cursor = from;
  for (const c of merged) {
    if (c.end <= from) continue;
    if (c.start >= to) break;
    if (c.start > cursor + 0.01) kept.push({ start: cursor, end: Math.min(c.start, to) });
    cursor = Math.max(cursor, c.end);
  }
  if (cursor < to - 0.01) kept.push({ start: cursor, end: to });
  return kept;
}

export function intersectRanges(a, b) {
  const out = [];
  for (const x of a) {
    for (const y of b) {
      const start = Math.max(x.start, y.start);
      const end = Math.min(x.end, y.end);
      if (end > start + 0.02) out.push({ start, end });
    }
  }
  return mergeRanges(out, 0.01);
}

export function parseSrtTime(s) {
  const m = /^(\d+):(\d+):(\d+)[,.](\d+)$/.exec(String(s).trim());
  if (!m) throw new Error(`Invalid SRT time: ${s}`);
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, "0").slice(0, 3)) / 1000;
}

export function loadWords(filePath) {
  const raw = readFileSync(filePath, "utf8").trim();
  if (!raw) return [];
  if (extname(filePath).toLowerCase() === ".srt" || /^\d+\r?\n\d\d:\d\d:\d\d/.test(raw)) {
    const words = [];
    for (const block of raw.split(/\r?\n\r?\n+/)) {
      const lines = block.trim().split(/\r?\n/);
      const timeLine = lines.find((l) => l.includes("-->"));
      if (!timeLine) continue;
      const [aStr, bStr] = timeLine.split("-->");
      const a = parseSrtTime(aStr);
      const b = parseSrtTime(bStr);
      const text = lines.slice(lines.indexOf(timeLine) + 1).join(" ").replace(/<[^>]+>/g, "").trim();
      const tokens = text.split(/\s+/).filter(Boolean);
      if (!tokens.length) continue;
      const step = (b - a) / tokens.length;
      tokens.forEach((w, i) => {
        words.push({ w, a: round3(a + i * step), b: round3(a + (i + 1) * step) });
      });
    }
    return words;
  }
  const parsed = JSON.parse(raw);
  const out = [];
  function walk(node) {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (!node || typeof node !== "object") return;
    const text = node.w ?? node.word ?? node.text;
    const start = node.a ?? node.start ?? node.start_time;
    const end = node.b ?? node.end ?? node.end_time;
    if (typeof text === "string" && start != null && end != null && !Array.isArray(node.words)) {
      const clean = text.trim();
      if (clean && (node.type == null || node.type === "word")) {
        out.push({ w: clean, a: round3(Number(start)), b: round3(Number(end)) });
      }
      return;
    }
    for (const v of Object.values(node)) {
      if (v && typeof v === "object") walk(v);
    }
  }
  walk(parsed);
  return out.sort((x, y) => x.a - y.a);
}

export function groupSentences(words, { maxPause = 0.65 } = {}) {
  const sentences = [];
  let cur = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    cur.push(w);
    const next = words[i + 1];
    const endsPunct = /[.?!…]["'”’»)]*$/.test(w.w);
    const longGap = next && next.a - w.b > maxPause;
    if (!next || endsPunct || longGap) {
      sentences.push({
        index: sentences.length + 1,
        start: cur[0].a,
        end: cur[cur.length - 1].b,
        duration: round3(cur[cur.length - 1].b - cur[0].a),
        text: cur.map((x) => x.w).join(" "),
        words: cur,
      });
      cur = [];
    }
  }
  return sentences;
}

export function buildSegmentsFromWords(
  words,
  { lang = "en", noFillers = false, noPauses = false, maxPause = 0.55, keepSentences = null, pad = 0.08, duration = Infinity } = {}
) {
  const sentences = groupSentences(words, { maxPause: Math.max(maxPause, 0.6) });
  const keepSet = keepSentences && keepSentences.length ? new Set(keepSentences.map(Number)) : null;
  const selectedSentences = keepSet ? sentences.filter((s) => keepSet.has(s.index)) : sentences;
  const removedFillers = [];
  const keptWords = [];
  for (const s of selectedSentences) {
    for (const w of s.words) {
      if (noFillers && isFiller(w.w, lang)) {
        removedFillers.push(w);
      } else {
        keptWords.push(w);
      }
    }
  }
  if (!keptWords.length) {
    return { segments: [], sentences, keptWords: [], removedFillers };
  }
  const ranges = [];
  let cur = { start: Math.max(0, keptWords[0].a - pad), end: Math.min(duration, keptWords[0].b + pad) };
  for (let i = 1; i < keptWords.length; i++) {
    const prev = keptWords[i - 1];
    const w = keptWords[i];
    const gap = w.a - prev.b;
    const fillerBetween = removedFillers.some((f) => f.a >= prev.b - 0.02 && f.b <= w.a + 0.02);
    const shouldSplit = fillerBetween || (noPauses && gap > maxPause) || (keepSet && gap > maxPause);
    if (shouldSplit) {
      ranges.push(cur);
      cur = { start: Math.max(0, w.a - pad), end: Math.min(duration, w.b + pad) };
    } else {
      cur.end = Math.min(duration, Math.max(cur.end, w.b + pad));
    }
  }
  ranges.push(cur);
  return {
    segments: mergeRanges(ranges, 0.02),
    sentences,
    keptWords,
    removedFillers,
  };
}

export function remapWords(words, segments) {
  const mapped = [];
  let offset = 0;
  for (const seg of segments) {
    const segDur = seg.end - seg.start;
    for (const w of words) {
      if (seg.file && w.file && seg.file !== w.file) continue;
      const mid = (w.a + w.b) / 2;
      if (mid >= seg.start - 0.01 && mid <= seg.end + 0.01) {
        const a = Math.max(0, w.a - seg.start) + offset;
        const b = Math.min(segDur, Math.max(w.b - seg.start, w.a - seg.start + 0.04)) + offset;
        mapped.push({ w: w.w, a: round3(a), b: round3(b) });
      }
    }
    offset += segDur;
  }
  return mapped;
}

export function parseSilences(stderr, duration, { pad = 0.08, minSpeech = 0.15 } = {}) {
  const silences = [];
  let curStart = null;
  for (const line of String(stderr || "").split(/\r?\n/)) {
    const s = /silence_start:\s*([0-9.]+)/.exec(line);
    if (s) curStart = Number(s[1]);
    const e = /silence_end:\s*([0-9.]+)/.exec(line);
    if (e) {
      const start = curStart == null ? 0 : curStart;
      const end = Number(e[1]);
      if (end > start) silences.push({ start, end });
      curStart = null;
    }
  }
  if (curStart != null && duration > curStart) {
    silences.push({ start: curStart, end: duration });
  }
  const cuts = silences
    .map((s) => ({ start: s.start + pad, end: s.end - pad }))
    .filter((c) => c.end > c.start + 0.04);
  return invertRanges(cuts, 0, duration).filter((seg) => seg.end - seg.start >= minSpeech);
}

export function runSilencedetect(inputPath, duration, { noiseDb = -32, minPause = 0.45, pad = 0.08 } = {}) {
  const res = spawnSync(
    resolveFfmpeg(),
    [
      "-hide_banner",
      "-i",
      inputPath,
      "-af",
      `silencedetect=noise=${noiseDb}dB:d=${minPause}`,
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
  );
  if (res.status !== 0) {
    throw new Error(`silencedetect failed: ${(res.stderr || "").slice(-300)}`);
  }
  return parseSilences(res.stderr || "", duration, { pad });
}

export function probeVideo(filePath) {
  const res = spawnSync(
    resolveFfprobe(),
    ["-v", "error", "-show_streams", "-show_format", "-of", "json", filePath],
    { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }
  );
  if (res.status !== 0) {
    throw new Error(`ffprobe failed on ${filePath}: ${(res.stderr || "").trim()}`);
  }
  const data = JSON.parse(res.stdout);
  const v = (data.streams || []).find((s) => s.codec_type === "video");
  const a = (data.streams || []).find((s) => s.codec_type === "audio");
  if (!v) throw new Error(`No video stream found in ${filePath}`);
  const sideData = v.side_data_list || [];
  const rotated = sideData.some((d) => Math.abs(Number(d.rotation || 0)) % 180 === 90);
  const width = rotated ? Number(v.height) : Number(v.width);
  const height = rotated ? Number(v.width) : Number(v.height);
  const [num, den] = String(v.avg_frame_rate || "30/1").split("/").map(Number);
  const fps = den ? num / den : num || 30;
  const duration = Number(data.format?.duration || v.duration || 0);
  const hdr = ["arib-std-b67", "smpte2084"].includes(v.color_transfer);
  return {
    width,
    height,
    fps: Math.round(fps * 100) / 100,
    duration: round3(duration),
    hasAudio: Boolean(a),
    hdr,
    colorSpace: v.color_space || "",
    sizeBytes: statSync(filePath).size,
  };
}

export function formatAssTime(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const sec = Math.floor(rem);
  const cs = Math.min(99, Math.round((rem - sec) * 100));
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function escapeAssText(text) {
  return String(text || "").replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}").replace(/\r?\n/g, "\\N");
}

export function generateAssCaptions(
  words,
  { width = 1080, height = 1920, maxWordsPerChunk = 4, title = "", titleDuration = 3.0 } = {}
) {
  const fontSize = Math.max(36, Math.round(Math.min(width, height) * 0.058));
  const titleSize = Math.max(44, Math.round(Math.min(width, height) * 0.07));
  const marginV = height > width ? Math.round(height * 0.17) : Math.round(height * 0.09);
  const marginH = Math.round(width * 0.08);
  const lines = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Cap,DejaVu Sans,${fontSize},&H00FFFFFF,&H0000D7FF,&H00121212,&H90000000,-1,0,0,0,100,100,0,0,3,6,0,2,${marginH},${marginH},${marginV},1`,
    `Style: Title,DejaVu Sans,${titleSize},&H00FFFFFF,&H00FFFFFF,&H00121212,&HA0000000,-1,0,0,0,100,100,0,0,3,10,0,8,${marginH},${marginH},${Math.round(height * 0.12)},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  if (title) {
    lines.push(
      `Dialogue: 1,${formatAssTime(0.1)},${formatAssTime(titleDuration)},Title,,0,0,0,,${escapeAssText(title)}`
    );
  }
  const chunks = [];
  let cur = [];
  for (let i = 0; i < words.length; i++) {
    cur.push(words[i]);
    const next = words[i + 1];
    const punct = /[.?!…]$/.test(words[i].w);
    const pause = next && next.a - words[i].b > 0.55;
    if (!next || cur.length >= maxWordsPerChunk || punct || pause) {
      chunks.push(cur);
      cur = [];
    }
  }
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const start = chunk[i].a;
      const end = i + 1 < chunk.length ? Math.max(chunk[i].b, chunk[i + 1].a) : chunk[i].b;
      if (end <= start + 0.01) continue;
      const body = chunk
        .map((w, idx) =>
          idx === i ? `{\\c&H004CE6FF&}${escapeAssText(w.w)}{\\c&H00FFFFFF&}` : escapeAssText(w.w)
        )
        .join(" ");
      lines.push(`Dialogue: 0,${formatAssTime(start)},${formatAssTime(end)},Cap,,0,0,0,,${body}`);
    }
  }
  return lines.join("\n") + "\n";
}

function escapeFilterPath(filePath) {
  return String(filePath).replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

export function resolveTargetSize(aspect, srcWidth, srcHeight) {
  if (!aspect) return { width: srcWidth - (srcWidth % 2), height: srcHeight - (srcHeight % 2) };
  const dims = ASPECT_SIZES.get(aspect);
  if (!dims) throw new Error(`Unsupported aspect ratio "${aspect}". Use: 9:16, 16:9, 1:1, 4:5`);
  return { width: dims[0], height: dims[1] };
}

export function buildDynamicCoordExpr(keyframes, axis = "x") {
  if (!Array.isArray(keyframes) || !keyframes.length) return axis === "x" ? "(iw-ow)/2" : "(ih-oh)/2";
  const dim = axis === "x" ? "iw" : "ih";
  const outDim = axis === "x" ? "ow" : "oh";
  if (keyframes.length === 1) {
    const v = Number(keyframes[0][axis] ?? 0.5).toFixed(4);
    return `max(0,min(${dim}-${outDim},${dim}*${v}-${outDim}/2))`;
  }
  const parts = [];
  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    const t0 = Number(a.t).toFixed(3);
    const t1 = Number(b.t).toFixed(3);
    const v0 = Number(a[axis] ?? 0.5);
    const v1 = Number(b[axis] ?? 0.5);
    const dt = Math.max(0.001, Number(b.t) - Number(a.t)).toFixed(3);
    const dv = (v1 - v0).toFixed(4);
    const cond = i === 0 ? `lt(t,${t1})` : `between(t,${t0},${t1})`;
    parts.push(`${cond}*(${v0.toFixed(4)}+(${dv})*(t-${t0})/${dt})`);
  }
  const last = keyframes[keyframes.length - 1];
  parts.push(`gte(t,${Number(last.t).toFixed(3)})*${Number(last[axis] ?? 0.5).toFixed(4)}`);
  const ratio = parts.join("+");
  return `max(0,min(${dim}-${outDim},${dim}*(${ratio})-${outDim}/2))`;
}

export function trackSubject(inputPath) {
  const script = fileURLToPath(new URL("../video/face_track.py", import.meta.url));
  const python = process.env.PYTHON || "python3";
  const res = spawnSync(python, ["-B", script, inputPath], {
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, FFMPEG: resolveFfmpeg(), FFPROBE: resolveFfprobe() },
  });
  if (res.status !== 0 || !res.stdout) return null;
  try {
    const parsed = JSON.parse(res.stdout);
    return Array.isArray(parsed.keyframes) && parsed.keyframes.length ? parsed : null;
  } catch {
    return null;
  }
}

function buildFramingFilter(srcW, srcH, targetW, targetH, { fit = "crop", focus = "center", focusTrack = null } = {}) {
  if (srcW === targetW && srcH === targetH) return `scale=${targetW}:${targetH},setsar=1`;
  if (fit === "bars") {
    return `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:color=#0e0e10,setsar=1`;
  }
  if (fit === "blur") {
    // Handled as a split filter in graph builder
    return null;
  }
  // Default: crop with focus (or dynamic face-tracking keyframes)
  const scaleExpr = `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase:flags=lanczos`;
  let xExpr = "(iw-ow)/2";
  let yExpr = "(ih-oh)/2";
  if (focusTrack && focusTrack.length) {
    xExpr = `'${buildDynamicCoordExpr(focusTrack, "x")}'`;
    yExpr = `'${buildDynamicCoordExpr(focusTrack, "y")}'`;
  } else if (focus === "left") xExpr = "0";
  else if (focus === "right") xExpr = "iw-ow";
  else if (focus === "top") yExpr = "0";
  else if (focus === "bottom") yExpr = "ih-oh";
  else if (focus && focus.includes(",")) {
    const [fx, fy] = focus.split(",").map(Number);
    if (Number.isFinite(fx) && Number.isFinite(fy)) {
      const rx = fx <= 1 ? fx : fx / Math.max(1, srcW);
      const ry = fy <= 1 ? fy : fy / Math.max(1, srcH);
      xExpr = `'max(0,min(iw-ow,iw*${rx.toFixed(4)}-ow/2))'`;
      yExpr = `'max(0,min(ih-oh,ih*${ry.toFixed(4)}-oh/2))'`;
    }
  }
  return `${scaleExpr},crop=${targetW}:${targetH}:${xExpr}:${yExpr},setsar=1`;
}

export function parseBrollSpecs(specs) {
  const list = Array.isArray(specs) ? specs : specs ? [specs] : [];
  return list
    .map((raw) => String(raw || "").trim())
    .filter(Boolean)
    .map((raw) => {
      const at = raw.lastIndexOf("@");
      if (at <= 0) throw new Error(`Invalid --broll "${raw}" (expected file@start-end, e.g. demo.mp4@4-8)`);
      const file = resolve(raw.slice(0, at));
      if (!existsSync(file)) throw new Error(`B-roll file not found: ${file}`);
      const range = raw.slice(at + 1);
      const dash = range.indexOf("-");
      if (dash <= 0) throw new Error(`Invalid --broll time range "${range}" (expected start-end)`);
      const start = parseTime(range.slice(0, dash));
      const end = parseTime(range.slice(dash + 1));
      if (end <= start + 0.05) throw new Error(`B-roll end must be after start: "${raw}"`);
      const isImage = /\.(jpe?g|png|webp)$/i.test(file);
      return { file, start, end, isImage };
    });
}

export function buildQuickEditArgs({
  inputs,
  segments,
  outPath,
  width,
  height,
  fps,
  hasAudio = true,
  fit = "crop",
  focus = "center",
  color = {},
  lutPath = null,
  clean = false,
  lufs = -14,
  musicPath = null,
  musicLevel = 0.16,
  brolls = [],
  subtitlesPath = null,
  crf = 19,
  preset = "medium",
}) {
  if (!segments.length) throw new Error("No segments to render");
  const args = ["-hide_banner", "-loglevel", "error", "-y"];
  for (const inp of inputs) args.push("-i", inp.file);
  const musicIndex = musicPath ? inputs.length : -1;
  if (musicPath) args.push("-stream_loop", "-1", "-i", musicPath);
  const brollIndices = [];
  for (const b of brolls) {
    const idx = inputs.length + (musicPath ? 1 : 0) + brollIndices.length;
    if (b.isImage) args.push("-loop", "1", "-t", (b.end - b.start).toFixed(3), "-i", b.file);
    else args.push("-i", b.file);
    brollIndices.push({ ...b, inputIndex: idx });
  }

  const filters = [];
  const concatInputs = [];
  segments.forEach((seg, idx) => {
    const inpIdx = seg.inputIndex ?? 0;
    const info = inputs[inpIdx];
    const vParts = [`trim=start=${seg.start.toFixed(4)}:end=${seg.end.toFixed(4)}`, "setpts=PTS-STARTPTS"];
    if (info.hdr) {
      vParts.push("zscale=t=linear:npl=203,format=gbrpf32le,tonemap=mobius:desat=0,zscale=p=bt709:t=bt709:m=bt709:r=tv,format=yuv420p");
    }
    if (fit === "blur" && (info.width !== width || info.height !== height)) {
      filters.push(`[${inpIdx}:v]${vParts.join(",")},fps=${fps},split=2[bsrc${idx}][fsrc${idx}]`);
      filters.push(
        `[bsrc${idx}]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=24:4,setsar=1[bg${idx}]`
      );
      filters.push(`[fsrc${idx}]scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos,setsar=1[fg${idx}]`);
      filters.push(`[bg${idx}][fg${idx}]overlay=(W-w)/2:(H-h)/2[v${idx}]`);
    } else {
      const frame = buildFramingFilter(info.width, info.height, width, height, { fit, focus, focusTrack: info.focusTrack });
      vParts.push(`fps=${fps}`, frame);
      filters.push(`[${inpIdx}:v]${vParts.join(",")}[v${idx}]`);
    }
    if (hasAudio) {
      filters.push(
        `[${inpIdx}:a]atrim=start=${seg.start.toFixed(4)}:end=${seg.end.toFixed(4)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo[a${idx}]`
      );
      concatInputs.push(`[v${idx}][a${idx}]`);
    } else {
      concatInputs.push(`[v${idx}]`);
    }
  });

  if (segments.length === 1) {
    filters.push(`[v0]null[vcat]`);
    if (hasAudio) filters.push(`[a0]anull[acat]`);
  } else if (hasAudio) {
    filters.push(`${concatInputs.join("")}concat=n=${segments.length}:v=1:a=1[vcat][acat]`);
  } else {
    filters.push(`${concatInputs.join("")}concat=n=${segments.length}:v=1:a=0[vcat]`);
  }

  let vStream = "[vcat]";
  brollIndices.forEach((b, idx) => {
    const dur = (b.end - b.start).toFixed(3);
    const label = `[br${idx}]`;
    const next = `[vbr${idx}]`;
    filters.push(
      `[${b.inputIndex}:v]trim=0:${dur},setpts=PTS-STARTPTS+${b.start.toFixed(3)}/TB,fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height},setsar=1${label}`
    );
    filters.push(
      `${vStream}${label}overlay=0:0:enable='between(t,${b.start.toFixed(3)},${b.end.toFixed(3)})':eof_action=pass${next}`
    );
    vStream = next;
  });

  const vPost = [];
  if (lutPath) {
    vPost.push(`lut3d=file='${escapeFilterPath(lutPath)}'`);
  }
  if (color.auto) {
    vPost.push("eq=contrast=1.06:saturation=1.08:brightness=0.02");
  } else if (color.brightness != null || color.contrast != null || color.saturation != null) {
    const b = color.brightness ?? 0;
    const c = color.contrast ?? 1;
    const s = color.saturation ?? 1;
    vPost.push(`eq=brightness=${b}:contrast=${c}:saturation=${s}`);
  }
  if (subtitlesPath) {
    vPost.push(`subtitles='${escapeFilterPath(subtitlesPath)}'`);
  }
  vPost.push("format=yuv420p");
  filters.push(`${vStream}${vPost.join(",")}[vout]`);

  let audioMap = null;
  if (hasAudio) {
    const aPost = [];
    if (clean) {
      aPost.push("highpass=f=80", "afftdn=nf=-25", "acompressor=threshold=-20dB:ratio=2.5:attack=10:release=120");
    }
    if (musicPath && musicIndex >= 0) {
      const totalDur = segments.reduce((sum, s) => sum + (s.end - s.start), 0);
      const voiceChain = aPost.length ? `${aPost.join(",")},asplit=2[vmain][vsc]` : "asplit=2[vmain][vsc]";
      filters.push(`[acat]${voiceChain}`);
      filters.push(
        `[${musicIndex}:a]atrim=0:${totalDur.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=${musicLevel},afade=t=out:st=${Math.max(0, totalDur - 1.2).toFixed(3)}:d=1.2[mus]`
      );
      filters.push(`[mus][vsc]sidechaincompress=threshold=0.03:ratio=4:attack=30:release=250[musduck]`);
      const mixNorm = lufs != null ? `,loudnorm=I=${lufs}:TP=-1.5:LRA=11` : "";
      filters.push(`[vmain][musduck]amix=inputs=2:duration=first:dropout_transition=0:normalize=0${mixNorm}[aout]`);
    } else {
      if (lufs != null) aPost.push(`loudnorm=I=${lufs}:TP=-1.5:LRA=11`);
      filters.push(`[acat]${aPost.length ? aPost.join(",") : "anull"}[aout]`);
    }
    audioMap = "[aout]";
  }

  args.push("-filter_complex", filters.join(";"), "-map", "[vout]");
  if (audioMap) args.push("-map", audioMap, "-c:a", "aac", "-b:a", "192k", "-ar", "48000");
  else args.push("-an");

  args.push(
    "-c:v",
    "libx264",
    "-preset",
    preset,
    "-crf",
    String(crf),
    "-pix_fmt",
    "yuv420p",
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-color_range",
    "tv",
    "-movflags",
    "+faststart",
    outPath
  );
  return args;
}

export function measureLoudness(filePath) {
  const res = spawnSync(
    resolveFfmpeg(),
    ["-hide_banner", "-i", filePath, "-af", "ebur128=peak=true", "-f", "null", "-"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
  );
  const text = res.stderr || "";
  const iMatch = [...text.matchAll(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/g)].pop();
  const tpMatch = [...text.matchAll(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/g)].pop();
  return {
    lufs: iMatch ? Number(iMatch[1]) : null,
    truePeak: tpMatch ? Number(tpMatch[1]) : null,
  };
}

export function verifyOutput(outPath, { targetLufs = -14, maxSeconds = 0, maxMb = 0, expectAudio = true } = {}) {
  const info = probeVideo(outPath);
  const loudness = info.hasAudio ? measureLoudness(outPath) : { lufs: null, truePeak: null };
  const mb = Math.round((info.sizeBytes / 1e6) * 100) / 100;
  const checks = [
    { name: "video", ok: info.width > 0 && info.height > 0 && info.duration > 0.05, detail: `${info.width}x${info.height}, ${info.duration}s, ${info.fps} fps` },
    { name: "audio", ok: !expectAudio || info.hasAudio, detail: info.hasAudio ? "present" : "missing" },
  ];
  if (expectAudio && loudness.lufs != null && targetLufs != null) {
    checks.push({
      name: "loudness",
      ok: Math.abs(loudness.lufs - targetLufs) <= 3.5,
      detail: `${loudness.lufs} LUFS (target ${targetLufs})${loudness.truePeak != null ? `, peak ${loudness.truePeak} dBTP` : ""}`,
    });
  }
  if (maxSeconds > 0) {
    checks.push({ name: "duration", ok: info.duration <= maxSeconds + 0.5, detail: `${info.duration}s / max ${maxSeconds}s` });
  }
  if (maxMb > 0) {
    checks.push({ name: "size", ok: mb <= maxMb, detail: `${mb} MB / max ${maxMb} MB` });
  }
  return {
    ok: checks.every((c) => c.ok),
    info,
    loudness,
    mb,
    checks,
  };
}

export function writeReportImage(inPath, outPath, reportPath) {
  const ff = resolveFfmpeg();
  const res = spawnSync(
    ff,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      inPath,
      "-i",
      outPath,
      "-filter_complex",
      "[0:v]fps=1,scale=360:360:force_original_aspect_ratio=decrease,pad=360:360:(ow-iw)/2:(oh-ih)/2:color=#161618,tile=3x1[top];" +
        "[1:v]fps=1,scale=360:360:force_original_aspect_ratio=decrease,pad=360:360:(ow-iw)/2:(oh-ih)/2:color=#161618,tile=3x1[bot];" +
        "[top][bot]vstack=inputs=2[out]",
      "-map",
      "[out]",
      "-frames:v",
      "1",
      reportPath,
    ],
    { encoding: "utf8" }
  );
  return res.status === 0 && existsSync(reportPath);
}

export function quickEdit(options) {
  const inputPath = resolve(options.input);
  if (!existsSync(inputPath)) throw new Error(`Input file not found: ${inputPath}`);
  const presetCfg = options.for ? PLATFORM_PRESETS[options.for] : null;
  if (options.for && !presetCfg) {
    throw new Error(`Unknown preset "${options.for}". Use: ${Object.keys(PLATFORM_PRESETS).join(", ")}`);
  }
  const info = probeVideo(inputPath);
  const from = options.from != null ? parseTime(options.from) : 0;
  const to = options.to != null ? Math.min(info.duration, parseTime(options.to)) : info.duration;
  const lang = options.lang || "en";
  const words = options.transcript ? loadWords(resolve(options.transcript)) : [];
  const keepSentences = options.keep
    ? String(options.keep)
        .split(",")
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
    : null;

  let segments = [{ start: from, end: to }];
  let sentences = [];
  let removedFillers = [];
  let activeWords = words;

  if (words.length) {
    const built = buildSegmentsFromWords(words, {
      lang,
      noFillers: Boolean(options.noFillers),
      noPauses: Boolean(options.noPauses),
      maxPause: options.maxPause ?? 0.55,
      keepSentences,
      duration: info.duration,
    });
    sentences = built.sentences;
    removedFillers = built.removedFillers;
    activeWords = built.keptWords;
    if (options.sentencesOnly) {
      return { mode: "sentences", sentences, duration: info.duration };
    }
    if (options.noFillers || options.noPauses || keepSentences) {
      segments = intersectRanges(segments, built.segments);
    }
  } else if (options.noPauses && info.hasAudio) {
    const speech = runSilencedetect(inputPath, info.duration, {
      noiseDb: options.noiseDb ?? -32,
      minPause: options.maxPause ?? 0.45,
    });
    if (speech.length) segments = intersectRanges(segments, speech);
  }

  if (options.only) segments = intersectRanges(segments, parseRanges(options.only));
  if (options.cut) segments = intersectRanges(segments, invertRanges(parseRanges(options.cut), 0, info.duration));

  const plannedDuration = round3(segments.reduce((s, r) => s + (r.end - r.start), 0));
  const maxSeconds = options.maxSeconds ?? presetCfg?.maxSeconds ?? 0;
  if (maxSeconds > 0 && sentences.length && !keepSentences && plannedDuration > maxSeconds && !options.force) {
    return {
      mode: "choose",
      plannedDuration,
      maxSeconds,
      sentences,
    };
  }
  if (!segments.length) throw new Error("All content was cut out; nothing left to render.");

  const aspect = options.aspect || presetCfg?.aspect || null;
  const { width, height } = resolveTargetSize(aspect, info.width, info.height);
  const fps = options.fps || Math.min(60, Math.max(24, Math.round(info.fps)));
  const lufs = options.lufs !== undefined ? options.lufs : presetCfg?.lufs ?? -14;
  const outPath = resolve(options.out || inputPath.replace(/(\.[^.]+)$/, "_edited.mp4"));

  const workDir = mkdtempSync(join(tmpdir(), "postweft-qedit-"));
  try {
    let subtitlesPath = null;
    if (options.captions === "auto" || options.title || (options.captions && options.captions.endsWith(".json"))) {
      const captionWords = options.captions && options.captions !== "auto" && options.captions.endsWith(".json")
        ? loadWords(resolve(options.captions))
        : activeWords;
      const mapped = remapWords(captionWords, segments);
      if (mapped.length || options.title) {
        subtitlesPath = join(workDir, "captions.ass");
        writeFileSync(
          subtitlesPath,
          generateAssCaptions(mapped, { width, height, title: options.title || "" }),
          "utf8"
        );
      }
    } else if (options.captions && existsSync(resolve(options.captions))) {
      subtitlesPath = resolve(options.captions);
    }

    let tracking = null;
    if (options.focus === "auto" && (options.fit || "crop") === "crop" && (info.width !== width || info.height !== height)) {
      tracking = trackSubject(inputPath);
    }

    let lutPath = null;
    if (options.lut) {
      lutPath = resolve(options.lut);
      if (!existsSync(lutPath)) throw new Error(`LUT file not found: ${lutPath}`);
    }

    const args = buildQuickEditArgs({
      inputs: [{ file: inputPath, ...info, focusTrack: tracking?.keyframes || null }],
      segments: segments.map((s) => ({ ...s, inputIndex: 0 })),
      outPath,
      width,
      height,
      fps,
      hasAudio: info.hasAudio,
      fit: options.fit || "crop",
      focus: options.focus || "center",
      color: {
        auto: Boolean(options.colorAuto),
        brightness: options.brightness,
        contrast: options.contrast,
        saturation: options.saturation,
      },
      lutPath,
      clean: Boolean(options.clean),
      lufs,
      musicPath: options.music ? resolve(options.music) : null,
      musicLevel: options.musicLevel ?? 0.16,
      brolls: parseBrollSpecs(options.broll),
      subtitlesPath,
      crf: options.crf ?? 19,
      preset: options.preset || "medium",
    });

    const ff = spawnSync(resolveFfmpeg(), args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    if (ff.status !== 0) {
      throw new Error(`FFmpeg render failed: ${(ff.stderr || "").slice(-500)}`);
    }

    const verify = verifyOutput(outPath, {
      targetLufs: lufs,
      maxSeconds,
      maxMb: options.maxMb ?? 0,
      expectAudio: info.hasAudio,
    });
    let reportPath = null;
    if (options.report !== false) {
      const candidate = outPath.replace(/(\.[^.]+)$/, "-report.png");
      if (writeReportImage(inputPath, outPath, candidate)) reportPath = candidate;
    }

    return {
      mode: "rendered",
      input: inputPath,
      output: outPath,
      report: reportPath,
      originalDuration: info.duration,
      outputDuration: verify.info.duration,
      removedSeconds: round3(Math.max(0, info.duration - verify.info.duration)),
      removedFillers: removedFillers.length,
      segments,
      verify,
    };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

export { PLATFORM_PRESETS, ASPECT_SIZES };
