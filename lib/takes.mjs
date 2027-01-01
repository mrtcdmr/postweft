// Multi-take comparison, edit-decision-list (EDL) planning, and single-pass assembly.
// Lets creators or agents compare repeated readings across camera takes without opening each video,
// pick the best reading per line, and render the assembled cut in one FFmpeg pass.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";
import {
  buildQuickEditArgs,
  generateAssCaptions,
  groupSentences,
  isFiller,
  loadWords,
  normalizeWord,
  parseTime,
  PLATFORM_PRESETS,
  probeVideo,
  remapWords,
  resolveFfmpeg,
  resolveTargetSize,
  verifyOutput,
  writeReportImage,
} from "./quick-edit.mjs";

const VIDEO_EXTS = new Set([".mp4", ".mov", ".mkv", ".webm", ".m4v"]);

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function tokenSet(text, lang = "en") {
  const set = new Set();
  for (const raw of String(text || "").split(/\s+/)) {
    const clean = normalizeWord(raw, lang);
    if (clean && !isFiller(clean, lang)) set.add(clean);
  }
  return set;
}

export function sentenceSimilarity(a, b, lang = "en") {
  const sa = tokenSet(a, lang);
  const sb = tokenSet(b, lang);
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  const union = sa.size + sb.size - inter;
  return union ? inter / union : 0;
}

export function findTranscriptFor(videoPath) {
  const ext = extname(videoPath);
  const stem = videoPath.slice(0, -ext.length);
  for (const suffix of [".words.json", ".json", ".srt"]) {
    if (existsSync(stem + suffix)) return stem + suffix;
  }
  return null;
}

export function scanTakes(dir, { lang = "en", maxPause = 0.65, probe = true } = {}) {
  const root = resolve(dir);
  if (!existsSync(root)) throw new Error(`Directory not found: ${root}`);
  const files = readdirSync(root)
    .filter((f) => VIDEO_EXTS.has(extname(f).toLowerCase()))
    .sort();
  const takes = files.map((file) => {
    const full = join(root, file);
    const name = basename(file, extname(file));
    const transcript = findTranscriptFor(full);
    const words = transcript ? loadWords(transcript) : [];
    const sentences = words.length ? groupSentences(words, { maxPause }) : [];
    const info = probe ? probeVideo(full) : null;
    return { name, file: full, transcript, words, sentences, info };
  });
  return {
    directory: root,
    lang,
    takes,
    groups: groupReadings(takes, { lang }),
  };
}

export function groupReadings(takes, { lang = "en", threshold = 0.45 } = {}) {
  const groups = [];
  for (const take of takes) {
    for (const s of take.sentences) {
      let best = null;
      let bestScore = 0;
      for (const g of groups) {
        const score = sentenceSimilarity(g.text, s.text, lang);
        if (score >= threshold && score > bestScore) {
          best = g;
          bestScore = score;
        }
      }
      const entry = {
        ref: `${take.name}:${s.index}`,
        take: take.name,
        file: take.file,
        sentenceIndex: s.index,
        start: s.start,
        end: s.end,
        duration: s.duration,
        text: s.text,
        similarity: best ? round3(bestScore) : 1,
      };
      if (best) {
        best.readings.push(entry);
      } else {
        groups.push({
          group: groups.length + 1,
          text: s.text,
          readings: [entry],
        });
      }
    }
  }
  return groups;
}

export function buildEdl(scan, picksSpec, { pad = 0.08, noFillers = false } = {}) {
  const lang = scan.lang || "en";
  const byName = new Map(scan.takes.map((t) => [t.name, t]));
  const items = Array.isArray(picksSpec)
    ? picksSpec
    : String(picksSpec || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  if (!items.length) throw new Error("Provide at least one pick (e.g. take1:1,take2:2 or take1@0:02-0:06)");

  const clips = [];
  const warnings = [];
  for (const item of items) {
    const rangeMatch = /^([^@:]+)@([^-]+)-(.+)$/.exec(item);
    const sentMatch = /^([^:]+):(\d+)$/.exec(item);
    if (rangeMatch) {
      const [, takeName, aStr, bStr] = rangeMatch;
      const take = byName.get(takeName);
      if (!take) throw new Error(`Unknown take "${takeName}". Available: ${[...byName.keys()].join(", ")}`);
      const start = parseTime(aStr);
      const maxDur = take.info?.duration ?? Infinity;
      const end = Math.min(maxDur, parseTime(bStr));
      if (end <= start + 0.02) throw new Error(`Invalid range in pick "${item}"`);
      const words = take.words
        .filter((w) => (w.a + w.b) / 2 >= start && (w.a + w.b) / 2 <= end && (!noFillers || !isFiller(w.w, lang)))
        .map((w) => ({ ...w, file: take.file }));
      clips.push({
        ref: item,
        take: take.name,
        file: take.file,
        start: round3(start),
        end: round3(end),
        duration: round3(end - start),
        text: words.map((w) => w.w).join(" "),
        words,
      });
    } else if (sentMatch) {
      const [, takeName, idxStr] = sentMatch;
      const take = byName.get(takeName);
      if (!take) throw new Error(`Unknown take "${takeName}". Available: ${[...byName.keys()].join(", ")}`);
      const idx = Number(idxStr);
      const sent = take.sentences.find((s) => s.index === idx);
      if (!sent) throw new Error(`Take "${takeName}" has no sentence #${idx} (has ${take.sentences.length})`);
      const maxDur = take.info?.duration ?? Infinity;
      const start = round3(Math.max(0, sent.start - pad));
      const end = round3(Math.min(maxDur, sent.end + pad));
      const words = sent.words
        .filter((w) => !noFillers || !isFiller(w.w, lang))
        .map((w) => ({ ...w, file: take.file }));
      if (end - start < 0.4) warnings.push(`${item} is very short (${(end - start).toFixed(2)} s)`);
      clips.push({
        ref: item,
        take: take.name,
        file: take.file,
        start,
        end,
        duration: round3(end - start),
        text: sent.text,
        words,
      });
    } else {
      throw new Error(`Invalid pick "${item}". Use takeName:sentenceNumber or takeName@start-end`);
    }
  }

  return {
    version: 1,
    lang,
    totalDuration: round3(clips.reduce((s, c) => s + c.duration, 0)),
    warnings,
    clips,
  };
}

export function renderEdl(edlOrPath, options = {}) {
  const edl = typeof edlOrPath === "string" ? JSON.parse(readFileSync(resolve(edlOrPath), "utf8")) : edlOrPath;
  if (!edl?.clips?.length) throw new Error("EDL has no clips to render.");
  const presetCfg = options.for ? PLATFORM_PRESETS[options.for] : null;
  if (options.for && !presetCfg) {
    throw new Error(`Unknown preset "${options.for}". Use: ${Object.keys(PLATFORM_PRESETS).join(", ")}`);
  }

  const inputIndexByFile = new Map();
  const inputs = [];
  for (const c of edl.clips) {
    const abs = resolve(c.file);
    if (!inputIndexByFile.has(abs)) {
      inputIndexByFile.set(abs, inputs.length);
      inputs.push({ file: abs, ...probeVideo(abs) });
    }
  }

  const first = inputs[0];
  const aspect = options.aspect || presetCfg?.aspect || null;
  const { width, height } = resolveTargetSize(aspect, first.width, first.height);
  const fps = options.fps || Math.min(60, Math.max(24, Math.round(first.fps)));
  const hasAudio = inputs.every((i) => i.hasAudio);
  const lufs = options.lufs !== undefined ? options.lufs : presetCfg?.lufs ?? -14;
  const outPath = resolve(options.out || "assembled.mp4");

  const segments = edl.clips.map((c) => ({
    file: resolve(c.file),
    inputIndex: inputIndexByFile.get(resolve(c.file)),
    start: c.start,
    end: c.end,
  }));

  const workDir = mkdtempSync(join(tmpdir(), "postweft-takes-"));
  try {
    let subtitlesPath = null;
    if (options.captions === "auto" || options.title) {
      const allWords = edl.clips.flatMap((c) => (c.words || []).map((w) => ({ ...w, file: resolve(c.file) })));
      const mapped = remapWords(allWords, segments);
      if (mapped.length || options.title) {
        subtitlesPath = join(workDir, "captions.ass");
        writeFileSync(
          subtitlesPath,
          generateAssCaptions(mapped, { width, height, title: options.title || "" }),
          "utf8"
        );
      }
    }

    const args = buildQuickEditArgs({
      inputs,
      segments,
      outPath,
      width,
      height,
      fps,
      hasAudio,
      fit: options.fit || "crop",
      focus: options.focus || "center",
      color: { auto: Boolean(options.colorAuto) },
      clean: Boolean(options.clean),
      lufs,
      musicPath: options.music ? resolve(options.music) : null,
      musicLevel: options.musicLevel ?? 0.16,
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
      maxSeconds: options.maxSeconds ?? presetCfg?.maxSeconds ?? 0,
      maxMb: options.maxMb ?? 0,
      expectAudio: hasAudio,
    });
    let reportPath = null;
    if (options.report !== false) {
      const candidate = outPath.replace(/(\.[^.]+)$/, "-report.png");
      if (writeReportImage(first.file, outPath, candidate)) reportPath = candidate;
    }

    return {
      output: outPath,
      report: reportPath,
      clips: edl.clips.length,
      outputDuration: verify.info.duration,
      verify,
    };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}
