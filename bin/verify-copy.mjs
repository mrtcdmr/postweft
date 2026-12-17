#!/usr/bin/env node
// Two-step pre-publish brand, claim & ad-safety verification gate.
//   node bin/verify-copy.mjs [--platform instagram|threads|tiktok|youtube|x] [--kind post] [--ad-safe] [--timeline dir|timeline.mjs] [--ai] [--json] [<file-or-text>]
// Exit code 0 for "clean" or "fixed", 1 for "reject".
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { activeTest } from "../lib/adaptive-policy.mjs";
import { config } from "../lib/config.mjs";
import { askJsonObject, brandFacts } from "../lib/ai.mjs";
import { approvedLessons, readMemory } from "../lib/memory.mjs";
import { checkAdSafety, verifyCopy } from "../lib/verify.mjs";

const args = process.argv.slice(2);
const take = (flag, fallback = "") => {
  const i = args.indexOf(flag);
  if (i < 0) return fallback;
  const val = args[i + 1] ?? "";
  args.splice(i, 2);
  return val;
};
const takeBool = (flag) => {
  const i = args.indexOf(flag);
  if (i < 0) return false;
  args.splice(i, 1);
  return true;
};

const platform = take("--platform", "");
const timelineArg = take("--timeline", "");
const kind = take("--kind", timelineArg ? "narration" : "post");
const adSafe = takeBool("--ad-safe");
const useAi = takeBool("--ai");
const asJson = takeBool("--json");
const target = args.join(" ").trim();

if (!target && !timelineArg) {
  console.error("Usage: node bin/verify-copy.mjs [--platform instagram|threads|tiktok|youtube|x] [--kind post] [--ad-safe] [--timeline <dir|timeline.mjs>] [--ai] [--json] [<file-or-text>]");
  process.exit(1);
}

let text = "";
if (timelineArg) {
  const abs = resolve(timelineArg);
  const tlPath = existsSync(abs) && statSync(abs).isDirectory() ? join(abs, "timeline.mjs") : abs;
  if (!existsSync(tlPath)) {
    console.error(`Timeline not found: ${tlPath}`);
    process.exit(1);
  }
  const tl = await import(pathToFileURL(tlPath).href + "?" + Date.now());
  text = (tl.LINES || []).filter((l) => l?.text && !l.sfx && !l.file).map((l) => l.text).join("\n");
} else {
  text = existsSync(target) ? readFileSync(target, "utf8") : target;
}

let facts = "";
if (useAi) {
  try { facts = brandFacts(); }
  catch { facts = `Brand: ${config.brand?.name || "Unknown"}`; }
}
const lessons = useAi ? approvedLessons(readMemory(), 15).map((d) => d.lesson) : [];
if (useAi && platform) {
  for (const [day, label] of [[1, "weekday"], [0, "weekend"]]) {
    const experiment = activeTest(platform, kind, day);
    if (experiment?.hook) lessons.push(label + " opening test #" + experiment.id + " (style only): " + experiment.hook);
  }
}
const guardrails = {
  ...(config.brand?.guardrails || {}),
  ...(adSafe ? { checkAdSafety: true } : {}),
};

const result = await verifyCopy(text, {
  platform,
  kind,
  allowedLinks: config.brand?.allowedLinks || [],
  guardrails,
  brand: facts,
  language: config.brand?.language || "",
  lessons,
  askAi: useAi ? askJsonObject : null,
});

if (adSafe && result.issues.some((i) => i.rule === "ad-safety")) {
  result.adSafety = checkAdSafety(text, { extraRules: guardrails.adSafetyRules || [] });
}

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`Status: ${result.status}`);
  if (result.issues.length) {
    console.log("Issues:");
    for (const issue of result.issues) {
      console.log(`  - ${typeof issue === "string" ? issue : `[${issue.rule}] ${issue.detail}`}`);
    }
  }
  if (result.adSafety?.findings?.length) {
    console.log("\nSuggested narration draft:\n" + result.adSafety.suggestedVoice);
    console.log("\nSuggested on-screen mask:\n" + result.adSafety.suggestedScreen);
  }
  if (result.status === "fixed") {
    console.log("\nRevised copy:\n" + result.text);
  }
  if (result.warning) console.error(`Warning (AI step skipped): ${result.warning}`);
}
if (result.status === "reject") process.exitCode = 1;
