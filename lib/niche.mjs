// Pure logic for the official Instagram Business Discovery niche outlier scanner.
// Finds Reels performing >= threshold x their own account median (no scraping, no browser automation).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { HOME } from "./data-home.mjs";
import { median } from "./memory.mjs";

export const NICHE_FILE = join(HOME, "niche-accounts.json");

export function readNicheConfig(file = NICHE_FILE) {
  const defaults = {
    accounts: [],
    threshold: 3,
    minDays: 3,
    note: "Add 5-10 public Instagram Business/Creator usernames in your niche (without @).",
  };
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify(defaults, null, 2) + "\n", { mode: 0o600 });
    return defaults;
  }
  try {
    const j = JSON.parse(readFileSync(file, "utf8"));
    return {
      ...defaults,
      ...j,
      accounts: Array.isArray(j?.accounts) ? j.accounts : [],
    };
  } catch {
    return defaults;
  }
}

export function findOutliers(accountResults, { threshold = 3, minDays = 3, now = Date.now(), maxOutliers = 12 } = {}) {
  const outliers = [];
  const summary = [];
  const errors = [];

  for (const entry of Array.isArray(accountResults) ? accountResults : []) {
    const handle = String(entry?.username || "?").replace(/^@/, "").trim();
    if (entry?.error || !entry?.bd) {
      errors.push(`${handle}: ${entry?.error || "no data"}`);
      continue;
    }
    const bd = entry.bd;
    const reels = (bd.media?.data || []).filter((m) => m.media_product_type === "REELS");
    const mature = reels.filter((m) => {
      const ms = Date.parse(m.timestamp);
      return Number.isFinite(ms) && now - ms >= minDays * 86_400_000;
    });
    const withViews = mature.filter((m) => typeof m.view_count === "number");
    const useViews = withViews.length >= 5;
    const sample = useViews ? withViews : mature;
    const score = (m) => (useViews ? m.view_count : (Number(m.like_count || 0) + Number(m.comments_count || 0) * 3));
    const metric = useViews ? "views" : "engagement";

    if (sample.length < 5) {
      summary.push({ account: bd.username || handle, reels: sample.length, baseline: 0, metric });
      continue;
    }
    const baseline = median(sample.map(score));
    summary.push({ account: bd.username || handle, reels: sample.length, baseline: Math.round(baseline), metric });
    if (!baseline || baseline <= 0) continue;

    for (const m of sample) {
      const value = score(m);
      const multiplier = Math.round((value / baseline) * 10) / 10;
      if (multiplier >= threshold) {
        outliers.push({
          account: bd.username || handle,
          metric,
          baseline: Math.round(baseline),
          value,
          multiplier,
          likes: Number(m.like_count || 0),
          comments: Number(m.comments_count || 0),
          firstLine: String(m.caption || "").split(/\r?\n/)[0].slice(0, 200),
          caption: String(m.caption || "").slice(0, 600),
          link: m.permalink || "",
          at: m.timestamp,
        });
      }
    }
  }
  outliers.sort((a, b) => b.multiplier - a.multiplier);
  return { outliers: outliers.slice(0, maxOutliers), summary, errors };
}

export function buildNichePrompt({ brand, language, threshold, outliers, existingHooks, existingTopics, approvedLessons }) {
  return `You are a social media content strategist for the brand below.
Write in ${language || "English"}. Study the outlier Instagram Reels from public accounts in the niche (performing >=${threshold}x their own account median).
Do NOT copy any competitor wording or mention competitor names; extract only repeatable opening patterns and original, brand-native topic ideas grounded in the brand facts.

## Brand facts
${brand}

## Existing hook bank
${existingHooks || "(empty)"}

## Existing content topics
${existingTopics || "(empty)"}

## Approved lessons
${approvedLessons || "(none yet)"}

## Outlier Reels (caption text only — mark every extracted hook with "estimated": true)
${JSON.stringify(outliers.map((x) => ({
  account: x.account,
  multiplier: x.multiplier,
  metric: x.metric,
  firstLine: x.firstLine,
  caption: x.caption.slice(0, 250),
  link: x.link,
})), null, 1)}

Return ONLY valid JSON:
{"hooks":[{"account":"","pattern":"question|number|confession|comparison|warning|howto|contrarian","firstLine":"","multiplier":3.0,"link":"","estimated":true}],"topics":[{"topic":"original brand-adapted topic title","theme":"short category tag","reason":"why this angle fits the brand"}]}`;
}
