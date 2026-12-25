import { config } from "./config.mjs";
import { yt, recentVideos } from "./youtube.mjs";
import { api, IG_USER } from "./meta.mjs";
import { publicVideos } from "./tiktok.mjs";
import { readQueue } from "./queue.mjs";
import { instagramShortcode } from "./analyze.mjs";
import { due, key } from "./adaptive.mjs";
import { openingRow } from "./openings.mjs";

async function youtube() {
  const { videos } = await recentVideos(50);
  if (!videos.length) return [];
  const { items } = await yt("GET", "/videos", { part: "snippet,statistics,status", id: videos.map(v => v.id).join(",") });
  return items.filter(v => v.status?.privacyStatus === "public").map(v => ({
    platform: "youtube", id: v.id, at: v.snippet.publishedAt, opening: v.snippet.title,
    kind: config.adaptive?.youtubeKind, views: Number(v.statistics?.viewCount),
    likes: Number(v.statistics?.likeCount), comments: Number(v.statistics?.commentCount),
  }));
}

async function meta(platform, state, now, problems) {
  const ig = platform === "instagram";
  const queued = ig ? readQueue().filter(p => p.platform === "instagram" && p.trial && p.status === "published") : [];
  const trials = new Set(queued.map(p => instagramShortcode(p.link)).filter(Boolean));
  const { data } = await api(platform, "GET", ig ? "/" + IG_USER + "/media" : "/me/threads",
    { fields: "id,timestamp,media_type,permalink," + (ig ? "caption,media_product_type" : "text"), limit: 50 });
  // The openings of a test are a group of their own ("trial"): non-followers see them, so they say nothing about normal Reels.
  const posts = [], rows = queued.filter(p => p.test && p.mediaId).map(p => ({ platform, id: p.mediaId, at: p.publishedAt,
    opening: p.caption, kind: "trial", test: p.test.name, variant: p.test.opening }));
  for (const m of data) {
    if (ig && (m.media_product_type !== "REELS" || trials.has(instagramShortcode(m.permalink)) || rows.some(p => p.id === m.id))) continue;
    rows.push({ platform, id: m.id, at: m.timestamp, opening: ig ? m.caption : m.text,
      kind: ig ? "reel" : ({ TEXT_POST: "text", IMAGE: "image", VIDEO: "video" })[m.media_type] });
  }
  for (const p of rows) {
    if (!p.kind || !due(state, p, now)) continue;
    const m = { id: p.id }, base = "views,reach,likes,comments,shares,saved";
    const sets = ig ? [base + ",ig_reels_avg_watch_time,reels_skip_rate", base + ",ig_reels_avg_watch_time", base]
      : ["views,likes,replies,reposts,quotes,shares", "views,likes,replies,reposts,quotes"];
    for (const metric of sets) {
      try {
        const r = await api(platform, "GET", "/" + m.id + "/insights", { metric });
        const v = Object.fromEntries(r.data.map(x => [x.name, x.total_value?.value ?? x.values?.at(-1)?.value]));
        posts.push({ ...p, ...v, avgSeconds: v.ig_reels_avg_watch_time / 1000, skipRate: openingRow("", v).skipRate ?? undefined });
        break;
      } catch { if (metric === sets.at(-1)) problems.push(platform + " insights unavailable for " + m.id); }
    }
  }
  return posts;
}

export async function collect(state, now, problems) {
  const posts = [];
  for (const platform of ["youtube","instagram","threads","tiktok"]) {
    if (!config[platform] || (platform === "tiktok" && !config.adaptive?.tiktok)) continue;
    try {
      const rows = await (platform === "youtube" ? youtube() : platform === "tiktok" ? publicVideos() : meta(platform, state, now, problems));
      for (const p of rows) {
        const tag = config.adaptive?.posts?.[key(p)] || {};
        if (tag.exclude) continue;
        if (platform === "youtube" && !tag.kind && !p.kind) {
          problems.push("Set adaptive.posts[" + key(p) + "].kind or youtubeKind");
          continue;
        }
        posts.push({ ...p, kind: tag.kind ?? p.kind, opening: tag.opening ?? p.opening, variant: tag.variant ?? p.variant });
      }
    } catch { problems.push(platform + " unavailable. Check connection and insights scopes."); }
  }
  return posts;
}
