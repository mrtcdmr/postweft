#!/usr/bin/env node
// Two-step pre-publish brand & claim verification gate.
//   node bin/verify-copy.mjs [--platform instagram|threads|tiktok|youtube|x] [--kind post] [--ai] [--json] <file-or-text>
// Exit code 0 for "clean" or "fixed", 1 for "reject".
import { existsSync, readFileSync } from "node:fs";
import { config } from "../lib/config.mjs";
import { askJsonObject, brandFacts } from "../lib/ai.mjs";
import { approvedLessons, readMemory } from "../lib/memory.mjs";
import { verifyCopy } from "../lib/verify.mjs";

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
const kind = take("--kind", "post");
const useAi = takeBool("--ai");
const asJson = takeBool("--json");
const target = args.join(" ").trim();

if (!target) {
  console.error("Usage: node bin/verify-copy.mjs [--platform instagram|threads|tiktok|youtube|x] [--kind post] [--ai] [--json] <file-or-text>");
  process.exit(1);
}

const text = existsSync(target) ? readFileSync(target, "utf8") : target;
let facts = "";
if (useAi) {
  try { facts = brandFacts(); }
  catch { facts = `Brand: ${config.brand?.name || "Unknown"}`; }
}
const lessons = useAi ? approvedLessons(readMemory(), 15).map((d) => d.lesson) : [];

const result = await verifyCopy(text, {
  platform,
  kind,
  allowedLinks: config.brand?.allowedLinks || [],
  guardrails: config.brand?.guardrails || {},
  brand: facts,
  language: config.brand?.language || "",
  lessons,
  askAi: useAi ? askJsonObject : null,
});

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
  if (result.status === "fixed") {
    console.log("\nRevised copy:\n" + result.text);
  }
  if (result.warning) console.error(`Warning (AI step skipped): ${result.warning}`);
}
if (result.status === "reject") process.exitCode = 1;
