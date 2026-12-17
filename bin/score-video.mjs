#!/usr/bin/env node
// Pre-publish check of a rendered video with Gemini Decision 2: hook strength, readability and clarity (scores),
// plus cut-off text and on-screen typos (yes/no probabilities). Run before showing the user the final video.
//   node bin/score-video.mjs work/my-video/out.mp4          -> explains the paid call, sends nothing
//   node bin/score-video.mjs work/my-video/out.mp4 --yes    -> sends the video (GEMINI_API_KEY), prints the report
// Add --json for machine-readable output. The video is sent at low resolution and not stored by Google.
import { parseArgs } from "node:util";
import { existsSync } from "node:fs";
import { scoreVideo, videoWarnings, decisionModel, VIDEO_RUBRIC } from "../lib/decide.mjs";

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  yes: { type: "boolean" }, json: { type: "boolean" },
} });
const file = positionals[0];
if (!file || !existsSync(file)) {
  console.error("Usage: node bin/score-video.mjs VIDEO.mp4 [--yes] [--json]");
  process.exit(2);
}
if (!values.yes) {
  console.log(`Would send ${file} to ${decisionModel} (paid Gemini API call, input tokens only, usually a few cents for a short clip)`
    + ` with ${Object.keys(VIDEO_RUBRIC).length} questions: ${Object.keys(VIDEO_RUBRIC).join(", ")}.`
    + "\nAsk the user, then repeat with --yes.");
  process.exit(0);
}
try {
  const report = await scoreVideo(file);
  const warnings = videoWarnings(report);
  if (values.json) console.log(JSON.stringify({ report, warnings }, null, 1));
  else {
    for (const [k, r] of Object.entries(report)) {
      console.log(k.padEnd(14), "score" in r ? `${r.score}/${r.of}  ${r.level ?? ""}` : `yes ${Math.round(r.yes * 100)}%`,
        ` (confidence ${Math.round(r.confidence * 100)}%)`);
    }
    console.log(warnings.length ? "\nCheck before publishing:\n- " + warnings.join("\n- ") : "\nNothing stands out.");
  }
} catch (error) {
  console.error("score-video:", error.message);
  process.exit(1);
}
