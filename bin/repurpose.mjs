#!/usr/bin/env node
// Repurpose a transcript (.json/.srt) or article (.md/.txt) into platform-ready threads,
// LinkedIn post, Instagram carousel slides, and YouTube chapters.
//   node bin/repurpose.mjs talk.words.json --lang tr [--title "..."] [--out-dir work/pack] [--json]
import { parseArgs } from "node:util";
import { repurposeContent } from "../lib/repurpose.mjs";

const HELP = `Usage: node bin/repurpose.mjs <transcript.json|subs.srt|article.md> [options]

  --lang CODE           Language code (default: en; supports tr, en)
  --title TEXT          Optional headline for cover slide and LinkedIn post
  --max-slides N        Maximum Instagram carousel slides (default: 7)
  --out-dir DIR         Write pack.json and per-platform draft files into DIR
  --json                Output full JSON pack
`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h" },
    lang: { type: "string" },
    title: { type: "string" },
    "max-slides": { type: "string" },
    "out-dir": { type: "string" },
    json: { type: "boolean" },
  },
});

if (opt.help || !positionals.length) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 1);
}

try {
  const pack = repurposeContent({
    input: positionals[0],
    lang: opt.lang || "en",
    title: opt.title || "",
    maxSlides: opt["max-slides"] ? Number(opt["max-slides"]) : 7,
    outDir: opt["out-dir"] || null,
  });
  if (opt.json) {
    console.log(JSON.stringify(pack, null, 2));
    process.exit(0);
  }
  console.log(`Repurposed ${pack.source}`);
  console.log(`  Threads:  ${pack.threads.length} post(s)`);
  console.log(`  Bluesky:  ${pack.bluesky.length} post(s)`);
  console.log(`  X:        ${pack.x.length} post(s)`);
  console.log(`  LinkedIn: ${[...pack.linkedin].length} chars`);
  console.log(`  Carousel: ${pack.carousel.length} slide(s)`);
  if (pack.youtubeChapters.length) console.log(`  YouTube:  ${pack.youtubeChapters.length} chapter(s)`);
  if (pack.outDir) console.log(`Written to: ${pack.outDir}`);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
