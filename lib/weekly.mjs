// Compare caption/title openings only within one platform, format and metric.
// Two examples per group are enough to propose a trial, not to claim causation.
export function weeklyExperiment(posts, platform) {
  const groups = new Map();
  for (const p of posts) {
    if (p.platform !== platform || !p.kind || !p.text?.trim()) continue;
    const key = p.kind;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const candidates = [];
  for (const [kind, rows] of groups) {
    for (const metric of ["views", "reach"]) {
      const samples = rows.filter(p => Number.isFinite(p[metric]) && p[metric] >= 0);
      const short = [], long = [];
      for (const p of samples) {
        const opening = p.text.trim().split(/[\r\n]/)[0];
        ([...opening].length <= 60 ? short : long).push(p[metric]);
      }
      if (short.length < 2 || long.length < 2) continue;
      const mean = values => Math.round(values.reduce((a, b) => a + b, 0) / values.length);
      candidates.push({ platform, kind, metric, shortCount: short.length, longCount: long.length,
        shortAverage: mean(short), longAverage: mean(long) });
    }
  }
  const best = candidates.sort((a, b) => (b.shortCount + b.longCount) - (a.shortCount + a.longCount))[0];
  if (!best) return { platform, comparable: false, message: `${platform}: Too little comparable data. Try short and long opening lines on the same format. Collect at least two posts in each group with the same metric.` };
  const direction = best.shortAverage === best.longAverage ? "Alternate both opening lengths" :
    best.shortAverage > best.longAverage ? "Test a shorter opening" : "Test a longer opening";
  const label = platform === "youtube" ? "titles" : "first lines";
  return { ...best, comparable: true, message: `${platform} · ${best.kind}: short ${label} (up to 60 characters, n=${best.shortCount}) averaged ${best.shortAverage} ${best.metric}; longer ones (n=${best.longCount}) averaged ${best.longAverage}. ${direction} next week on a similar topic at a similar time. Compare ${best.metric} at the same age after publishing.` };
}
