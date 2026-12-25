// Pure, account-local checkpoints. Missing metrics stay missing.
import { median } from "./memory.mjs";

export const stages = [30, 120, 720, 1440, 2880, 10080];
export const formats = { youtube: ["short", "long"], instagram: ["reel", "trial"], tiktok: ["video"], threads: ["text", "image", "video"] };
export const newState = () => ({ samples: [], reviews: [], active: {} });
export const segment = (platform, kind, weekday) =>
  [platform, kind, [0, 6].includes(weekday) ? "weekend" : "weekday"].join("/");
export const key = (p) => p.platform + ":" + p.id;

export function due(state, p, now) {
  const age = (now - Date.parse(p.at)) / 60000;
  const step = stages.findLast(n => age >= n);
  if (!step || age - step > (step <= 120 ? 10 : 60)) return;
  if (!state.samples.some(s => s.key === key(p) && s.step === step)) return step;
}

export function capture(state, p, now, local) {
  if (!Object.hasOwn(formats, p.platform) || !formats[p.platform].includes(p.kind) ||
      !p.id || !Number.isFinite(p.views) || p.views < 0) return;
  const step = due(state, p, now);
  if (!step) return;
  const { time, weekday } = local(new Date(p.at));
  const group = segment(p.platform, p.kind, weekday);
  const sample = { key: key(p), group, time, step, at: p.at, measured: new Date(now).toISOString(),
    opening: String(p.opening || "").slice(0, 160), variant: String(p.variant || "").slice(0, 60),
    ...(p.test ? { test: String(p.test).slice(0, 60) } : {}) };
  for (const field of ["views", "likes", "comments", "shares", "saved", "reach", "avgSeconds", "skipRate", "stayPct", "engaged", "followers"]) {
    if (Number.isFinite(p[field])) sample[field] = p[field];
  }
  state.samples.push(sample);
  return sample;
}

// Use the same set of posts for early views and the later cross-check.
export function evidence(state, group, step, now) {
  const rows = state.samples.filter(s => s.group === group && Date.parse(s.at) >= now - 90 * 86400000);
  const early = new Map(rows.filter(s => s.step === 120).map(s => [s.key, s.views]));
  const buckets = new Map();
  for (const s of rows.filter(s => s.step === step && early.has(s.key))) {
    if (!buckets.has(s.time)) buckets.set(s.time, []);
    buckets.get(s.time).push(s);
  }
  const times = Array.from(buckets, ([time, posts]) => ({ time, n: posts.length,
    early: median(posts.map(p => early.get(p.key))), later: median(posts.map(p => p.views)) }));
  const ranked = times.filter(t => t.n >= 3).sort((a, b) => b.early - a.early);
  const leader = ranked[0];
  const preferred = ranked.length >= 2 && ranked.slice(1).every(t => leader.early > t.early && leader.later > t.later)
    ? leader.time : null;
  return { times, preferred, examples: rows.filter(s => s.step === step).slice(-20) };
}

const official = {
  youtube: ["support.google.com", "developers.google.com", "blog.youtube"],
  instagram: ["about.fb.com", "developers.facebook.com", "help.instagram.com", "creators.instagram.com"],
  threads: ["about.fb.com", "developers.facebook.com", "help.instagram.com"],
  tiktok: ["support.tiktok.com", "developers.tiktok.com", "newsroom.tiktok.com"],
};
export function sourceOK(platform, url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && u.pathname.length > 1 &&
      official[platform]?.includes(u.hostname) && (u.hostname !== "support.google.com" || u.pathname.startsWith("/youtube/"));
  } catch { return false; }
}

export function applyReview(state, review, now) {
  if (review.status !== "pending" || now - Date.parse(review.date) > 86400000 ||
      state.reviews.findLast(r => r.group === review.group) !== review) throw Error("No current pending review");
  if (review.action === "revert") {
    if (state.active[review.group]?.id !== review.target) throw Error("Stale rollback");
    const prior = state.reviews.find(r => r.id === review.target)?.previous;
    if (prior) state.active[review.group] = prior;
    else delete state.active[review.group];
  } else if (review.action === "test") {
    state.active[review.group] = { id: review.id, time: review.time, hook: review.hook, date: review.date };
  }
  review.status = "applied";
  review.appliedAt = new Date(now).toISOString();
}

export function reviewGroup(state, group, step, now, result, mode) {
  const { preferred, times, examples } = evidence(state, group, step, now);
  const previous = state.active[group] || null;
  const { action, reason, hook, sources } = result;
  if (!["keep","test","revert"].includes(action) || typeof reason !== "string" || !reason.trim() ||
      !Array.isArray(sources) || !sources.length || !sources.every(s => sourceOK(group.split("/")[0], s)))
    throw Error("Research requires an official platform source and rationale");
  const treated = examples.filter(s => previous && s.variant === previous.id && Date.parse(s.at) >= Date.parse(previous.date));
  if (action === "revert" && (!previous || !treated.length)) throw Error("No measured treatment to roll back");
  if (hook != null && typeof hook !== "string") throw Error("Invalid hook");
  const retained = examples.filter(s => s.opening && (s.stayPct != null || s.avgSeconds != null));
  // Change only one variable. A timing experiment preserves the existing opening.
  const timing = action === "test" && preferred && preferred !== previous?.time;
  if (action === "test" && !timing && (!hook?.trim() || retained.length < 3)) throw Error("No new supported experiment");
  if (!["guided", "autonomous"].includes(mode)) throw Error("Manual mode is observation only");
  const review = { id: String(state.reviews.length + 1), date: new Date(now).toISOString(), group, step,
    action, reason, sources, previous, target: previous?.id, times, posts: state.samples.filter(s => s.group === group && s.step === step && now - Date.parse(s.measured) <= 7 * 86400000).map(s => s.key),
    time: timing ? preferred : previous?.time, hook: timing ? previous?.hook : hook?.slice(0, 300),
    status: action === "keep" ? "recorded" : "pending" };
  state.reviews.push(review);
  if (mode === "autonomous" && review.status === "pending") applyReview(state, review, now);
  return review;
}
