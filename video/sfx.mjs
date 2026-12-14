#!/usr/bin/env node
// Generates built-in license-free SFX WAV files into a target folder:
//   node video/sfx.mjs <out-dir> [preset ...]
// Presets: stamp, telex, marker, whoosh, pop, shutter, cut
import { resolve } from "node:path";
import { ensureSfxFile, SFX_PRESETS } from "../lib/sfx.mjs";

const [dirArg, ...requested] = process.argv.slice(2);
if (!dirArg || dirArg.startsWith("-")) {
  console.error(`Usage: node video/sfx.mjs <out-dir> [${SFX_PRESETS.join("|")}]`);
  process.exit(1);
}

const outDir = resolve(dirArg);
const presets = requested.length ? requested : SFX_PRESETS;
const written = [];
for (const name of presets) {
  const p = ensureSfxFile(name, outDir);
  written.push(p.split("/").pop());
}
console.log(`sfx written (${written.length}): ${written.join(", ")}`);
