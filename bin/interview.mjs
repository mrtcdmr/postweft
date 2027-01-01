#!/usr/bin/env node
// Two-speaker interview & podcast vertical editor:
//   node bin/interview.mjs split camA.mp4 [camB.mp4] -o split.mp4 [--clean]
//   node bin/interview.mjs switch camA.mp4 camB.mp4 -o switched.mp4 [--min-hold 1.5] [--aspect 9:16] [--clean]
import { parseArgs } from "node:util";
import { renderActiveSpeaker, renderSplitScreen } from "../lib/interview.mjs";

const HELP = `Usage:
  node bin/interview.mjs split <camA.mp4> [camB.mp4] -o <out.mp4> [--clean] [--lufs -14]
  node bin/interview.mjs switch <camA.mp4> <camB.mp4> -o <out.mp4> [--min-hold 1.5] [--aspect 9:16] [--clean] [--lufs -14]
`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h" },
    out: { type: "string", short: "o" },
    aspect: { type: "string" },
    "min-hold": { type: "string" },
    clean: { type: "boolean" },
    lufs: { type: "string" },
    json: { type: "boolean" },
  },
});

const [cmd, a, b] = positionals;
if (opt.help || !cmd || !a) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 1);
}

try {
  const lufs = opt.lufs === "none" ? null : opt.lufs != null ? Number(opt.lufs) : -14;
  let res;
  if (cmd === "split") {
    res = renderSplitScreen({ inputA: a, inputB: b || null, out: opt.out, clean: Boolean(opt.clean), lufs });
  } else if (cmd === "switch") {
    if (!b) throw new Error("switch mode requires two camera files: camA.mp4 camB.mp4");
    res = renderActiveSpeaker({
      inputA: a,
      inputB: b,
      out: opt.out,
      aspect: opt.aspect || "9:16",
      minHold: opt["min-hold"] ? Number(opt["min-hold"]) : 1.5,
      clean: Boolean(opt.clean),
      lufs,
    });
  } else {
    throw new Error(`Unknown subcommand "${cmd}". Use: split or switch`);
  }

  if (opt.json) {
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.verify.ok ? 0 : 2);
  }
  console.log(`${res.output} (${res.mode}, ${res.duration} s)`);
  if (res.switches) console.log(`camera switches: ${res.switches.length} segment(s)`);
  for (const c of res.verify.checks) console.log(`  ${c.ok ? "ok" : "FAIL"}  ${c.name}: ${c.detail}`);
  process.exit(res.verify.ok ? 0 : 2);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
