#!/usr/bin/env node
// Find the top N self-contained short clips from a long video transcript, and optionally render them.
//   node bin/highlights.mjs --transcript talk.words.json [--lang tr] [--count 3] [--min 15] [--max 55]
//   node bin/highlights.mjs talk.mp4 --transcript talk.words.json --render --out-dir work/clips --for reels
import { parseArgs } from "node:util";
import { extractHighlights } from "../lib/highlights.mjs";

const HELP = `Usage: node bin/highlights.mjs [video.mp4] --transcript <words.json|subs.srt> [options]

  --transcript FILE     Word-timed JSON or SRT transcript (required)
  --lang CODE           Language code for hook/filler scoring (default: en; supports tr, en)
  --count N             Number of highlight clips to find (default: 3)
  --min SEC             Minimum clip length in seconds (default: 15)
  --max SEC             Maximum clip length in seconds (default: 55)
  --render              Render each highlight as a vertical short using quick-edit
  --out-dir DIR         Output folder when --render is set
  --for PRESET          Platform preset for rendering (default: reels)
  --focus POS           Framing focus when rendering (default: auto)
  --no-pauses           Remove pauses inside each rendered clip
  --no-fillers          Remove filler words inside each rendered clip
  --json                Output JSON
`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h" },
    transcript: { type: "string" },
    lang: { type: "string" },
    count: { type: "string" },
    min: { type: "string" },
    max: { type: "string" },
    render: { type: "boolean" },
    "out-dir": { type: "string" },
    for: { type: "string" },
    focus: { type: "string" },
    "no-pauses": { type: "boolean" },
    "no-fillers": { type: "boolean" },
    json: { type: "boolean" },
  },
});

if (opt.help || !opt.transcript) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 1);
}

try {
  const result = extractHighlights({
    video: positionals[0] || null,
    transcript: opt.transcript,
    lang: opt.lang || "en",
    count: opt.count ? Number(opt.count) : 3,
    minSeconds: opt.min ? Number(opt.min) : 15,
    maxSeconds: opt.max ? Number(opt.max) : 55,
    render: Boolean(opt.render),
    outDir: opt["out-dir"],
    preset: opt.for || "reels",
    focus: opt.focus || "auto",
    noPauses: Boolean(opt["no-pauses"]),
    noFillers: Boolean(opt["no-fillers"]),
  });
  if (opt.json) {
    console.log(JSON.stringify(result, null, 2));
    process.exit(0);
  }
  for (const c of result.clips) {
    console.log(`#${c.rank}  [${c.start.toFixed(1)}-${c.end.toFixed(1)} s, ${c.duration.toFixed(1)} s, score ${c.score}]  ${c.reasons.join(", ")}`);
    console.log(`    Hook: ${c.hook}`);
    if (c.output) console.log(`    File: ${c.output}${c.report ? ` (report: ${c.report})` : ""}`);
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
