import { test } from "node:test";
import assert from "node:assert/strict";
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
  else if (u.host === "open.tiktokapis.com") out = tiktok(w, u.pathname, body);
  else if (u.host === "www.googleapis.com") out = youtube(w, method, u.pathname, u.searchParams, body, headers);
  else out = meta(w, u.host.split(".")[0], method, u.pathname, u.searchParams, body);
  save(w);
  if (fault?.how === "lost") throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  return out instanceof Response ? out : Response.json(out);
};
`;
const at = (minutes) => new Date(Date.now() + minutes * 60e3).toISOString().slice(0, 16);

function setup(t, world = {}) {
  const home = mkdtempSync(join(tmpdir(), "postweft-publish-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const d of ["queue", "media"]) mkdirSync(join(home, d));
  const put = (file, data) => writeFileSync(join(home, file), typeof data === "string" ? data : JSON.stringify(data));
  const read = (file) => JSON.parse(readFileSync(join(home, file), "utf8"));
  put("world.json", { minutes: 0, ...world });
  put("fake.mjs", FAKE);
  put("video.mp4", "0123456789".repeat(10));
  put("photo.jpg", "photo");
  put("config.json", { timezone: "UTC", instagram: { userId: "brand", apiBase: "https://instagram.example" }, threads: { apiBase: "https://threads.example" }, youtube: {}, tiktok: {},
    notify: { ntfyServer: "https://ntfy.example/", ntfyTopic: "a-long-random-test-topic" }, media: { mode: "dir", dir: join(home, "media"), publicBaseUrl: "https://media.example" } });
  put(".env", "INSTAGRAM_TOKEN=x\nTHREADS_TOKEN=x\nYOUTUBE_CLIENT_ID=x\nYOUTUBE_CLIENT_SECRET=x\nYOUTUBE_REFRESH_TOKEN=x\nTIKTOK_CLIENT_KEY=x\nTIKTOK_CLIENT_SECRET=x\nTIKTOK_REFRESH_TOKEN=x\n");
  const run = (script = "bin/publish-queue.mjs", ...args) => spawnSync(process.execPath, ["--import", pathToFileURL(join(home, "fake.mjs")).href, script, ...args],
    { cwd: fileURLToPath(new URL("../", import.meta.url)), env: { ...process.env, POSTWEFT_HOME: home }, encoding: "utf8" });
  const world_ = (change) => put("world.json", Object.assign(read("world.json"), change));
  const calls = (match) => (existsSync(join(home, "calls.jsonl")) ? readFileSync(join(home, "calls.jsonl"), "utf8") : "").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((c) => c.call.includes(match));
  return { home, read, run, calls, world: world_,
    add: (name, item) => put(`queue/${name}.json`, { status: "pending", caption: "Hello there", ...item, ...Object.fromEntries(["video", "image"].filter((k) => item[k]).map((k) => [k, join(home, item[k])])) }),
    item: (name) => read(`queue/${name}.json`), later: (minutes) => { const w = read("world.json"); put("world.json", { ...w, minutes: w.minutes + minutes }); return run(); },
    phone: () => calls("POST ntfy").map((c) => c.body), media: () => readdirSync(join(home, "media")) };
}

for (const [platform, publish, extra] of [["instagram", "POST instagram.example/brand/media_publish", { kind: "image", image: "photo.jpg" }], ["threads", "POST threads.example/me/threads_publish", { kind: "text" }]])
  test(`${platform}: a post whose answer got lost is found again instead of being published twice`, (t) => {
    const s = setup(t, { faults: [{ call: publish, how: "lost" }] });
    s.add("a", { platform, at: at(-1), ...extra });
    s.run();
    assert.equal(s.read("world.json")[platform].posts.length, 1);
    assert.equal(s.item("a").status, "prepared");
    for (let i = 0; i < 3; i++) s.later(5);
    const posts = s.read("world.json")[platform].posts, item = s.item("a");
    assert.equal(posts.length, 1);
    assert.deepEqual([item.status, item.link, item.mediaId, item.error, item.tries], ["published", posts[0].permalink, posts[0].id, undefined, undefined]);
    assert.equal(s.calls(publish).length, 1);
    assert.deepEqual([s.phone(), s.media()], [[], []]);
  });

test("Trial Reels are in no list: the container tells that they are out", (t) => {
  const s = setup(t, { faults: [{ call: "media_publish", how: "lost" }] });
  s.add("a", { platform: "instagram", kind: "reel", trial: "manual", video: "video.mp4", at: at(-1) });
  s.run(); s.later(5);
  assert.equal(s.item("a").status, "published");
  assert.equal(s.read("world.json").instagram.posts.length, 1);
});

test("a request that never arrived is sent again, also behind an error page, and another post with the same words is not mistaken for it", (t) => {
  for (const how of ["unreachable", "error page"]) {
    const s = setup(t, { faults: [{ call: "media_publish", how }] });
    s.add("a", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(-1) });
    s.run();
    const w = s.read("world.json");
    w.instagram.posts.unshift({ id: "m-other", permalink: "https://other", caption: "Hello there", timestamp: new Date().toISOString(), story: false });
    s.world(w);
    s.add("b", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(-1), status: "published", mediaId: "m-other" });
    s.later(5);
    assert.equal(s.item("a").status, "published");
    assert.equal(s.item("a").mediaId, "m-c1");
    assert.equal(s.calls("POST instagram.example/brand/media").filter((c) => !c.call.endsWith("publish")).length, 1, "the prepared post is used again");
  }
});

test("a container that is gone or broken is made anew, and nothing stays behind in the public folder", (t) => {
  const s = setup(t, { faults: [{ call: "media_publish", how: "unreachable" }] });
  s.add("a", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(-1) });
  s.run();
  const w = s.read("world.json");
  w.instagram.containers.c1.gone = true;
  s.world(w);
  s.later(5);
  assert.equal(s.item("a").status, "published");
  assert.deepEqual([s.read("world.json").instagram.posts.map((p) => p.id), s.media()], [["m-c2"], []]);

  s.add("b", { platform: "instagram", kind: "reel", video: "video.mp4", at: at(30) });
  const broken = () => { const w2 = s.read("world.json"); for (const c of Object.values(w2.instagram.containers)) if (!c.out) c.broken = true; s.world(w2); };
  s.world({ busy: 99 }); s.run(); broken();
  s.later(1); s.run(); broken(); s.later(1); s.run(); broken(); s.later(1);
  assert.equal(s.item("b").status, "failed");
  assert.match(s.item("b").error, /processing failed/);
  assert.deepEqual([s.phone().length, s.media()], [1, []]);
  assert.match(s.phone()[0].message, /^Instagram, \d\d:\d\d: Hello there\nb\.json\n\ninstagram|^Instagram, \d\d:\d\d: Hello there\nb\.json\n\nprocessing failed/);
});

test("an outage is no failure of the post: it goes out as soon as the platform answers, and the phone hears it once", (t) => {
  const s = setup(t, { offline: true });
  s.add("a", { platform: "threads", kind: "text", at: at(-1) });
  s.add("b", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(30) });
  s.run();
  for (let i = 0; i < 8; i++) s.later(5);
  assert.deepEqual([s.item("a").status, s.item("a").tries], ["pending", undefined]);
  s.world({ offline: false, faults: [{ call: "/me/threads", how: "error page", times: 2 }] });
  s.run(); s.run();
  assert.deepEqual(s.phone().filter((p) => /Threads/.test(p.message)).map((p) => p.title).slice(-1), ["Post is waiting"]);
  const told = s.phone().length;
  s.run();
  assert.deepEqual([s.item("a").status, s.item("b").status, s.phone().length], ["published", "published", told]);

  s.world({ offline: true });
  s.add("c", { platform: "threads", kind: "text", at: at(40) });
  for (let i = 0; i < 4; i++) s.later(60);
  s.world({ offline: false });
  s.later(5);
  assert.equal(s.item("c").status, "missed");
  assert.match(s.phone().at(-1).message, /It was not published on time\. Threads did not answer \(ENOTFOUND\)/);
});

test("a video the platform is slow with keeps its container and does not hold up the others", (t) => {
  const s = setup(t, { busy: 40 });
  s.add("a", { platform: "instagram", kind: "reel", video: "video.mp4", at: at(20) });
  s.add("b", { platform: "threads", kind: "text", at: at(-1) });
  s.run();
  assert.equal(s.item("b").status, "prepared", "Threads is slow too, in this world");
  s.world({ busy: 0 });
  const w = s.read("world.json"); w.threads.containers.c1.busy = 0; s.world(w);
  s.run();
  assert.equal(s.item("b").status, "published");
  const order = s.calls("").map((c) => c.call);
  assert.ok(order.findIndex((c) => c.includes("threads")) < order.findIndex((c) => c.includes("instagram")), "what only has to be sent goes first");
  s.later(5); s.later(20);
  assert.equal(s.item("a").status, "published");
  assert.equal(s.read("world.json").instagram.made, 1);
});

test("YouTube: when the answer to an upload gets lost, the video is found again", (t) => {
  const s = setup(t, { faults: [{ call: "PUT upload.example/up1", how: "lost" }] });
  s.add("a", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: at(30) });
  s.run();
  assert.equal(s.item("a").status, "pending");
  s.later(5); s.later(5);
  assert.deepEqual([s.item("a").status, s.item("a").link, s.item("a").session], ["prepared", "https://youtube.com/shorts/video1", undefined]);
  s.later(25);
  assert.equal(s.item("a").status, "published");
  assert.equal(s.read("world.json").videos.length, 1);
});

test("YouTube: a broken upload goes on where it stopped, and starts again when YouTube has forgotten it", (t) => {
  const s = setup(t, { cut: 30 });
  s.add("a", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: at(30) });
  s.run(); s.later(5);
  assert.equal(s.item("a").status, "prepared");
  assert.equal(s.read("world.json").sessions.up1.bytes, "0123456789".repeat(7), "only the missing seventy bytes");

  s.world({ cut: 50 });
  s.add("b", { platform: "youtube", kind: "video", video: "video.mp4", title: "Another", at: at(30) });
  s.run();
  const w = s.read("world.json"); w.sessions.up2.gone = true; s.world(w);
  s.later(5);
  assert.equal(s.item("b").status, "prepared");
  assert.deepEqual(s.read("world.json").videos.map((v) => v.title), ["A short", "Another"]);
});

test("YouTube: a video that stays private at its time is reported, not called published", (t) => {
  const s = setup(t, { locked: true });
  s.add("a", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: at(30) });
  s.run(); s.later(32);
  assert.deepEqual([s.item("a").status, s.phone()], ["prepared", []]);
  s.later(35); s.later(5);
  assert.equal(s.item("a").status, "failed");
  assert.deepEqual(s.phone().map((p) => p.title), ["Post failed"]);
  assert.match(s.phone()[0].message, /YouTube has not published it: the video is still private\. https:\/\/youtube\.com\/shorts\/video1/);
  assert.equal(s.read("world.json").videos.length, 1);
});

test("TikTok: a draft that has arrived is not sent twice", (t) => {
  const s = setup(t, { faults: [{ call: "PUT tiktok-upload.example/1", how: "lost" }] });
  s.add("a", { platform: "tiktok", kind: "video", video: "video.mp4", at: at(-1) });
  s.run(); s.later(5);
  assert.equal(s.item("a").status, "published");
  assert.equal(s.read("world.json").drafts.length, 1);
  assert.deepEqual(s.phone().map((p) => p.title), ["TikTok draft is ready"]);
});

test("a post can be stopped or moved until it is sent, also when it already waits at the platform", (t) => {
  const s = setup(t), queue = (...a) => { const r = s.run("bin/queue.mjs", ...a); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  for (const name of ["stop", "move"]) {
    s.add(`ig-${name}`, { platform: "instagram", kind: "reel", video: "video.mp4", at: at(20) });
    s.add(`yt-${name}`, { platform: "youtube", kind: "video", video: "video.mp4", title: name, at: at(20) });
  }
  s.run();
  assert.equal(s.media().length, 2);
  for (const name of ["ig-stop", "yt-stop"]) queue("cancel", name + ".json");
  for (const name of ["ig-move", "yt-move"]) queue("move", name + ".json", at(50));
  assert.equal(s.media().length, 0);
  s.later(25);
  const out = () => [s.read("world.json").instagram.posts.length, s.read("world.json").videos.filter((v) => v.publishAt).map((v) => v.title)];
  assert.deepEqual(out(), [0, ["move"]]);
  assert.deepEqual(["ig-stop", "yt-stop", "ig-move", "yt-move"].map((n) => s.item(n).status), ["cancelled", "cancelled", "prepared", "prepared"]);
  s.later(30);
  assert.deepEqual([out(), s.item("ig-move").status, s.item("yt-move").status], [[1, ["move"]], "published", "published"]);
  assert.equal(s.read("world.json").videos.find((v) => v.title === "stop").kids, false, "the other settings of the video stay");

  // the answer to the upload is lost, and then somebody cancels: the video must not go out by itself
  s.world({ faults: [{ call: "PUT upload.example/up3", how: "lost" }] });
  s.add("lost", { platform: "youtube", kind: "video", video: "video.mp4", title: "lost", at: at(85) });
  s.run();
  assert.equal(s.item("lost").status, "pending");
  s.world({ offline: true });
  const r = s.run("bin/queue.mjs", "cancel", "lost.json");
  assert.deepEqual([r.status, r.stderr.trim(), s.item("lost").status], [1, "YouTube did not answer (ENOTFOUND). Nothing was changed; try again.", "pending"]);
  s.world({ offline: false });
  assert.match(queue("cancel", "lost.json"), /stays private/);
  assert.equal(s.read("world.json").videos.find((v) => v.title === "lost").publishAt, undefined);
});

test("a missed or failed post goes out after all with one tap, but not one that may be out already", (t) => {
  const s = setup(t, { offline: true });
  s.run("bin/phone-answers.mjs");
  s.add("a", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(-1) });
  s.add("yt", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: at(-1) });
  s.later(200);
  s.world({ offline: false });
  s.run("bin/phone-answers.mjs");
  s.later(1); // nobody hears a message that is sent during an outage; the next one comes with the summary
  assert.deepEqual([s.item("a").status, s.item("yt").status], ["missed", "missed"]);

  s.add("b", { platform: "threads", kind: "text", at: at(-200) });
  s.world({ minutes: 0 });
  s.run("bin/phone-answers.mjs"); s.run();
  const message = s.phone().findLast((p) => p.title === "Post missed");
  assert.deepEqual(message.actions.map((x) => x.label), ["Publish now"]);
  s.world({ pressed: [message.actions[0].body] });
  s.run("bin/phone-answers.mjs"); s.run(); s.run("bin/phone-answers.mjs"); s.run();
  assert.deepEqual([s.item("b").status, s.read("world.json").threads.posts.length], ["published", 1]);
  assert.equal(s.phone().filter((p) => p.title === "It goes out now").length, 1);

  s.world({ locked: true });
  s.add("c", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: at(2) });
  s.run(); s.world({ minutes: 40 }); s.run("bin/phone-answers.mjs"); s.run();
  const failed = s.phone().findLast((p) => p.title === "Post failed");
  assert.deepEqual(failed.actions.map((x) => x.label), ["Open"], "the video is there; sending it again would make a second one");
});

test("alt text and the AI label reach every platform, each in its own words", (t) => {
  const s = setup(t);
  const [photo, video] = ["photo.jpg", "video.mp4"].map((f) => join(s.home, f)), due = at(-1);
  s.add("1", { platform: "instagram", kind: "image", image: "photo.jpg", at: due, alt: ["A red cup"], aiLabel: true });
  s.add("2", { platform: "instagram", kind: "carousel", media: [photo, video, photo], at: due, alt: ["One", "A film", ""], aiLabel: true });
  s.add("3", { platform: "instagram", kind: "reel", trial: "manual", video: "video.mp4", at: due, aiLabel: true });
  s.add("4", { platform: "threads", kind: "video", video: "video.mp4", at: due, alt: "By hand", aiLabel: true });
  s.add("5", { platform: "threads", kind: "carousel", media: [photo, video], at: due, alt: ["One", "Two"], aiLabel: true });
  s.add("6", { platform: "instagram", kind: "image", image: "photo.jpg", at: due });
  s.add("7", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: due, aiLabel: true });
  s.add("8", { platform: "tiktok", kind: "video", video: "video.mp4", at: due, aiLabel: true });
  s.run();
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => s.item(String(n)).status), Array(8).fill("published"));
  const made = (call) => s.calls(call).filter((c) => !c.query.creation_id).map(({ query: q, body }) => [q.media_type || body?.media_type || "photo", q.alt_text, q.is_ai_generated ?? q.is_made_with_ai ?? body?.is_ai_generated]);
  // Meta refuses the label on the pictures of a carousel: it belongs to the whole post.
  assert.deepEqual(made("POST instagram.example/brand/media"), [
    ["photo", "A red cup", "true"], ["photo", "One", undefined], ["VIDEO", undefined, undefined], ["photo", undefined, undefined], ["CAROUSEL", undefined, "true"], ["REELS", undefined, true], ["photo", undefined, undefined]]);
  assert.deepEqual(made("POST threads.example/me/threads"), [["VIDEO", "By hand", "true"], ["IMAGE", "One", undefined], ["VIDEO", "Two", undefined], ["CAROUSEL", undefined, "true"]]);
  assert.equal(s.calls("POST www.googleapis.com/upload")[0].body.status.containsSyntheticMedia, true);
  assert.match(s.phone().find((p) => p.title === "TikTok draft is ready").message, /switch on "AI-generated content"/);
});

test("queue files of the version before go on", (t) => {
  const s = setup(t);
  s.add("a", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(5) });
  s.run();
  const { ready, ...old } = s.item("a");
  assert.equal(ready, true);
  writeFileSync(join(s.home, "queue/a.json"), JSON.stringify(old));
  s.later(6);
  assert.equal(s.item("a").status, "published");
  assert.equal(s.read("world.json").instagram.made, 1);
});
