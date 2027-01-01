#!/usr/bin/env node
// Compare repeated camera takes by transcript, build an EDL, and render the best takes in one pass.
//   node bin/takes.mjs scan <dir> [--lang tr] [--json]
//   node bin/takes.mjs plan <dir> --picks "take1:1,take2:2,take1:3" -o edl.json
//   node bin/takes.mjs render edl.json -o out.mp4 [--for reels] [--captions auto] [--clean]
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { buildEdl, renderEdl, scanTakes } from "../lib/takes.mjs";
import { exportFcpxml, exportOtio } from "../lib/nle-export.mjs";

const HELP = `Usage:
  node bin/takes.mjs scan <dir> [--lang tr] [--json]
  node bin/takes.mjs plan <dir> --picks "take1:1,take2:2" [-o edl.json] [--lang tr] [--no-fillers]
  node bin/takes.mjs render <edl.json> -o <out.mp4> [--for reels] [--aspect 9:16] [--captions auto] [--clean] [--title TEXT] [--music FILE]
  node bin/takes.mjs export <edl.json> --format fcpxml|otio [-o timeline.fcpxml] [--name TITLE] [--fps 30]
`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h" },
    lang: { type: "string" },
    picks: { type: "string" },
    out: { type: "string", short: "o" },
    "no-fillers": { type: "boolean" },
    for: { type: "string" },
    aspect: { type: "string" },
    fit: { type: "string" },
    focus: { type: "string" },
    "color-auto": { type: "boolean" },
    title: { type: "string" },
    captions: { type: "string" },
    clean: { type: "boolean" },
    lufs: { type: "string" },
    music: { type: "string" },
    "music-level": { type: "string" },
    "no-report": { type: "boolean" },
    format: { type: "string" },
    name: { type: "string" },
    fps: { type: "string" },
    json: { type: "boolean" },
  },
});

const [cmd, target] = positionals;
if (opt.help || !cmd || !target) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 1);
}

try {
  if (cmd === "scan") {
    const scan = scanTakes(target, { lang: opt.lang || "en" });
    if (opt.json) {
      console.log(JSON.stringify(scan, null, 2));
      process.exit(0);
    }
    console.log(`Found ${scan.takes.length} take(s) in ${scan.directory}:`);
    for (const t of scan.takes) {
      const meta = t.info ? `${t.info.width}x${t.info.height}, ${t.info.duration}s` : "";
      console.log(`  ${t.name} (${meta}) — ${t.sentences.length} sentence(s)${t.transcript ? "" : " [no transcript]"}`);
    }
    if (scan.groups.length) {
      console.log("\nGrouped readings:");
      for (const g of scan.groups) {
        console.log(`\nLine ${g.group}:`);
        for (const r of g.readings) {
          console.log(`  ${r.ref.padEnd(14)} (${r.duration.toFixed(1)}s, ${r.start.toFixed(2)}-${r.end.toFixed(2)})  ${r.text}`);
        }
      }
    }
    process.exit(0);
  }

  if (cmd === "plan") {
    const scan = scanTakes(target, { lang: opt.lang || "en" });
    const edl = buildEdl(scan, opt.picks, { noFillers: Boolean(opt["no-fillers"]) });
    if (opt.out) {
      writeFileSync(resolve(opt.out), JSON.stringify(edl, null, 2) + "\n", "utf8");
      console.log(`Wrote EDL (${edl.clips.length} clips, ${edl.totalDuration}s) to ${resolve(opt.out)}`);
    } else {
      console.log(JSON.stringify(edl, null, 2));
    }
    for (const w of edl.warnings) console.error(`warning: ${w}`);
    process.exit(0);
  }

  if (cmd === "render") {
    const res = renderEdl(target, {
      out: opt.out,
      for: opt.for,
      aspect: opt.aspect,
      fit: opt.fit,
      focus: opt.focus,
      colorAuto: opt["color-auto"],
      title: opt.title,
      captions: opt.captions,
      clean: opt.clean,
      lufs: opt.lufs === "none" ? null : opt.lufs != null ? Number(opt.lufs) : undefined,
      music: opt.music,
      musicLevel: opt["music-level"] ? Number(opt["music-level"]) : undefined,
      report: !opt["no-report"],
    });
    if (opt.json) {
      console.log(JSON.stringify(res, null, 2));
      process.exit(res.verify.ok ? 0 : 2);
    }
    console.log(`${res.output} (${res.clips} clips, ${res.outputDuration} s)`);
    for (const c of res.verify.checks) {
      console.log(`  ${c.ok ? "ok" : "FAIL"}  ${c.name}: ${c.detail}`);
    }
    if (res.report) console.log(`before/after: ${res.report}`);
    process.exit(res.verify.ok ? 0 : 2);
  }

  if (cmd === "export") {
    const edl = JSON.parse(readFileSync(resolve(target), "utf8"));
    const fmt = (opt.format || (opt.out?.endsWith(".otio") ? "otio" : "fcpxml")).toLowerCase();
    const fps = opt.fps ? Number(opt.fps) : 30;
    const content =
      fmt === "otio"
        ? exportOtio(edl, { name: opt.name || "PostWeft Edit", fps })
        : fmt === "fcpxml"
          ? exportFcpxml(edl, { name: opt.name || "PostWeft Edit", fps })
          : (() => { throw new Error(`Unsupported format "${fmt}". Use: fcpxml or otio`); })();
    if (opt.out) {
      writeFileSync(resolve(opt.out), content, "utf8");
      console.log(`Exported ${fmt.toUpperCase()} timeline to ${resolve(opt.out)}`);
    } else {
      process.stdout.write(content);
    }
    process.exit(0);
  }

  console.error(`Unknown subcommand "${cmd}". Use: scan, plan, render, export`);
  process.exit(1);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
