// Pure logic for the 72-hour "Hit / Miss" performance learning loop.
// Compares mature posts (72h–14d old) with the account's own rolling median for that platform, kind of post and metric.
import { median } from "./memory.mjs";

export const firstLine = (text) =>
  String(text || "").split(/\r?\n/).map((s) => s.trim()).find(Boolean)?.slice(0, 180) || "";

export function instagramShortcode(link) {
  const m = String(link || "").match(/instagram\.com\/(?:p|reel|reels)\/([^/?#]+)/i);
  return m ? m[1] : "";
}

// Pick mature, not-yet-analyzed posts (skipping stories and trial reels).
export function pickMaturePosts(posts, analyses = [], { now = Date.now(), minHours = 72, maxDays = 14, limit = 1 } = {}) {
  const seen = new Set((analyses || []).map((a) => `${a.platform}:${a.id}`));
  const minMs = minHours * 3_600_000;
  const maxMs = maxDays * 86_400_000;
  const eligible = (Array.isArray(posts) ? posts : [])
    .filter((p) => {
      if (!p?.id || !p?.platform) return false;
      if (seen.has(`${p.platform}:${p.id}`)) return false;
      if (["story", "trial_reel"].includes(p.kind)) return false;
      const ms = Date.parse(p.at);
      if (!Number.isFinite(ms)) return false;
      const age = now - ms;
      return age >= minMs && age <= maxMs;
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return limit === 1 ? (eligible[0] || null) : eligible.slice(0, limit);
}

// Meta sometimes reports no views, or 0, for a post that has some. It is not measured yet: the next run asks again, and only
// after a week a 0 is believed. (YouTube counts its views reliably; there a 0 is a 0.)
export const unmeasured = (post, now = Date.now()) =>
  post.value == null || (post.value === 0 && post.metric === "views" && post.platform !== "youtube" && now - Date.parse(post.at) < 7 * 86_400_000);

// Classify a post as "hit" (>= 2x median), "miss" (<= 0.5x median) or "normal". The history has to be of the same kind:
// a photo is not a weak Reel. Without two such posts there is nothing to compare with, and the post stays "unrated".
export function classifyPost(post, historyValues = [], { floors = { hit: 20, baseline: 10 } } = {}) {
  const history = (Array.isArray(historyValues) ? historyValues : []).filter((x) => Number.isFinite(x) && x >= 0);
  if (history.length < 2) return { outcome: "unrated", multiplier: null, baseline: null };
  const baseline = median(history);
  const value = Number.isFinite(post?.value) ? post.value : 0;
  const multiplier = baseline > 0 ? Math.round((value / baseline) * 10) / 10 : 1;
  let outcome = "normal";
  if (multiplier >= 2.0 && value >= (floors.hit ?? 20)) outcome = "hit";
  else if (multiplier <= 0.5 && baseline >= (floors.baseline ?? 10)) outcome = "miss";
  return { outcome, multiplier, baseline: Math.round(baseline) };
}

export function buildHitPrompt({ brand, language, post, classification }) {
  return `You are a concise social media strategist for this brand.
Write in ${language || "the language of the post"}. Stick strictly to the brand facts below; never invent claims, numbers, or features.

## Brand facts
${brand}

## Outperforming post (${post.platform}, format: ${post.kind})
Opening line: "${post.firstLine}"
Caption: "${post.text}"
Performance: ${post.value} ${post.metric} (account median: ${classification.baseline}, ${classification.multiplier}x).

Explain in one sentence why it likely resonated, and propose 3 new opening hooks (5-15 words each, natural, honest, no fluff) for follow-up posts on a similar angle.
Return ONLY valid JSON:
{"summary": "one sentence", "hooks": ["...", "...", "..."]}`;
}

export function buildMissPrompt({ brand, language, post, classification, recentHits = [], existingLessons = [] }) {
  return `You are a concise social media strategist for this brand.
Write in ${language || "the language of the post"}. Stick strictly to the brand facts below; never invent claims, numbers, or features.

## Brand facts
${brand}

## Underperforming post (${post.platform}, format: ${post.kind})
Opening line: "${post.firstLine}"
Caption: "${post.text}"
Performance: ${post.value} ${post.metric} (account median: ${classification.baseline}, ${classification.multiplier}x).

Recent outperforming posts: ${JSON.stringify(recentHits)}
Existing lessons (do NOT repeat these): ${JSON.stringify(existingLessons)}

Compare this underperforming post with recent hits. Produce ONE concrete, non-duplicate lesson and ONE specific test to try on the next post.
Return ONLY valid JSON:
{"lesson": "one concise concrete lesson", "suggestion": "one specific thing to try next", "metric": "${post.value} vs median ${classification.baseline}"}`;
}
