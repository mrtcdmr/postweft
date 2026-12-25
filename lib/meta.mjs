// Official Instagram Graph API, Threads API and Facebook Pages API calls (no browser automation, no scraping).
// Tokens: INSTAGRAM_TOKEN, THREADS_TOKEN and FACEBOOK_PAGE_TOKEN in the .env file of the data directory. Without the last one
// INSTAGRAM_TOKEN is used, because that often is the Page access token of the same Page.
import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { config, env } from "./config.mjs";
import { firstLink } from "./text.mjs";

const BASE = {
  instagram: config.instagram?.apiBase || "https://graph.facebook.com/v23.0",
  threads: config.threads?.apiBase || "https://graph.threads.net/v1.0",
  facebook: config.facebook?.apiBase || "https://graph.facebook.com/v27.0",
};
const TOKEN = { instagram: env.INSTAGRAM_TOKEN, threads: env.THREADS_TOKEN, facebook: env.FACEBOOK_PAGE_TOKEN || env.INSTAGRAM_TOKEN };
export const IG_USER = config.instagram?.userId;
export const FB_PAGE = config.facebook?.pageId;
export const IG_DM_TOKEN = env.INSTAGRAM_DM_TOKEN || env.INSTAGRAM_TOKEN;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function api(platform, method, path, params = {}, body, { token } = {}) {
  const auth = token || TOKEN[platform];
  if (!auth) throw new Error(`${platform}: token missing in .env`);
  if (platform === "facebook" && !FB_PAGE) throw new Error("facebook.pageId is missing in config.json");
  const u = new URL(BASE[platform] + path), form = body instanceof FormData;
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  const r = await fetch(u, {
    method,
    headers: { Authorization: "Bearer " + auth, ...(body && !form ? { "Content-Type": "application/json" } : {}) },
    body: body && !form ? JSON.stringify(body) : body,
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

// What became of a container: { code: "IN_PROGRESS" | "FINISHED" | "PUBLISHED" | "ERROR" | "EXPIRED", detail, id, link }
// Only a Facebook Reel has the last two.
export async function containerState(platform, id) {
  if (platform === "facebook") return pageState(id);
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

// ---- Facebook Page. It takes the files themselves, so they need no public address. Nothing is visible before it is published.

const remote = (file) => /^https?:\/\//.test(file);
const reelOf = (container) => /^reel:(.+)/.exec(container)?.[1];

// Returns the container: "reel:<video id>", the ids of the pictures ("12,13"), or "" for a text, which needs no preparing.
async function uploadToPage(kind, files, alt) {
  if (kind === "text") return "";
  if (kind === "reel") {
    const [file] = files, { video_id: id, upload_url: url } = await api("facebook", "POST", `/${FB_PAGE}/video_reels`, {}, { upload_phase: "start" });
    const r = await fetch(url, {
      method: "POST",
      headers: { Authorization: "OAuth " + TOKEN.facebook, ...(remote(file) ? { file_url: file } : { offset: "0", file_size: String(statSync(file).size) }) },
      body: remote(file) ? undefined : readFileSync(file),
      signal: AbortSignal.timeout(15 * 60e3),
    });
    const j = await r.json();
    if (!j.success) throw Object.assign(new Error(`facebook upload: ${j.debug_info?.message || j.error?.message || `HTTP ${r.status}`}`), { noAnswer: r.status >= 500 });
    return "reel:" + id;
  }
  if (!["image", "carousel"].includes(kind)) throw new Error(`facebook does not support kind "${kind}"`);
  const ids = [];
  for (const [i, file] of files.entries()) {
    const form = new FormData();
    form.set("published", "false");
    if (alt[i]) form.set("alt_text_custom", alt[i]);
    if (remote(file)) form.set("url", file); else form.set("source", new Blob([readFileSync(file)]), basename(file));
    ids.push((await api("facebook", "POST", `/${FB_PAGE}/photos`, {}, form)).id);
  }
  return ids.join(",");
}

async function pageState(container) {
  const id = reelOf(container);
  if (!id) return { code: "FINISHED" }; // pictures and texts have no state
  const { status: s = {} } = await api("facebook", "GET", "/" + id, { fields: "status" }), out = s.publishing_phase || {};
  const broken = [s.uploading_phase, s.processing_phase, out].find((p) => p && (p.status === "error" || p.error || p.errors?.length));
  const code = s.video_status === "expired" ? "EXPIRED" : broken || ["error", "upload_failed"].includes(s.video_status) ? "ERROR"
    : (out.publish_status ? out.publish_status.startsWith("publish") : /^complete/.test(out.status)) ? "PUBLISHED"
    : ["uploading", "processing"].includes(s.video_status) ? "IN_PROGRESS" : "FINISHED";
  return { code, detail: broken?.error?.message || broken?.errors?.[0]?.message || s.video_status, id, link: "https://www.facebook.com/reel/" + id };
}

async function publishOnPage(container, { caption = "", aiLabel }) {
  const id = reelOf(container);
  if (id) {
    await api("facebook", "POST", `/${FB_PAGE}/video_reels`, {}, { upload_phase: "finish", video_id: id, video_state: "PUBLISHED", description: caption, ...(aiLabel ? { is_ai_generated: true } : {}) });
    return null;
  }
  const photos = container.split(",").filter(Boolean), link = photos.length ? "" : firstLink(caption);
  return api("facebook", "POST", `/${FB_PAGE}/feed`, {}, { message: caption, ...(photos.length ? { attached_media: photos.map((p) => ({ media_fbid: p })) } : {}), ...(link ? { link } : {}) });
}

// Pictures and texts on a Page take the "AI info" label only when they are out (Graph API 27 and later).
export const labelPost = (id) => api("facebook", "POST", "/" + id, {}, { is_ai_generated: true });

// ---- Instagram and Threads

// Carousel limits (items per post). Instagram: 2-10 (Meta has started to allow more; 10 is the safe documented limit).
export const CAROUSEL_LIMITS = { instagram: [2, 10], threads: [2, 20], facebook: [2, 10] };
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
// Facebook gets files instead of URLs, and its caption and label come with publishContainer.
export async function createContainer(platform, kind, { caption = "", videoUrl, imageUrl, coverUrl, topicTag, items, trial, alt, aiLabel } = {}) {
  if (trial && (platform !== "instagram" || kind !== "reel")) throw new Error("trial reels are only supported for Instagram reels");
  const label = aiLabel ? { [platform === "instagram" ? "is_ai_generated" : "is_made_with_ai"]: "true" } : {};
  alt = [alt || []].flat();
  if (platform === "facebook") return uploadToPage(kind, items?.length ? items : [videoUrl || imageUrl], alt);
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
  const [path, text, time, link] = platform === "facebook" ? [`/${FB_PAGE}/published_posts`, "message", "created_time", "permalink_url"]
    : platform === "threads" ? ["/me/threads", "text", "timestamp", "permalink"]
    : [`/${IG_USER}/${kind === "story" ? "stories" : "media"}`, "caption", "timestamp", "permalink"];
  const { data = [] } = await api(platform, "GET", path, { fields: `id,${time},${link},${text}`, limit: 10 });
  return data.map((p) => ({ id: p.id, link: p[link] || "", text: p[text] || "", at: Date.parse(p[time]) }));
}

// Publish a ready container (step 2). Returns { id, link }, or null for a Facebook Reel: it appears when Facebook has
// processed it, and containerState tells when that is.
export async function publishContainer(platform, containerId, { caption, aiLabel } = {}) {
  const r = platform === "facebook" ? await publishOnPage(containerId, { caption, aiLabel })
    : platform === "instagram" ? await api("instagram", "POST", `/${IG_USER}/media_publish`, { creation_id: containerId })
    : await api("threads", "POST", "/me/threads_publish", { creation_id: containerId });
  if (!r) return null;
  const field = platform === "facebook" ? "permalink_url" : "permalink";
  let link = "";
  try { link = (await api(platform, "GET", "/" + r.id, { fields: field }))[field]; } catch { /* optional */ }
  return { id: r.id, link };
}
