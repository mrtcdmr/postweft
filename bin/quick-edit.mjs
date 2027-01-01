#!/usr/bin/env node
// Fast single-pass camera/speaker video editor.
//   node bin/quick-edit.mjs talk.mp4 -o out.mp4 --no-pauses --aspect 9:16 --clean --lufs -14
//   node bin/quick-edit.mjs talk.mp4 --transcript words.json --sentences
//   node bin/quick-edit.mjs talk.mp4 --transcript words.json --keep 1,3,4 --no-fillers --captions auto -o short.mp4
import { parseArgs } from "node:util";
import { quickEdit } from "../lib/quick-edit.mjs";

const HELP = `Usage: node bin/quick-edit.mjs <input.mp4> [options]

Cutting & pacing:
  --from TIME             Start time (e.g. 5 or 0:05)
  --to TIME               End time
  --only RANGES           Keep only these ranges (e.g. 0:05-0:12,0:20-0:30)
  --cut RANGES            Cut out these ranges (e.g. 12-15,22-24)
  --no-pauses             Remove silent pauses automatically
  --no-fillers            Remove filler words (requires --transcript)
  --max-pause SEC         Minimum pause length to cut (default: 0.45 / 0.55)
  --transcript FILE       Word-timed JSON or SRT transcript
  --lang CODE             Language for filler detection (default: en; supports tr, en, de, fr, es)
  --sentences             List numbered sentences and exit without rendering
  --keep LIST             Keep only these sentence numbers (e.g. 1,3,5)
  --max-seconds SEC       Target max duration (lists sentences if exceeded)
  --force                 Render even when over --max-seconds

Framing & look:
  --for PRESET            Platform preset: reels, tiktok, shorts, youtube, x, feed
  --aspect RATIO          Target aspect ratio: 9:16, 16:9, 1:1, 4:5
  --fit MODE              crop (default), blur, or bars
  --focus POS             center (default), auto (face/subject tracking), left, right, top, bottom, or x,y
  --color-auto            Gentle contrast/saturation boost
  --lut FILE              Apply a .cube / .3dl color LUT file
  --title TEXT            Opening title overlay (first 3 seconds)
  --broll FILE@A-B        Overlay B-roll video/photo between seconds A and B (repeatable)
  --captions SOURCE       "auto" (uses --transcript) or path to .srt/.ass/.json

Audio & output:
  --clean                 Reduce hum/noise and gently level the voice
  --lufs NUM              Target loudness in LUFS (default: -14; "none" to skip)
  --music FILE            Background music track (auto-ducked under speech)
  --music-level NUM       Music volume before ducking (default: 0.16)
  --max-mb NUM            Verify output stays under this size in MB
  --no-report             Skip generating the before/after PNG strip
  -o, --out FILE          Output MP4 path
  --json                  Print JSON result
`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h" },
    out: { type: "string", short: "o" },
    from: { type: "string" },
    to: { type: "string" },
    only: { type: "string" },
    cut: { type: "string" },
    "no-pauses": { type: "boolean" },
    "no-fillers": { type: "boolean" },
    "max-pause": { type: "string" },
    transcript: { type: "string" },
    lang: { type: "string" },
    sentences: { type: "boolean" },
    keep: { type: "string" },
    "max-seconds": { type: "string" },
    force: { type: "boolean" },
    for: { type: "string" },
    aspect: { type: "string" },
    fit: { type: "string" },
    focus: { type: "string" },
    "color-auto": { type: "boolean" },
    lut: { type: "string" },
    title: { type: "string" },
    broll: { type: "string", multiple: true },
    captions: { type: "string" },
    clean: { type: "boolean" },
    lufs: { type: "string" },
    music: { type: "string" },
    "music-level": { type: "string" },
    "max-mb": { type: "string" },
    "no-report": { type: "boolean" },
    json: { type: "boolean" },
  },
});

if (opt.help || !positionals.length) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 1);
}

try {
  const result = quickEdit({
    input: positionals[0],
    out: opt.out,
    from: opt.from,
    to: opt.to,
    only: opt.only,
    cut: opt.cut,
    noPauses: opt["no-pauses"],
    noFillers: opt["no-fillers"],
    maxPause: opt["max-pause"] ? Number(opt["max-pause"]) : undefined,
    transcript: opt.transcript,
    lang: opt.lang,
    sentencesOnly: opt.sentences,
    keep: opt.keep,
    maxSeconds: opt["max-seconds"] ? Number(opt["max-seconds"]) : undefined,
    force: opt.force,
    for: opt.for,
    aspect: opt.aspect,
    fit: opt.fit,
    focus: opt.focus,
    colorAuto: opt["color-auto"],
    lut: opt.lut,
    title: opt.title,
    broll: opt.broll,
    captions: opt.captions,
    clean: opt.clean,
    lufs: opt.lufs === "none" ? null : opt.lufs != null ? Number(opt.lufs) : undefined,
    music: opt.music,
    musicLevel: opt["music-level"] ? Number(opt["music-level"]) : undefined,
    maxMb: opt["max-mb"] ? Number(opt["max-mb"]) : undefined,
    report: !opt["no-report"],
  });

  if (opt.json) {
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.mode === "rendered" && !result.verify.ok ? 2 : 0);
  }

  if (result.mode === "sentences" || result.mode === "choose") {
    for (const s of result.sentences) {
      console.log(`${String(s.index).padStart(2)} (${s.duration.toFixed(1)} s) [${s.start.toFixed(2)}-${s.end.toFixed(2)}] ${s.text}`);
    }
    if (result.mode === "choose") {
      console.log(`\nPlanned length is ${result.plannedDuration.toFixed(1)} s (limit ${result.maxSeconds} s). Pick sentences with --keep NUMBERS.`);
    }
    process.exit(0);
  }

  const passed = result.verify.checks.filter((c) => c.ok).length;
  console.log(`${result.output}`);
  console.log(`${result.verify.info.width}x${result.verify.info.height}, ${result.outputDuration} s, ${result.verify.mb} MB (${passed}/${result.verify.checks.length} checks passed)`);
  if (result.removedSeconds > 0) {
    console.log(`cut ${result.removedSeconds} s from ${result.originalDuration} s (${result.segments.length} kept stretch${result.segments.length === 1 ? "" : "es"}${result.removedFillers ? `, ${result.removedFillers} fillers` : ""})`);
  }
  for (const c of result.verify.checks) {
    console.log(`  ${c.ok ? "ok" : "FAIL"}  ${c.name}: ${c.detail}`);
  }
  if (result.report) console.log(`before/after: ${result.report}`);
  process.exit(result.verify.ok ? 0 : 2);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
