// Which style of post do people watch more: questions, how-tos, announcements ...? One post cannot tell, because chance alone
// easily doubles or halves its views. So all posts of a style are compared with the other posts of the same group (platform,
// format and metric) by rank, and only a clear difference counts. Pure functions on [{ group, style, value }].

export function median(values) {
  const s = (Array.isArray(values) ? values : []).filter((x) => Number.isFinite(x)).sort((a, b) => a - b), i = s.length >> 1;
  if (!s.length) return 0;
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}

// Mann-Whitney test, exact and two-sided; equal values share their rank.
//   p      how often chance alone separates two such lists at least this far
//   above  in what share of all pairs the value from `a` is the higher one (0.5: no difference)
export function rankTest(a, b) {
  const all = [...a, ...b].sort((x, y) => x - y), N = all.length;
  const ranks = all.map((v) => all.indexOf(v) + all.lastIndexOf(v) + 2); // doubled, so that shared ranks stay whole numbers
  const sum = (list) => list.reduce((s, v) => s + ranks[all.indexOf(v)], 0);
  const few = a.length < b.length ? a : b, n = few.length;
  // ways[k][s]: how many choices of k posts have the rank sum s
  const ways = Array.from({ length: n + 1 }, (_, k) => new Float64Array(ranks.slice(N - k).reduce((s, r) => s + r, 1)));
  ways[0][0] = 1;
  for (const r of ranks) for (let k = n; k > 0; k--) for (let s = 0, from = ways[k - 1], to = ways[k]; s < from.length; s++) if (from[s]) to[s + r] += from[s];
  const middle = n * (N + 1), off = Math.abs(sum(few) - middle);
  let total = 0, far = 0;
  ways[n].forEach((w, s) => { total += w; if (Math.abs(s - middle) >= off) far += w; });
  return { p: far / total, above: (sum(a) - a.length * (a.length + 1)) / 2 / (a.length * b.length) };
}

// Every style in every group that has at least `min` posts, and as many others to compare them with; the clearest first.
// `clear` is stricter than 95 % for each comparison: with eight styles and a look every day, that rule finds a "winner" among
// equally good posts within three months in 95 of 100 cases. Holm's correction for the number of comparisons with
// alpha = 0.01 leaves 6 of 100, and a style that really doubles the views is still found in 83 of 100 (simulated, 3 posts a day).
export function compareStyles(posts, { min = 5, alpha = 0.01, skip = "other" } = {}) {
  const rows = [], known = posts.filter((p) => p.style && Number.isFinite(p.value));
  for (const group of new Set(known.map((p) => p.group))) {
    const all = known.filter((p) => p.group === group);
    for (const style of new Set(all.map((p) => p.style))) {
      const own = all.filter((p) => p.style === style).map((p) => p.value), rest = all.filter((p) => p.style !== style).map((p) => p.value);
      if (style === skip || own.length < min || rest.length < min) continue;
      rows.push({ group, style, count: own.length, others: rest.length, median: median(own), otherMedian: median(rest), ...rankTest(own, rest) });
    }
  }
  rows.sort((a, b) => a.p - b.p);
  let clear = true;
  return rows.map((r, i) => ({ ...r, clear: (clear &&= r.p <= alpha / (rows.length - i)) }));
}
