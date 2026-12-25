// The pretend platforms of the publishing tests: test/publish.test.mjs and test/publish-video.test.mjs use them.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

// A fake of the platforms. world.json holds what is on them, and "faults": which request goes wrong, how and how often.
//   lost: it arrives, but the answer does not   unreachable: it does not arrive   error page: a gateway answers instead
const FAKE = `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const dir = process.env.POSTWEFT_HOME, load = () => JSON.parse(readFileSync(dir + "/world.json", "utf8")), save = (w) => writeFileSync(dir + "/world.json", JSON.stringify(w));
const RealDate = Date, shift = load().minutes * 60e3, wait = setTimeout;
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [RealDate.now() + shift])); } static now() { return RealDate.now() + shift; } };
globalThis.setTimeout = (f, ms, ...a) => wait(f, ms > 1000 ? 0 : ms, ...a);
const fail = (message) => ({ error: { message } }), stamp = () => new Date().toISOString().replace(/\\.\\d+Z/, "+0000");
function meta(w, kind, method, path, q, body) {
  const val = (k) => q.get(k) ?? body?.[k], list = w[kind] ||= { made: 0, containers: {}, posts: [] }, id = path.slice(1);
  if (method === "POST" && /^\\/(brand\\/media|me\\/threads)$/.test(path)) {
    list.containers["c" + ++list.made] = { text: val("caption") ?? val("text") ?? "", story: val("media_type") === "STORIES", trial: !!body?.trial_params, busy: w.busy || 0, media: val("video_url") || val("image_url") };
    return { id: "c" + list.made };
  }
  if (method === "POST") {
    const c = list.containers[val("creation_id")];
    if (!c || c.gone) return fail("Param creation_id must be a valid media container");
    if (c.out) return fail("The media with id " + val("creation_id") + " has already been published");
    c.out = "m-" + val("creation_id");
    list.posts.unshift({ id: c.out, timestamp: stamp(), permalink: "https://" + kind + ".example/p/" + c.out, caption: c.text, text: c.text, hidden: c.trial, story: c.story });
    return { id: c.out };
  }
  if (/^\\/(brand\\/(media|stories)|me\\/threads)$/.test(path)) return { data: list.posts.filter((p) => !p.hidden && p.story === path.endsWith("stories")).slice(0, Number(q.get("limit"))) };
  if (list.containers[id]) {
    const c = list.containers[id];
    if (c.gone) return fail("Unsupported get request. Object with ID '" + id + "' does not exist");
    const code = c.out ? "PUBLISHED" : c.broken ? "ERROR" : c.busy-- > 0 ? "IN_PROGRESS" : "FINISHED";
    return kind === "instagram" ? { status_code: code, status: code + ": details" } : { status: code };
  }
  return list.posts.find((p) => p.id === id) || fail("unexpected " + method + " " + path);
}
const own = (w, id) => w.videos.find((v) => v.id === id);
const seen = (v) => ({ id: v.id, status: { selfDeclaredMadeForKids: false, privacyStatus: v.publishAt && Date.parse(v.publishAt) > Date.now() || v.locked ? "private" : v.publishAt ? "public" : v.privacy, ...(v.rejected ? { uploadStatus: "rejected", rejectionReason: v.rejected } : {}) } });
function youtube(w, method, path, q, body, headers, raw) {
  w.videos ||= []; w.sessions ||= {};
  if (path === "/upload/youtube/v3/videos") {
    const id = "up" + (Object.keys(w.sessions).length + 1);
    w.sessions[id] = { meta: body, size: Number(headers.get("x-upload-content-length")), got: 0 };
    return new Response("", { status: 200, headers: { location: "https://upload.example/" + id } });
  }
  if (path === "/youtube/v3/videos" && method === "GET") { const v = own(w, q.get("id")); return { items: v ? [seen(v)] : [] }; }
  if (path === "/youtube/v3/videos" && method === "PUT") { const v = own(w, body.id); v.privacy = body.status.privacyStatus; v.publishAt = body.status.publishAt; v.kids = body.status.selfDeclaredMadeForKids; return seen(v); }
  return fail("unexpected " + method + " " + path);
}
function upload(w, path, headers, raw) {
  const s = w.sessions[path.slice(1)], range = headers.get("content-range") || "";
  if (!s || s.gone) return new Response("Not Found", { status: 404 });
  const state = () => s.video ? Response.json(seen(own(w, s.video))) : new Response(null, { status: 308, headers: s.got ? { range: "bytes=0-" + (s.got - 1) } : {} });
  if (range.startsWith("bytes */")) return state();
  const from = Number(/bytes (\\d+)-/.exec(range)?.[1] || 0);
  if (from !== s.got) return new Response("wrong offset " + from, { status: 400 });
  if (w.cut) { s.got += w.cut; delete w.cut; save(w); throw new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }); }
  s.got += raw.length; s.bytes = (s.bytes || "") + Buffer.from(raw).toString();
  if (s.got !== s.size) return state();
  s.video = "video" + (w.videos.length + 1);
  w.videos.push({ id: s.video, title: s.meta.snippet.title, privacy: s.meta.status.privacyStatus, publishAt: s.meta.status.publishAt, locked: w.locked });
  return state();
}
function tiktok(w, path, body) {
  if (path === "/v2/oauth/token/") return { access_token: "test", expires_in: 86400 };
  w.drafts ||= [];
  if (path.endsWith("/init/")) { w.drafts.push({ arrived: false }); return { data: { publish_id: "d" + w.drafts.length, upload_url: "https://tiktok-upload.example/" + w.drafts.length }, error: { code: "ok" } }; }
  return { data: { status: w.drafts[body.publish_id.slice(1) - 1].arrived ? "SEND_TO_USER_INBOX" : "PROCESSING_UPLOAD" }, error: { code: "ok" } };
}
function facebook(w, method, path, q, body, form) {
  const page = w.facebook ||= { videos: {}, photos: [], posts: [] }, id = path.slice(1), reel = page.videos[id], post = page.posts.find((p) => p.id === id);
  if (path === "/page/video_reels" && body.upload_phase === "start") {
    const video = "v" + (Object.keys(page.videos).length + 1);
    page.videos[video] = { asked: 0, broken: w.broken };
    return { video_id: video, upload_url: "https://facebook-upload.example/" + video };
  }
  if (path === "/page/video_reels") {
    const v = page.videos[body.video_id];
    Object.assign(v, { asked: v.asked + 1, state: body.video_state, text: body.description, label: body.is_ai_generated, busy: w.busy || 0 });
    return { success: true };
  }
  if (path === "/page/photos") {
    page.photos.push({ published: form.get("published"), alt: form.get("alt_text_custom"), file: form.get("source")?.name, size: form.get("source")?.size, url: form.get("url") });
    return { id: "p" + page.photos.length };
  }
  if (path === "/page/feed") {
    const { message, attached_media, link } = body, made = { id: "page_" + (page.posts.length + 1), created_time: stamp(), message, link, photos: attached_media?.map((x) => x.media_fbid) };
    page.posts.unshift({ ...made, permalink_url: "https://facebook.example/posts/" + made.id });
    return { id: made.id };
  }
  if (path === "/page/published_posts") return { data: page.posts.slice(0, Number(q.get("limit"))) };
  if (reel) {
    const out = reel.asked && !reel.broken && reel.busy-- <= 0, wait = { status: "not_started" }, busy = reel.asked && !reel.broken && !out;
    return { id, status: { video_status: out ? "ready" : busy ? "processing" : "upload_complete", uploading_phase: { status: "complete" },
      processing_phase: reel.asked && reel.broken ? { ...wait, error: { message: "Resolution too low." } } : out ? { status: "complete" } : busy ? { status: "in_progress" } : wait,
      publishing_phase: out ? { status: "complete", publish_status: "published" } : wait } };
  }
  if (post && method === "POST") { if (w.nolabel) return fail("The label is not available"); post.label = body.is_ai_generated; return { success: true }; }
  return post || fail("unexpected " + method + " " + path);
}
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url), method = init.method || "GET", headers = new Headers(init.headers), text = typeof init.body === "string" ? init.body : "";
  const body = text.startsWith("{") ? JSON.parse(text) : null, w = load(), call = method + " " + u.host + u.pathname;
  appendFileSync(dir + "/calls.jsonl", JSON.stringify({ call, query: Object.fromEntries(u.searchParams), body }) + "\\n");
  if (u.host === "ntfy.example" && method === "GET") return new Response((w.pressed || []).map((message) => JSON.stringify({ event: "message", message }) + "\\n").join(""));
  if (u.host === "ntfy.example") return Response.json({}, { status: w.offline ? 500 : 200 });
  if (w.offline) throw new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } });
  if (u.host === "oauth2.googleapis.com") return Response.json({ access_token: "test", expires_in: 3600 });
  const fault = (w.faults || []).find((f) => call.endsWith(f.call) && f.times !== 0);
  if (fault) { fault.times = (fault.times ?? 1) - 1; save(w); }
  if (fault?.how === "unreachable") throw new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
  if (fault?.how === "error page") return new Response("<html>502 Bad Gateway</html>", { status: 502 });
  let out;
  if (u.host === "upload.example") out = upload(w, u.pathname, headers, init.body);
  else if (u.host === "tiktok-upload.example") { w.drafts[u.pathname.slice(1) - 1].arrived = true; out = new Response(null, { status: 201 }); }
  else if (u.host === "facebook-upload.example") {
    Object.assign(w.facebook.videos[u.pathname.slice(1)], { bytes: init.body.length, size: headers.get("file_size"), offset: headers.get("offset"), auth: headers.get("authorization") });
    out = { success: true };
  } else if (u.host === "facebook.example") out = facebook(w, method, u.pathname, u.searchParams, body, init.body);
  else if (u.host === "open.tiktokapis.com") out = tiktok(w, u.pathname, body);
  else if (u.host === "www.googleapis.com") out = youtube(w, method, u.pathname, u.searchParams, body, headers);
  else out = meta(w, u.host.split(".")[0], method, u.pathname, u.searchParams, body);
  save(w);
  if (fault?.how === "lost") throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  return out instanceof Response ? out : Response.json(out);
};
`;
export const at = (minutes) => new Date(Date.now() + minutes * 60e3).toISOString().slice(0, 16);

export function setup(t, world = {}) {
  const home = mkdtempSync(join(tmpdir(), "postweft-publish-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const d of ["queue", "media"]) mkdirSync(join(home, d));
  const put = (file, data) => writeFileSync(join(home, file), typeof data === "string" ? data : JSON.stringify(data));
  const read = (file) => JSON.parse(readFileSync(join(home, file), "utf8"));
  put("world.json", { minutes: 0, ...world });
  put("fake.mjs", FAKE);
  put("video.mp4", "0123456789".repeat(10));
  put("photo.jpg", "photo");
  put("config.json", { timezone: "UTC", instagram: { userId: "brand", apiBase: "https://instagram.example" }, threads: { apiBase: "https://threads.example" }, facebook: { pageId: "page", apiBase: "https://facebook.example" }, youtube: {}, tiktok: {},
    notify: { ntfyServer: "https://ntfy.example/", ntfyTopic: "a-long-random-test-topic" }, media: { mode: "dir", dir: join(home, "media"), publicBaseUrl: "https://media.example" } });
  put(".env", "INSTAGRAM_TOKEN=x\nTHREADS_TOKEN=x\nFACEBOOK_PAGE_TOKEN=page-token\nYOUTUBE_CLIENT_ID=x\nYOUTUBE_CLIENT_SECRET=x\nYOUTUBE_REFRESH_TOKEN=x\nTIKTOK_CLIENT_KEY=x\nTIKTOK_CLIENT_SECRET=x\nTIKTOK_REFRESH_TOKEN=x\n");
  const run = (script = "bin/publish-queue.mjs", ...args) => spawnSync(process.execPath, ["--import", pathToFileURL(join(home, "fake.mjs")).href, script, ...args],
    { cwd: fileURLToPath(new URL("../", import.meta.url)), env: { ...process.env, POSTWEFT_HOME: home }, encoding: "utf8" });
  const world_ = (change) => put("world.json", Object.assign(read("world.json"), change));
  const calls = (match) => (existsSync(join(home, "calls.jsonl")) ? readFileSync(join(home, "calls.jsonl"), "utf8") : "").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((c) => c.call.includes(match));
  return { home, read, run, calls, world: world_,
    add: (name, item) => put(`queue/${name}.json`, { status: "pending", caption: "Hello there", ...item, ...Object.fromEntries(["video", "image"].filter((k) => item[k]).map((k) => [k, join(home, item[k])])) }),
    item: (name) => read(`queue/${name}.json`), later: (minutes) => { const w = read("world.json"); put("world.json", { ...w, minutes: w.minutes + minutes }); return run(); },
    phone: () => calls("POST ntfy").map((c) => c.body), media: () => readdirSync(join(home, "media")) };
}
