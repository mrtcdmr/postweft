// elapsedVideoTimeRatio and audienceWatchRatio are fractions, not seconds or percentages.
// A downward interval can also mean a skip. Never infer a viewer's exact exit time.
export function retention(duration, scenes, rows) {
  if (!Number.isFinite(duration) || duration <= 0 || !Array.isArray(scenes) || scenes[0]?.at !== 0 ||
      scenes.some((s,i) => !Number.isFinite(s.at) || !s.label || s.at >= duration || (i && s.at <= scenes[i-1].at)))
    throw Error("Expected ordered scenes starting at zero and a positive duration");
  if (!Array.isArray(rows) || rows.length < 2) return { status:"pending", dips:[] };
  const points = rows.map(([x,y]) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0) throw Error("Invalid retention observation");
    return { at:x*duration, ratio:y };
  }).sort((a,b) => a.at-b.at);
  const dips = [];
  for (let i=1; i<points.length; i++) {
    const a=points[i-1], b=points[i];
    if (a.at === b.at) throw Error("Duplicate timestamp");
    const loss = (a.ratio-b.ratio)*100;
    if (loss < 0.005) continue;
    const labels = scenes.filter((s,j) => s.at <= b.at && (scenes[j+1]?.at ?? Infinity) > a.at).map(s => s.label);
    dips.push({from:+a.at.toFixed(2), to:+b.at.toFixed(2), points:+loss.toFixed(2), scenes:labels});
  }
  return { status:"observed", dips:dips.sort((a,b) => b.points-a.points).slice(0,3) };
}

function words(text, locale) {
  return new Set(String(text || "").toLocaleLowerCase(locale).normalize("NFC")
    .replace(/#[\p{L}\p{N}_]+/gu,"").match(/[\p{L}\p{N}]+/gu) || []);
}

export function reviewCatalog(items, {now=Date.now(), locale="en"}={}) {
  const ids=new Set();
  const visible=items.filter(v => v.public === true && Date.parse(v.published) <= now && !v.excluded);
  for (const v of visible) {
    if (!v.id || ids.has(v.id)) throw Error("Missing or duplicate video ID");
    ids.add(v.id);
  }
  return visible.map(v => {
    const title=words(v.title,locale), speech=words(v.scenes.map(s=>s.text).join(" "),locale);
    const opening=words(v.opening,locale);
    const keywords=[...title].filter(w=>w.length>=4 && !/^\d+$/.test(w));
    const missing=keywords.filter(w=>!speech.has(w));
    const topics=new Set(v.topics || []);
    const related=visible.filter(o=>o.id!==v.id && Date.parse(o.published)<Date.parse(v.published))
      .map(o=>({id:o.id, common:[...topics].filter(x=>o.topics?.includes(x))}))
      .filter(o=>o.common.length).sort((a,b)=>b.common.length-a.common.length).slice(0,3);
    const age=Math.floor((now-Date.parse(v.published))/86400000);
    return {id:v.id, age, related, revisit:age>=7 && v.evergreen===true,
      titleCheck:{ missing, openingMatches:keywords.filter(w=>opening.has(w)), missingNumbers:[...title].filter(w=>/^\d+$/.test(w) && !speech.has(w)) },
      retention:retention(v.duration,v.scenes,v.curve), communityDraft:v.question || null};
  });
}
