// Official Instagram Graph API and Threads API calls (no browser automation, no scraping).
// Tokens: INSTAGRAM_TOKEN and THREADS_TOKEN in the .env file of the data directory.
import { config, env } from "./config.mjs";

const BASE = {
  instagram: config.instagram?.apiBase || "https://graph.facebook.com/v23.0",
  threads: config.threads?.apiBase || "https://graph.threads.net/v1.0",
};
const TOKEN = { instagram: env.INSTAGRAM_TOKEN, threads: env.THREADS_TOKEN };
export const IG_USER = config.instagram?.userId;
export const IG_DM_TOKEN = env.INSTAGRAM_DM_TOKEN || env.INSTAGRAM_TOKEN;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function api(platform, method, path, params = {}, body, { token } = {}) {
  const auth = token || TOKEN[platform];
  if (!auth) throw new Error(`${platform}: token missing in .env`);
  const u = new URL(BASE[platform] + path);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  const r = await fetch(u, {
    method,
    headers: { Authorization: "Bearer " + auth, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(120000),
  });
  const j = await r.json();
  if (j.error) throw Object.assign(new Error(`${platform} ${path}: ${j.error.message}`), { noAnswer: r.status >= 500 });
  return j;
}

// Reads a list page by page until it ends, `enough` says so or `pages` are read.
export async function apiList(platform, path, params = {}, { pages = 6, enough = () => false, ...opt } = {}) {
  const rows = [];
  for (let after, i = 0; i < pages; i++) {
    const r = await api(platform, "GET", path, { ...params, after }, undefined, opt);
    rows.push(...(r.data || []));
    after = r.paging?.cursors?.after;
    if (!after || !r.paging.next || enough(r.data)) break;
  }
  return rows;
}

// What became of a container: { code: "IN_PROGRESS" | "FINISHED" | "PUBLISHED" | "ERROR" | "EXPIRED", detail }
export async function containerState(platform, id) {
  const s = await api(platform, "GET", "/" + id, { fields: platform === "instagram" ? "status_code,status" : "status,error_message" });
  return { code: s.status_code || s.status, detail: s.error_message || s.status };
}

// Polls a container until its media is processed (videos can take several minutes) and returns its state. Now and then
// one of these questions fails; only the third failure in a row counts.
export async function processed(platform, id, tries) {
  for (let i = 1, lost = 0; ; i++) {
    try {
      const s = await containerState(platform, id);
      if (s.code !== "IN_PROGRESS" || i >= tries) return s;
      lost = 0;
    } catch (e) { if (++lost >= 3 || i >= tries) throw e; }
    await sleep(15000);
  }
}

export async function waitReady(platform, id, tries = 160) {
  const { code, detail } = await processed(platform, id, tries);
  if (code === "ERROR" || code === "EXPIRED") throw new Error(`processing failed: ${detail}`);
  if (code === "IN_PROGRESS") throw new Error("media was not processed in time");
}

// Carousel limits (items per post). Instagram: 2-10 (Meta has started to allow more; 10 is the safe documented limit).
export const CAROUSEL_LIMITS = { instagram: [2, 10], threads: [2, 20] };
const isVideo = (u) => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u);

// Carousel: one child container per item (videos must finish processing), then the carousel container.
async function createCarousel(platform, { caption, items, topicTag, alt, label }) {
  const [min, max] = CAROUSEL_LIMITS[platform];
  if (items.length < min || items.length > max) throw new Error(`${platform} carousel needs ${min}-${max} items, got ${items.length}`);
  const children = [];
  for (const [i, url] of items.entries()) {
    const v = isVideo(url);
    const p = platform === "instagram"
      ? { is_carousel_item: "true", ...(v ? { media_type: "VIDEO", video_url: url } : { image_url: url, alt_text: alt[i] || null }) }
      : { is_carousel_item: "true", media_type: v ? "VIDEO" : "IMAGE", ...(v ? { video_url: url } : { image_url: url }), alt_text: alt[i] || null };
    const id = (await api(platform, "POST", platform === "instagram" ? `/${IG_USER}/media` : "/me/threads", p)).id;
    if (v) await waitReady(platform, id);
    children.push(id);
  }
  const p = platform === "instagram"
    ? { media_type: "CAROUSEL", children: children.join(","), caption, ...label } // the label only here, not on its pictures
    : { media_type: "CAROUSEL", children: children.join(","), text: caption, ...label, ...(topicTag ? { topic_tag: topicTag.replace(/[.&]/g, "") } : {}) };
  return (await api(platform, "POST", platform === "instagram" ? `/${IG_USER}/media` : "/me/threads", p)).id;
}

// Instagram Trial Reels graduation strategies: shown to non-followers first, then graduated manually or by performance.
export const TRIAL_STRATEGIES = { manual: "MANUAL", auto: "SS_PERFORMANCE" };
export function trialParams(trial) {
  if (!trial) return null;
  const s = String(trial).trim();
  const strategy = TRIAL_STRATEGIES[s.toLowerCase()] || (Object.values(TRIAL_STRATEGIES).includes(s) ? s : null);
  if (!strategy) throw new Error(`invalid trial mode "${trial}" (use "manual" or "auto")`);
  return { graduation_strategy: strategy };
}

// Create a container (step 1). Returns the container id.
// kind "carousel" takes items: [public URL, ...] (images and/or videos).
// trial ("manual" | "auto") creates an Instagram Trial Reel (uses JSON body as required for nested trial_params).
// alt: what the picture shows; a carousel takes a list in the order of its items. aiLabel: true puts the "AI info" label on it.
export async function createContainer(platform, kind, { caption = "", videoUrl, imageUrl, coverUrl, topicTag, items, trial, alt, aiLabel } = {}) {
  if (trial && (platform !== "instagram" || kind !== "reel")) throw new Error("trial reels are only supported for Instagram reels");
  const label = aiLabel ? { [platform === "instagram" ? "is_ai_generated" : "is_made_with_ai"]: "true" } : {};
  alt = [alt || []].flat();
  if (kind === "carousel") return createCarousel(platform, { caption, items: items || [], topicTag, alt, label });
  if (platform === "instagram") {
    if (kind === "reel" && trial) {
      const body = { media_type: "REELS", video_url: videoUrl, caption, trial_params: trialParams(trial), ...(aiLabel ? { is_ai_generated: true } : {}) };
      if (coverUrl) body.cover_url = coverUrl;
      return (await api("instagram", "POST", `/${IG_USER}/media`, {}, body)).id;
    }
    const p = kind === "reel" ? { media_type: "REELS", video_url: videoUrl, caption, share_to_feed: "true", cover_url: coverUrl }
      : kind === "story" ? { media_type: "STORIES", ...(videoUrl ? { video_url: videoUrl } : { image_url: imageUrl }) }
      : kind === "image" ? { image_url: imageUrl, caption, alt_text: alt[0] || null }
      : null;
    if (!p) throw new Error(`instagram does not support kind "${kind}"`);
    return (await api("instagram", "POST", `/${IG_USER}/media`, { ...p, ...label })).id;
  }
  const p = kind === "text" ? { media_type: "TEXT", text: caption }
    : { ...(videoUrl ? { media_type: "VIDEO", video_url: videoUrl } : { media_type: "IMAGE", image_url: imageUrl }), text: caption, alt_text: alt[0] || null };
  if (topicTag) p.topic_tag = topicTag.replace(/[.&]/g, "");
  return (await api("threads", "POST", "/me/threads", { ...p, ...label })).id;
}

// The newest posts of the account: { id, link, text, at }. Stories have a list of their own, without texts.
export async function newestPosts(platform, kind) {
  const path = platform === "threads" ? "/me/threads" : `/${IG_USER}/${kind === "story" ? "stories" : "media"}`;
  const text = platform === "threads" ? "text" : "caption";
  const { data = [] } = await api(platform, "GET", path, { fields: `id,timestamp,permalink,${text}`, limit: 10 });
  return data.map((p) => ({ id: p.id, link: p.permalink || "", text: p[text] || "", at: Date.parse(p.timestamp) }));
}

// Publish a ready container (step 2). Returns { id, link }.
export async function publishContainer(platform, containerId) {
  const r = platform === "instagram"
    ? await api("instagram", "POST", `/${IG_USER}/media_publish`, { creation_id: containerId })
    : await api("threads", "POST", "/me/threads_publish", { creation_id: containerId });
  let link = "";
  try { link = (await api(platform, "GET", "/" + r.id, { fields: "permalink" })).permalink; } catch { /* optional */ }
  return { id: r.id, link };
}
