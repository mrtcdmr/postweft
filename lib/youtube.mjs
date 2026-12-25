// YouTube Data API v3 (official): upload Shorts, read and answer comments on your own videos, read statistics.
// Keys in .env: YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET (a Google Cloud OAuth "Desktop app" client) and
// YOUTUBE_REFRESH_TOKEN (written by `node bin/connect.mjs youtube`). Videos are uploaded straight from disk, so no
// public media URL is needed.
import { statSync, readFileSync } from "node:fs";
import { config, env } from "./config.mjs";

export const YT_SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.force-ssl"];
const API = "https://www.googleapis.com/youtube/v3";
let cached = null;

export async function googleToken(body) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.YOUTUBE_CLIENT_ID || "", client_secret: env.YOUTUBE_CLIENT_SECRET || "", ...body }),
    signal: AbortSignal.timeout(30000),
  });
  const j = await r.json();
  if (j.error) throw new Error(`youtube login: ${j.error_description || j.error}`);
  return j;
}

async function accessToken() {
  if (cached && cached.until > Date.now() + 60e3) return cached.token;
  for (const k of ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"])
    if (!env[k]) throw new Error(`youtube: ${k} missing in .env${k === "YOUTUBE_REFRESH_TOKEN" ? " (run: node bin/connect.mjs youtube)" : ""}`);
  const j = await googleToken({ grant_type: "refresh_token", refresh_token: env.YOUTUBE_REFRESH_TOKEN });
  cached = { token: j.access_token, until: Date.now() + (j.expires_in || 3600) * 1000 };
  return cached.token;
}

export async function yt(method, path, params = {}, body) {
  const u = new URL(API + path);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  const r = await fetch(u, {
    method,
    headers: { authorization: "Bearer " + (await accessToken()), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60000),
  });
  const j = r.status === 204 ? {} : await r.json();
  if (j.error) throw Object.assign(new Error(`youtube ${path}: ${j.error.message}`), { noAnswer: r.status >= 500 });
  return j;
}

// Reads a list page by page (at most `pages`).
export async function ytList(path, params, pages = 4) {
  const rows = [];
  for (let pageToken, i = 0; i < pages; i++) {
    const r = await yt("GET", path, { ...params, pageToken });
    rows.push(...(r.items || []));
    pageToken = r.nextPageToken;
    if (!pageToken) break;
  }
  return rows;
}

// Title: max 100 characters, no < or > (YouTube rejects them). Description: max 5000 bytes.
export const ytTitle = (s) => String(s || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
export const ytDescription = (s) => { let d = String(s || "").replace(/[<>]/g, ""); while (Buffer.byteLength(d) > 5000) d = d.slice(0, -20); return d; };

// Uploads a video (resumable upload, one request for the bytes). publishAt (ISO time in the future) keeps it
// private until then and YouTube publishes it on time by itself. Returns { id, link, privacy }.
// started(session) gets the address of the upload before the first byte is sent. With this session a later call finds out
// whether the video has arrived, and goes on where the bytes stopped, instead of making a second video. With onlyAsk it
// sends nothing: null when the video has not arrived.
export async function uploadShort(file, { title, description, publishAt, aiLabel, session, started = () => {}, onlyAsk = false }) {
  const yc = config.youtube || {};
  const status = publishAt
    ? { privacyStatus: "private", publishAt, selfDeclaredMadeForKids: !!yc.madeForKids }
    : { privacyStatus: yc.privacy || "public", selfDeclaredMadeForKids: !!yc.madeForKids };
  if (aiLabel) status.containsSyntheticMedia = true; // "How this content was made" on YouTube
  const meta = { snippet: { title: ytTitle(title), description: ytDescription(description), categoryId: String(yc.categoryId || "22"), ...(yc.language ? { defaultLanguage: yc.language, defaultAudioLanguage: yc.language } : {}) }, status };
  const size = statSync(file).size;
  const put = (headers, body, ms) => fetch(session, { method: "PUT", redirect: "manual", headers, body, signal: AbortSignal.timeout(ms) });
  let r, from = 0;
  if (session) {
    r = await put({ "content-range": `bytes */${size}`, "content-length": "0" }, undefined, 60000);
    if (r.status === 308) from = Number(/-(\d+)$/.exec(r.headers.get("range") || "")?.[1] ?? -1) + 1; // so much has arrived
    else if (!r.ok && r.status < 500) session = null; // YouTube has forgotten this upload
    if (from >= size) throw Object.assign(new Error("youtube is still busy with the upload"), { noAnswer: true });
  }
  if (onlyAsk && (!session || r.status === 308)) return null;
  if (!session) {
    const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
      method: "POST",
      headers: { authorization: "Bearer " + (await accessToken()), "content-type": "application/json; charset=UTF-8", "x-upload-content-type": "video/mp4", "x-upload-content-length": String(size) },
      body: JSON.stringify(meta),
      signal: AbortSignal.timeout(60000),
    });
    session = init.headers.get("location");
    if (!init.ok || !session) throw new Error(`youtube upload start ${init.status}: ${(await init.text()).slice(0, 200)}`);
    started(session);
    r = null;
  }
  if (!r || r.status === 308) {
    const bytes = readFileSync(file).subarray(from);
    r = await put({ "content-type": "video/mp4", "content-length": String(bytes.length), ...(from ? { "content-range": `bytes ${from}-${size - 1}/${size}` } : {}) }, bytes, 15 * 60e3);
  }
  const j = await r.json();
  if (j.error || !j.id) throw Object.assign(new Error(`youtube upload: ${j.error?.message || r.status}`), { noAnswer: r.status >= 500 || r.status === 308 });
  return { id: j.id, link: `https://youtube.com/shorts/${j.id}`, privacy: j.status?.privacyStatus };
}

// Gives a scheduled video another time, or none (null): then it stays private on the channel. Everything else keeps its
// value, because YouTube deletes what an update leaves out. Returns false when the video is no longer there.
export async function reschedule(id, publishAt) {
  const { status } = (await yt("GET", "/videos", { part: "status", id })).items?.[0] || {};
  if (!status) return false;
  if (status.privacyStatus !== "private") throw new Error("YouTube has already published it.");
  const { embeddable, license, publicStatsViewable, selfDeclaredMadeForKids, containsSyntheticMedia } = status;
  await yt("PUT", "/videos", { part: "status" }, { id, status: { embeddable, license, publicStatsViewable, selfDeclaredMadeForKids, containsSyntheticMedia, privacyStatus: "private", ...(publishAt ? { publishAt } : {}) } });
  return true;
}

// My channel id and the playlist that holds my uploads
export async function myChannel() {
  const c = (await yt("GET", "/channels", { part: "id,contentDetails", mine: "true" })).items?.[0];
  if (!c) throw new Error("youtube: no channel on this account");
  return { id: c.id, uploads: c.contentDetails.relatedPlaylists.uploads };
}

export async function recentVideos(limit = 15) {
  const ch = await myChannel();
  const items = await ytList("/playlistItems", { part: "contentDetails,snippet", playlistId: ch.uploads, maxResults: Math.min(limit, 50) }, Math.ceil(limit / 50));
  return { channel: ch, videos: items.map((x) => ({ id: x.contentDetails.videoId, title: x.snippet.title, at: x.contentDetails.videoPublishedAt || x.snippet.publishedAt })) };
}

// Optional YouTube Analytics API. Only query an individual video in the signed-in channel.
export async function watchCurve(id, startDate, endDate) {
  if (!/^[\w-]{11}$/.test(id) || ![startDate,endDate].every(s => /^\d{4}-\d{2}-\d{2}$/.test(s)) || startDate > endDate)
    throw Error("Expected video ID and ISO dates");
  const params = new URLSearchParams({ids:"channel==MINE", startDate, endDate,
    dimensions:"elapsedVideoTimeRatio", metrics:"audienceWatchRatio", filters:"video=="+id, sort:"elapsedVideoTimeRatio"});
  const res = await fetch("https://youtubeanalytics.googleapis.com/v2/reports?"+params, {
    headers:{Authorization:"Bearer "+await accessToken()},signal:AbortSignal.timeout(30000)});
  if (!res.ok) throw Error("YouTube Analytics " + res.status + ". Check API access and yt-analytics.readonly.");
  return (await res.json()).rows || [];
}
