#!/usr/bin/env node
// Scans public Instagram Business/Creator accounts in your niche via the official Business Discovery API,
// finds outlier Reels (>= 3x their own median), and extracts original hook patterns and topic ideas into memory.
// Account list: <POSTWEFT_HOME>/niche-accounts.json
// Usage:
//   node bin/scan-niche.mjs [--dry] [--no-ai] [--json]
import { config, env, logger } from "../lib/config.mjs";
import { IG_USER } from "../lib/meta.mjs";
import { askJsonObject, brandFacts } from "../lib/ai.mjs";
import { addHooks, addTopics, approvedLessons, readMemory, writeMemory } from "../lib/memory.mjs";
import { buildNichePrompt, findOutliers, NICHE_FILE, readNicheConfig } from "../lib/niche.mjs";

const dry = process.argv.includes("--dry");
const noAi = process.argv.includes("--no-ai");
const asJson = process.argv.includes("--json");
const log = logger("niche");

if (!config.instagram?.userId || !env.INSTAGRAM_TOKEN) {
  console.error("Instagram must be configured (instagram.userId in config.json and INSTAGRAM_TOKEN in .env).");
  process.exit(1);
}

const cfg = readNicheConfig();
const accounts = (cfg.accounts.length ? cfg.accounts : (config.instagram.nicheAccounts || []))
  .map((u) => String(u).replace(/^@/, "").trim())
  .filter(Boolean);

if (!accounts.length) {
  console.log(`Niche account list is empty: ${NICHE_FILE}\nAdd 5-10 public Instagram business/creator usernames to "accounts" in that file.`);
  process.exit(0);
}

const apiBase = (config.instagram.apiBase || "https://graph.facebook.com/v23.0").replace(/\/$/, "");
const rawResults = [];
for (const [idx, username] of accounts.entries()) {
  if (idx > 0) await new Promise((r) => setTimeout(r, 1500));
  try {
    const fields = `business_discovery.username(${username}){username,followers_count,media.limit(30){id,caption,media_product_type,view_count,like_count,comments_count,timestamp,permalink}}`;
    const r = await fetch(`${apiBase}/${IG_USER}?fields=${encodeURIComponent(fields)}`, {
      headers: { Authorization: "Bearer " + env.INSTAGRAM_TOKEN },
      signal: AbortSignal.timeout(20000),
    });
    const j = await r.json();
    if (!r.ok || j.error || !j.business_discovery) {
      rawResults.push({ username, error: j.error?.message || `HTTP ${r.status}` });
    } else {
      rawResults.push({ username, bd: j.business_discovery });
    }
  } catch (e) {
    rawResults.push({ username, error: e.message });
  }
}

const { outliers, summary, errors } = findOutliers(rawResults, { threshold: cfg.threshold, minDays: cfg.minDays });
if (!summary.length && errors.length && errors.every((x) => /#10|permission/i.test(x))) {
  console.error("Business Discovery permission is not enabled (#10).\nCheck your token scopes with: node bin/refresh-tokens.mjs --permissions");
  process.exit(1);
}

log(`accounts=${summary.length} outliers=${outliers.length} errors=${errors.length}`);
if (!outliers.length) {
  if (asJson) console.log(JSON.stringify({ summary, outliers, errors }, null, 2));
  else console.log("No outlier Reels found.", errors.length ? `Errors: ${errors.join(" | ")}` : "");
  process.exit(0);
}

if (noAi) {
  console.log(JSON.stringify({ summary, outliers, errors }, null, 2));
  process.exit(0);
}

const mem = readMemory();
const existingHooks = mem.hooks.slice(-30).map((k) => `- [${k.pattern || "hook"}] "${k.firstLine}"`).join("\n");
const existingTopics = mem.topics.slice(-80).map((t) => `- ${t.topic} (${t.status})`).join("\n");
const lessons = approvedLessons(mem, 10).map((d) => `- ${d.lesson}`).join("\n");

let facts = "";
try { facts = brandFacts(); }
catch { facts = `Brand: ${config.brand?.name || "Unknown"}`; }

const output = await askJsonObject(buildNichePrompt({
  brand: facts,
  language: config.brand?.language,
  threshold: cfg.threshold,
  outliers,
  existingHooks,
  existingTopics,
  approvedLessons: lessons,
}));

if (dry) {
  console.log(JSON.stringify({ summary, outlierCount: outliers.length, output, errors }, null, 2));
  process.exit(0);
}

const addedHooks = addHooks(mem, (output.hooks || []).map((k) => ({ ...k, estimated: true })));
const addedTopics = addTopics(mem, output.topics || []);
writeMemory(mem);
log(`memory updated: +${addedHooks.length} hooks, +${addedTopics.length} topics`);
if (asJson) {
  console.log(JSON.stringify({ summary, outlierCount: outliers.length, addedHooks, addedTopics, errors }, null, 2));
} else {
  console.log(`Scanned ${summary.length} account(s), found ${outliers.length} outlier Reel(s).`);
  console.log(`Added ${addedHooks.length} hook(s) and ${addedTopics.length} topic idea(s) to memory.`);
  if (errors.length) console.error(`Errors (${errors.length}): ${errors.join(" | ")}`);
}
