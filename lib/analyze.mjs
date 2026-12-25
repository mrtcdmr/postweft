// Pure logic for the 72-hour review: which posts are mature (72h–14d old), how they compare with the account's own posts of the
// same platform, kind and metric, and which style of post clearly does better. A single post never teaches anything: chance alone
// doubles or halves its views, so of 20 equally good posts about 8 look like a "hit" or a "miss".
import { compareStyles, median } from "./styles.mjs";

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

// Where a post stands among its kind: "hit" (>= 2x median), "miss" (<= 0.5x median) or "normal". This describes one post and is
// kept with it, nothing is learned from it. The history has to be of the same kind: a photo is not a weak Reel. Without two such
// posts there is nothing to compare with, and the post stays "unrated".
const FLOORS = { views: { hit: 20, baseline: 10 }, engagement: { hit: 4, baseline: 3 } }; // below them it is only noise
export function classifyPost(post, historyValues = [], { floors = FLOORS[post?.metric] || FLOORS.views } = {}) {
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

// What a post does, whatever it is about. Every post gets exactly one style.
export const STYLES = {
  question: "asks readers something; what it wants is an answer or a comment",
  call: "asks readers to do something: order, visit, sign up, share. Not tied to an event of the day",
  "how-to": "shows a feature, explains a way or gives a tip",
  celebration: "shares good news: a happy customer, a milestone, a thank-you",
  announcement: "tells what is new at the brand",
  topical: "starts from an event, a holiday, a season or the news of the day. Still topical if it ends with a call",
  offer: "is about a discount, a giveaway or something free",
  showcase: "shows products or results",
  story: "tells what happened to somebody, or behind the scenes",
  other: "none of these",
};

// The AI sees the texts only: who knows the numbers finds a special style for whatever did well.
export const buildStylePrompt = (texts) => `Give each of these social media posts exactly one style.

Styles:
${Object.entries(STYLES).map(([name, what]) => `- ${name}: ${what}`).join("\n")}

Choose what the post is mainly there for. A question as the first line does not make it a "question": "Still using stale beans? Order fresh ones" is a call.
Posts: ${JSON.stringify(texts.map((text, i) => ({ no: i + 1, text })))}

Return ONLY valid JSON: {"1": "style", "2": "style"}`;

const PLATFORMS = { instagram: "Instagram", threads: "Threads", youtube: "YouTube" };
export const groupOf = (a) => `${a.platform}|${a.kind}|${a.metric}`; // only posts of one group are compared with each other
const nameOf = (group) => { const [platform, kind] = group.split("|"); return `${PLATFORMS[platform] || platform} ${kind.replaceAll("_", " ")}`; };
const short = (s) => (s.length > 60 ? s.slice(0, 60).replace(/\s+\S*$/, "") + "…" : s);

// Rates old records again by the median of their own group; until December 2026 they were compared with other kinds of posts.
// Returns those whose outcome changes, and keeps what they said before in `was`. `before`: values that were measured again.
export function rerate(analyses, before = new Map()) {
  const changed = [];
  for (const a of analyses) {
    const values = analyses.filter((b) => groupOf(b) === groupOf(a)).map((b) => b.value), old = { value: before.get(a) ?? a.value, baseline: a.baseline, multiplier: a.multiplier, outcome: a.outcome };
    Object.assign(a, classifyPost(a, values.length > 2 ? values : []));
    if (a.outcome === old.outcome && a.value === old.value) continue;
    a.was ??= old;
    changed.push(a);
  }
  return changed;
}

// The results of a run for the phone, without a verdict on any single post. `all`: every post measured so far, these included.
export function resultsReport(entries, all) {
  return [...new Set(entries.map(groupOf))].map((group) => {
    const list = entries.filter((a) => groupOf(a) === group).sort((a, b) => b.value - a.value), values = all.filter((a) => groupOf(a) === group).map((a) => a.value);
    const usual = values.length > 1 ? ` · median of ${values.length} posts: ${Math.round(median(values))} ${list[0].metric === "engagement" ? "likes and comments" : list[0].metric}` : "";
    return `${nameOf(group)}${usual}\n${list.map((a) => `• ${a.value} · ${short(a.firstLine)}${a.style ? ` (${a.style})` : ""}`).join("\n")}`;
  }).join("\n\n");
}

// Styles that clearly get more or fewer views than the other posts of their group, unless there is such a lesson already (a
// rejected one stays rejected). Nobody knows why a style does better, so the lesson does not claim a reason.
export function styleLessons(analyses, lessons) {
  const rows = compareStyles(analyses.map((a) => ({ group: groupOf(a), style: a.style, value: a.value }))).filter((r) => r.clear);
  return rows.map((r) => {
    const [platform, kind, metric] = r.group.split("|"), direction = r.above > 0.5 ? "more" : "fewer";
    return {
      platform, kind, style: r.style, direction, status: "pending",
      lesson: `${nameOf(r.group)}: posts of the style "${r.style}" get ${direction} ${metric === "engagement" ? "likes and comments" : metric} than the others. Use it ${direction === "more" ? "more" : "less"} often.`,
      metric: `median ${Math.round(r.median)} of ${r.count} posts, against ${Math.round(r.otherMedian)} of ${r.others} others`,
    };
  }).filter((n) => !lessons.some((l) => l.platform === n.platform && l.kind === n.kind && l.style === n.style && l.direction === n.direction));
}
