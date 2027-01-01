#!/usr/bin/env node
// Automatically pick the sharpest, cleanest cover frame from a video and save a candidate contact sheet.
//   node bin/pick-cover.mjs talk.mp4 [-o cover.jpg] [--top 3] [--samples 16] [--json]
import { parseArgs } from "node:util";
import { pickCover } from "../lib/cover-picker.mjs";

const HELP = `Usage: node bin/pick-cover.mjs <video.mp4> [options]

  -o, --out FILE        Output cover JPG path (default: <video>-cover.jpg)
  --sheet FILE          Output candidates contact sheet PNG (default: <video>-cover-candidates.png)
  --no-sheet            Skip generating the candidates sheet
  --top N               Number of candidates to pick (default: 3)
  --samples N           Frames to sample across the video (default: 16)
  --json                Output JSON
`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h" },
    out: { type: "string", short: "o" },
    sheet: { type: "string" },
    "no-sheet": { type: "boolean" },
    top: { type: "string" },
    samples: { type: "string" },
    json: { type: "boolean" },
  },
});

if (opt.help || !positionals.length) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 1);
}

try {
  const res = pickCover({
    video: positionals[0],
    out: opt.out,
    sheet: opt["no-sheet"] ? false : opt.sheet,
    top: opt.top ? Number(opt.top) : 3,
    samples: opt.samples ? Number(opt.samples) : 16,
  });
  if (opt.json) {
    console.log(JSON.stringify(res, null, 2));
    process.exit(0);
  }
  console.log(`cover: ${res.cover} (at ${res.best.time}s, score ${res.best.score}${res.best.face ? ", face detected" : ""})`);
  if (res.sheet) console.log(`candidates: ${res.sheet}`);
  for (const [i, c] of res.candidates.entries()) {
    console.log(`  #${i + 1}  ${c.time.toFixed(2)}s  score=${c.score}  sharpness=${c.sharpness}  luma=${c.luma}${c.face ? `  face(${c.eyes} eyes)` : ""}`);
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
