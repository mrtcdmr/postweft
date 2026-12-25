// The same film with different first seconds, published as Instagram Trial Reels: which opening do people stay for?
// queue-add --test NAME --opening NAME ties the Reels of one test together. They are only compared with each other.
// Meta's "reels_skip_rate" is the share of views that left in the first 3 seconds. https://developers.facebook.com/docs/instagram-platform
export const TRIAL_METRICS = ["views,reach,reels_skip_rate,ig_reels_avg_watch_time", "views,reach,ig_reels_avg_watch_time"];
const num = (x) => (Number.isFinite(x) ? x : null);
const round = (x) => Math.round(x * 10) / 10;

// insights: { views, reach, reels_skip_rate, ig_reels_avg_watch_time } → one row
export function openingRow(opening, v) {
  const skip = num(v.reels_skip_rate), watch = num(v.ig_reels_avg_watch_time);
  return {
    opening, viewers: Math.min(v.reach ?? Infinity, v.views ?? Infinity) || 0, views: num(v.views),
    skipRate: skip == null ? null : round(skip <= 1 ? skip * 100 : skip), // a share or a percentage
    avgSeconds: watch == null ? null : round(watch / 1000),
  };
}
// an opening that was published more than once counts as one, weighed by its viewers
function together(rows) {
  const viewers = rows.reduce((n, r) => n + r.viewers, 0);
  const mean = (key) => (rows.some((r) => r[key] == null) ? null : round(rows.reduce((n, r) => n + r[key] * (r.viewers || 1), 0) / rows.reduce((n, r) => n + (r.viewers || 1), 0)));
  return { ...rows[0], viewers, views: rows.reduce((n, r) => n + (r.views || 0), 0), skipRate: mean("skipRate"), avgSeconds: mean("avgSeconds") };
}
const best = (key, up) => (a, b) => (up ? b[key] - a[key] : a[key] - b[key]);
export const ranked = (rows) => [...rows].sort(rows.every((r) => r.skipRate != null) ? best("skipRate") : best("avgSeconds", true));

// Two openings that are equally good never show exactly the same number. A winner has to be further away from the second
// than chance would explain (95 %); the watch time comes without a spread, so there it has to be 15 % longer.
export function judgeOpenings(all) {
  const rows = [...new Set(all.map((r) => r.opening))].map((name) => together(all.filter((r) => r.opening === name)));
  const list = ranked(rows), [a, b] = list, by = rows.every((r) => r.skipRate != null) ? "skip" : "watch";
  if (list.length < 2 || list.some((r) => r.viewers < 100 || (by === "watch" && r.avgSeconds == null))) return { by, rows: list, winner: null };
  if (by === "watch") return { by, rows: list, winner: a.avgSeconds >= b.avgSeconds * 1.15 ? a.opening : null };
  const p = (a.skipRate * a.viewers + b.skipRate * b.viewers) / (a.viewers + b.viewers) / 100;
  const spread = Math.sqrt(p * (1 - p) * (1 / a.viewers + 1 / b.viewers));
  return { by, rows: list, winner: (b.skipRate - a.skipRate) / 100 > 1.96 * spread ? a.opening : null };
}

const value = (r, by) => (by === "skip" ? `${r.skipRate}% left in the first 3 seconds` : `${r.avgSeconds} s watched on average`);
export function openingReport({ by, rows, winner }) {
  const line = (r) => `${r.opening}: ${[r.skipRate == null ? "" : `${r.skipRate}% left`, r.avgSeconds == null ? "" : `${r.avgSeconds} s watched on average`, `${r.viewers} viewers`].filter(Boolean).join(", ")}`;
  const head = winner ? `"${winner}" holds best: ${value(rows[0], by)}.`
    : rows.length < 2 ? "No result: the openings could not be measured."
    : rows.some((r) => r.viewers < 100) ? "No result: at least one opening had fewer than 100 viewers in a week."
    : "No clear difference between the openings after a week. Take the one you like best.";
  return `${head}\n\n${rows.map(line).join("\n")}`;
}
export function openingLesson({ by, rows, winner }) {
  const [a, ...others] = rows, list = (f) => others.map(f).join(" and ");
  return `Opening "${winner}" held better than ${list((r) => `"${r.opening}"`)}: ${value(a, by)}, against ${list((r) => (by === "skip" ? r.skipRate + "%" : r.avgSeconds + " s"))}.`;
}

// Tests whose openings can be judged: every Reel that is still going to appear is out, and the youngest is 3 days old.
// reported: the results so far. A name that is used again later is a new test.
export function readyTests(queue, reported, now) {
  const tests = new Map(), told = Object.fromEntries(reported.map((t) => [t.name, Date.parse(t.date)]));
  for (const p of queue) {
    if (p.platform !== "instagram" || !p.trial || !p.test || ["failed", "missed", "cancelled"].includes(p.status)) continue;
    if (Date.parse(p.publishedAt) <= told[p.test.name]) continue;
    tests.set(p.test.name, [...(tests.get(p.test.name) || []), p]);
  }
  return [...tests].filter(([, posts]) => new Set(posts.map((p) => p.test.opening)).size > 1
    && posts.every((p) => p.status === "published" && p.mediaId && now - Date.parse(p.publishedAt) >= 72 * 3600e3))
    .map(([name, posts]) => ({ name, posts, last: posts.every((p) => now - Date.parse(p.publishedAt) >= 7 * 86400e3) }));
}

// { test: { checkpoint in minutes: rows } } from the samples of bin/adaptive.mjs, all measured at the same age
export function openingTable(samples) {
  const table = {};
  for (const s of samples) if (s.test) ((table[s.test] ||= {})[s.step] ||= []).push({ opening: s.variant, skipRate: s.skipRate ?? null, avgSeconds: s.avgSeconds ?? null, views: s.views });
  for (const steps of Object.values(table)) for (const step in steps) steps[step] = ranked(steps[step]);
  return table;
}
