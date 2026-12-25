// Automatic comment and message replies against a small fake of the platforms (no network, no accounts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

// The fake keeps its data in world.json, so that one run sees what the run before it has posted.
const FAKE = `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const dir = process.env.POSTWEFT_HOME, file = dir + "/world.json";
const load = () => JSON.parse(readFileSync(file, "utf8")), save = (w) => writeFileSync(file, JSON.stringify(w));
const page = (rows, q, max = 50) => {
  const from = Number(q.get("after") || q.get("pageToken") || 0), n = Math.min(Number(q.get("limit") || q.get("maxResults") || 25), max), end = from + n;
  return { data: rows.slice(from, end), next: end < rows.length ? String(end) : null };
};
const graph = (p) => ({ data: p.data, paging: { cursors: { after: p.next ?? "last" }, ...(p.next ? { next: "https://next.example" } : {}) } });
const newest = (key) => (a, b) => Date.parse(b[key]) - Date.parse(a[key]);
const answers = {
  instagram(w, method, path, q, body) {
    if (path === "/brand") return { username: "brand" };
    if (path === "/brand/media") return graph(page(w.posts.map((p) => ({ id: p.id, caption: p.text, permalink: p.link, timestamp: p.at, comments_count: p.comments.length + p.comments.flatMap((c) => c.replies || []).length })), q, 100));
    if (path === "/brand/conversations") return graph(page([...w.conversations].sort(newest("updated_time")), q));
    if (path === "/brand/messages") {
      const c = w.conversations.find((x) => x.messages.data.some((m) => m.from.id === body.recipient.id)), now = new Date().toISOString();
      c.messages.data.unshift({ id: "sent-" + Math.random(), message: body.message.text, from: { id: "brand" }, created_time: now });
      c.updated_time = now;
      return { message_id: "sent" };
    }
    const [, id, edge] = path.split("/");
    if (edge === "comments") {
      if (w.posts.find((x) => x.id === id).broken) return { error: { message: "Unsupported get request" } };
      const p = page([...w.posts.find((x) => x.id === id).comments].sort(newest("timestamp")), q);
      return graph({ ...p, data: p.data.map(({ replies, ...c }) => ({ ...c, ...(replies?.length ? { replies: { data: replies } } : {}) })) });
    }
    if (edge === "replies" && method === "POST") {
      const all = w.posts.flatMap((p) => p.comments), c = all.find((x) => x.id === id || x.replies?.some((r) => r.id === id)), reply = "own-" + Math.random();
      (c.replies ||= []).push({ id: reply, text: q.get("message"), username: "brand", timestamp: new Date().toISOString() });
      return { id: reply };
    }
  },
  threads(w, method, path, q) {
    if (path === "/me") return { username: "brand" };
    if (path === "/me/threads" && method === "GET") return graph(page(w.posts.map((p) => ({ id: p.id, text: p.text, timestamp: p.at })), q, 100));
    if (path === "/me/threads") { w.container = { text: q.get("text"), to: q.get("reply_to_id") }; return { id: "container" }; }
    if (path === "/container") return { status: "FINISHED" };
    if (path === "/me/threads_publish") {
      const id = "own-" + Math.random();
      w.replies.push({ id, text: w.container.text, username: "brand", timestamp: new Date().toISOString(), replied_to: { id: w.container.to } });
      return { id };
    }
    const [, id, edge] = path.split("/");
    if (edge === "replies") return graph(page(w.replies.filter((r) => r.replied_to.id === id).sort(newest("timestamp")), q));
    if (edge === "conversation") return graph(page(w.replies.filter((r) => (r.post || w.posts[0].id) === id).sort(newest("timestamp")), q));
  },
  facebook(w, method, path, q, body) {
    if (q.get("order") && q.get("order") !== "reverse_chronological") return { error: { message: "unknown order" } };
    const all = w.posts.flatMap((p) => p.comments), show = ({ replies, ...c }) => ({ ...c, permalink_url: "https://facebook.example/" + c.id, ...(replies?.length ? { comments: graph(page(replies, new URLSearchParams("limit=50"))) } : {}) });
    if (path === "/page/published_posts") return graph(page(w.posts.map((p) => ({ id: p.id, message: p.text, permalink_url: p.link, comments: { data: [], summary: { total_count: p.comments.length + p.comments.flatMap((c) => c.replies || []).length } } })), q, 25));
    const [, id, edge] = path.split("/"), post = w.posts.find((x) => x.id === id), c = all.find((x) => x.id === id);
    if (edge !== "comments") return;
    if (method === "POST") {
      if (!c) return { error: { message: "An answer belongs to a comment" } };
      const own = "own-" + Math.random();
      (c.replies ||= []).push({ id: own, message: body.message, from: { id: "page", name: "Brand" }, created_time: new Date().toISOString() });
      return { id: own };
    }
    const p = page(post ? [...post.comments].sort(newest("created_time")) : c.replies, q);
    return graph({ ...p, data: p.data.map(show) });
  },
  youtube(w, method, path, q, body) {
    const comment = (c) => ({ id: c.id, snippet: { authorChannelId: { value: c.channel }, authorDisplayName: "@" + c.channel, textOriginal: c.text, publishedAt: c.at } });
    if (path === "/channels") return { items: [{ id: "brand", contentDetails: { relatedPlaylists: { uploads: "uploads" } } }] };
    if (path === "/playlistItems") {
      const p = page(w.videos, q);
      return { items: p.data.map((v) => ({ contentDetails: { videoId: v.id, videoPublishedAt: v.at }, snippet: { title: v.title } })), ...(p.next ? { nextPageToken: p.next } : {}) };
    }
    if (path === "/videos") return { items: q.get("id").split(",").map((id) => w.videos.find((v) => v.id === id)).map((v) => ({ id: v.id,
      statistics: v.off ? {} : { commentCount: String(v.threads.length + v.threads.flatMap((t) => t.replies).length) } })) };
    if (path === "/commentThreads") {
      const p = page(w.videos.find((v) => v.id === q.get("videoId")).threads, q, 100);
      return { items: p.data.map((t) => ({ id: t.id, snippet: { topLevelComment: comment(t), totalReplyCount: t.replies.length },
        ...(t.replies.length ? { replies: { comments: t.replies.slice(0, 5).map(comment) } } : {}) })), ...(p.next ? { nextPageToken: p.next } : {}) };
    }
    const threads = w.videos.flatMap((v) => v.threads);
    if (path === "/comments" && method === "GET") {
      const p = page(threads.find((t) => t.id === q.get("parentId")).replies, q, 100);
      return { items: p.data.map(comment), ...(p.next ? { nextPageToken: p.next } : {}) };
    }
    if (path === "/comments") {
      const parent = threads.find((t) => t.id === body.snippet.parentId);
      if (!parent) return { error: { message: "parentId must be a top-level comment" } };
      const own = "own-" + Math.random();
      parent.replies.push({ id: own, channel: "brand", text: body.snippet.textOriginal, at: new Date().toISOString() });
      return { id: own };
    }
  },
};
globalThis.fetch = async (url, init = {}) => {
  if (load().offline && !String(url).startsWith("https://ntfy")) throw new TypeError("fetch failed");
  const u = new URL(url), method = init.method || "GET", form = String(init.body ?? "");
  if (u.host === "oauth2.googleapis.com") return Response.json({ access_token: "test", expires_in: 3600 });
  const body = form.startsWith("{") ? JSON.parse(form) : null;
  const kind = u.host === "ntfy.example" ? "phone" : u.host === "www.googleapis.com" ? "youtube" : u.host.split(".")[0];
  const path = u.pathname.replace("/youtube/v3", "");
  appendFileSync(dir + "/calls.jsonl", JSON.stringify({ kind, method, path, query: Object.fromEntries(u.searchParams), body }) + "\\n");
  const w = load();
  // Whatever is posted to a topic of its own is there for everybody who asks for it: that is how a button on the phone works.
  if (kind === "phone" && method === "GET") return new Response([{ event: "open" }, ...(w.pressed || []).filter((m) => path === "/" + m.topic + "/json").map((m) => ({ event: "message", message: m.body }))].map((m) => JSON.stringify(m)).join("\\n") + "\\n");
  if (kind === "phone") return Response.json({ ok: true });
  if (w.lost === path) { delete w.lost; answers[kind](w, method, path, u.searchParams, body); save(w); throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); }
  const out = answers[kind](w, method, path, u.searchParams, body);
  save(w);
  return Response.json(out ?? { error: { message: "unexpected " + method + " " + path } });
};
`;
// The fake "AI" answers everything, passes complaints on to a person and can be switched off.
const AI = `
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const prompt = readFileSync(0, "utf8");
if (existsSync(process.env.POSTWEFT_HOME + "/ai-off")) process.exit(1);
if (existsSync(process.env.POSTWEFT_HOME + "/ai-slow")) await new Promise((r) => setTimeout(r, 1500));
if (existsSync(process.env.POSTWEFT_HOME + "/ai-babbles")) { console.log("Sorry, I cannot help with that."); process.exit(0); }
const rows = JSON.parse(/\\\`\\\`\\\`json\\n([\\s\\S]*?)\\n\\\`\\\`\\\`/.exec(prompt)[1]);
writeFileSync(process.env.POSTWEFT_HOME + "/asked.json", JSON.stringify(rows));
console.log(JSON.stringify(rows.map((r) => {
  const text = r.comment ?? r.messages.at(-1).text;
  return /broken/.test(text) ? { id: r.id, decision: "notify", reason: "complaint", reply: /link/.test(text) ? "See https://elsewhere.example" : "Sorry about that! Please send us your order number by message." } : { id: r.id, decision: "reply", reply: "Answer to " + text.split("\\n").at(-1) };
})));
`;
const ago = (minutes) => new Date(Date.now() - minutes * 60e3).toISOString();

function setup(t, world, config = {}) {
  const home = mkdtempSync(join(tmpdir(), "postweft-replies-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const put = (name, value) => writeFileSync(join(home, name), typeof value === "string" ? value : JSON.stringify(value), { mode: 0o600 });
  mkdirSync(join(home, "state"));
  put("fake.mjs", FAKE);
  put("ai.mjs", AI);
  put("world.json", world);
  put("brand.md", "A small demo shop.");
  put(".env", ["INSTAGRAM_TOKEN", "THREADS_TOKEN", "FACEBOOK_PAGE_TOKEN", "YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"].map((k) => k + "=test\n").join(""));
  put("config.json", { timezone: "UTC", brand: { language: "English" }, notify: { ntfyServer: "https://ntfy.example/", ntfyTopic: "a-long-random-test-topic" },
    ai: { provider: "command", command: `${process.execPath} ${join(home, "ai.mjs")}` }, replies: { comments: { dailyLimit: 200 }, dms: { dailyLimit: 200 } }, ...config });
  put("state/comments.json", { seen: {}, first: false });
  put("state/dms.json", { seen: {}, first: false });
  const command = (args) => [process.execPath, ["--import", pathToFileURL(join(home, "fake.mjs")).href, ...args], { env: { ...process.env, POSTWEFT_HOME: home }, encoding: "utf8" }];
  const run = (...args) => spawnSync(...command(args)), start = (...args) => once(spawn(...command(args)), "exit");
  const calls = (kind, match = () => true) => (existsSync(join(home, "calls.jsonl")) ? readFileSync(join(home, "calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []).filter((c) => c.kind === kind && match(c));
  return { home, put, run, start, calls, read: (name) => JSON.parse(readFileSync(join(home, name), "utf8")) };
}
const instagram = { instagram: { userId: "brand", apiBase: "https://instagram.example" } };
const answered = (s) => s.calls("instagram", (c) => c.method === "POST" && c.path.endsWith("/replies")).map((c) => c.path.split("/")[1]);

test("more new comments than one run can take: the rest waits for the next run and none is lost or answered twice", (t) => {
  const comments = Array.from({ length: 70 }, (_, i) => ({ id: "c" + i, text: "Question " + i, username: "reader" + i, timestamp: ago(600 - i) }));
  const s = setup(t, { posts: [{ id: "post", text: "New roast", at: ago(700), comments }] }, instagram);
  const after = [15, 30, 45, 60, 70, 70];
  for (const n of after) {
    assert.equal(s.run("bin/reply-comments.mjs").status, 0);
    assert.equal(answered(s).length, n);
    assert.equal(new Set(answered(s)).size, n, "nobody gets two answers");
  }
  assert.deepEqual(answered(s).slice(0, 15), comments.slice(0, 15).map((c) => c.id), "who waits longest comes first");
});

test("more conversations than one run can take: the rest waits for the next run", (t) => {
  const conversations = Array.from({ length: 34 }, (_, i) => ({ id: "conversation-number-" + String(i).padStart(2, "0"), updated_time: ago(300 - i),
    messages: { data: [{ id: "m" + i, message: "Hello " + i, from: { id: "person" + i }, created_time: ago(300 - i) }] } }));
  const s = setup(t, { conversations }, instagram);
  const sent = () => s.calls("instagram", (c) => c.path === "/brand/messages").map((c) => c.body.recipient.id);
  for (const n of [10, 20, 30, 34, 34]) {
    assert.equal(s.run("bin/reply-dms.mjs").status, 0);
    assert.equal(sent().length, n);
    assert.equal(new Set(sent()).size, n);
  }
});

test("while the AI is unavailable nothing counts as answered, and the phone rings once", (t) => {
  const s = setup(t, { posts: [{ id: "post", text: "New roast", at: ago(90), comments: [{ id: "c1", text: "Open today?", username: "reader", timestamp: ago(20) }] }],
    conversations: [{ id: "conversation-number-01", updated_time: ago(20), messages: { data: [{ id: "m1", message: "Hello", from: { id: "person" }, created_time: ago(20) }] } }] }, instagram);
  s.put("ai-off", "");
  for (const script of ["bin/reply-comments.mjs", "bin/reply-dms.mjs"]) for (let i = 0; i < 3; i++) assert.equal(s.run(script).status, 1);
  assert.equal(s.calls("phone").length, 2, "one message for the comments, one for the conversations");
  rmSync(join(s.home, "ai-off"));
  for (const script of ["bin/reply-comments.mjs", "bin/reply-dms.mjs"]) assert.equal(s.run(script).status, 0);
  assert.deepEqual(answered(s), ["c1"]);
  assert.equal(s.calls("instagram", (c) => c.path === "/brand/messages").length, 1);
});

test("two runs at the same time answer nobody twice", async (t) => {
  const s = setup(t, { posts: [{ id: "post", text: "New roast", at: ago(90), comments: [1, 2, 3].map((i) => ({ id: "c" + i, text: "Question", username: "reader" + i, timestamp: ago(20) })) }] }, instagram);
  s.put("ai-slow", "");
  await Promise.all([s.start("bin/reply-comments.mjs"), s.start("bin/reply-comments.mjs")]);
  assert.deepEqual(answered(s).sort(), ["c1", "c2", "c3"]);
});

test("an answer without decisions passes the comments on to a person instead of blocking the queue", (t) => {
  const s = setup(t, { posts: [{ id: "post", text: "New roast", at: ago(90), comments: [{ id: "c1", text: "Open today?", username: "reader", timestamp: ago(20) }] }] }, instagram);
  s.put("ai-babbles", "");
  for (let i = 0; i < 2; i++) assert.equal(s.run("bin/reply-comments.mjs").status, 0);
  assert.equal(s.calls("phone").length, 1);
  assert.match(s.calls("phone")[0].body.message, /Open today\?/);
});

test("the first real run only remembers what is already there", (t) => {
  const s = setup(t, { posts: [{ id: "post", text: "New roast", at: ago(90), comments: [{ id: "old", text: "Before", username: "reader", timestamp: ago(60) }] }] }, instagram);
  s.put("state/comments.json", { seen: {}, first: true });
  s.run("bin/reply-comments.mjs");
  assert.deepEqual(answered(s), []);
  const w = s.read("world.json");
  w.posts[0].comments.push({ id: "new", text: "After", username: "reader2", timestamp: ago(1) });
  s.put("world.json", w);
  s.run("bin/reply-comments.mjs");
  assert.deepEqual(answered(s), ["new"]);
});

const own = (id, minutes, text = "Yes, we do.") => ({ id, text, username: "brand", timestamp: ago(minutes) });
const by = (user, id, minutes, text) => ({ id, text, username: user, timestamp: ago(minutes) });

test("Instagram: a second question under our answer is answered in the same thread, once", (t) => {
  const thread = (id, user, ...replies) => ({ ...by(user, id, 300, "Do you ship?"), replies });
  const comments = [
    thread("same", "ayla", own("o1", 200), by("ayla", "q1", 30, "How long does it take?")),
    thread("other", "ayla", own("o2", 200), by("mert", "q2", 29, "And to Izmir?")),
    thread("by-hand", "ayla", own("o3", 200), by("ayla", "q3", 40, "Is it free?"), own("o4", 20, "It is.")),
    thread("chatter", "ayla", by("mert", "q4", 28, "They do, I asked.")),
    thread("angry", "ayla", own("o5", 200), by("ayla", "q5", 27, "It arrived broken")),
    thread("endless", "ayla", own("o6", 90), by("ayla", "a", 80, "And?"), own("o7", 70), by("ayla", "b", 60, "And?"), own("o8", 50), by("ayla", "c", 26, "And?")),
  ];
  const s = setup(t, { posts: [{ id: "post", text: "New roast", at: ago(700), comments }] }, instagram);
  s.put("state/comments.json", { seen: { chatter: Date.now() }, first: false });
  for (let i = 0; i < 2; i++) assert.equal(s.run("bin/reply-comments.mjs").status, 0);
  const sent = s.calls("instagram", (c) => c.method === "POST");
  assert.deepEqual(sent.map((c) => [c.path, c.query.message]), [
    ["/same/replies", "Answer to How long does it take?"], // the API only takes the top-level comment
    ["/other/replies", "@mert Answer to And to Izmir?"], // without a mention only the writer of the comment is told
  ]);
  const phone = s.calls("phone").map((c) => c.body.message);
  assert.equal(phone.length, 2, "the complaint and the endless thread go to a person, once");
  assert.ok(phone.some((m) => /arrived broken/.test(m)) && phone.some((m) => /And\?/.test(m)));
});

test("the AI sees what was said before in the thread", (t) => {
  const s = setup(t, { posts: [{ id: "post", text: "New roast", at: ago(700), comments: [
    { ...by("ayla", "c1", 300, "Do you ship?"), replies: [own("o1", 200), by("ayla", "q1", 31, "Great."), by("ayla", "q2", 30, "How long does it take?")] }] }] }, instagram);
  s.run("bin/reply-comments.mjs");
  assert.deepEqual(s.read("asked.json"), [{ id: "0", platform: "instagram", post: "New roast", comment: "Great.\nHow long does it take?",
    thread: [{ who: "them", text: "Do you ship?" }, { who: "us", text: "Yes, we do." }] }]);
});

test("YouTube: a second question is found even behind the five replies that come with a thread", (t) => {
  const say = (channel, id, minutes, text) => ({ id, channel, text, at: ago(minutes) });
  const replies = [say("brand", "o1", 200, "Yes."), ...[1, 2, 3, 4].map((i) => say("guest", "g" + i, 190 - i, "Nice")), say("brand", "o2", 100, "Thanks!"), say("ayla", "q1", 30, "How long does it take?")];
  const s = setup(t, { videos: [{ id: "video", title: "New roast", at: ago(700), threads: [{ ...say("ayla", "thread", 300, "Do you ship?"), replies }] }] }, { youtube: {} });
  for (let i = 0; i < 2; i++) assert.equal(s.run("bin/reply-comments.mjs").status, 0);
  assert.deepEqual(s.calls("youtube", (c) => c.method === "POST").map((c) => c.body.snippet), [{ parentId: "thread", textOriginal: "Answer to How long does it take?" }]);
});

test("Threads: questions below the first level are answered where they were asked", (t) => {
  const under = (to, r) => ({ ...r, replied_to: { id: to } });
  const replies = [
    under("post", by("ayla", "c1", 300, "Do you ship?")), under("c1", own("o1", 200)), under("o1", by("ayla", "q1", 30, "How long does it take?")),
    under("post", by("mert", "c2", 290, "Nice")), under("c2", by("ayla", "x1", 25, "Right?")), // two readers among themselves
    under("post", by("deniz", "c3", 280, "Open today?")), under("c3", own("o2", 270)),
    under("post", by("ece", "c4", 20, "Decaf too?")),
  ];
  const s = setup(t, { posts: [{ id: "post", text: "New roast", at: ago(700) }], replies }, { threads: { apiBase: "https://threads.example" } });
  s.put("state/comments.json", { seen: { c2: Date.now() }, first: false });
  for (let i = 0; i < 2; i++) assert.equal(s.run("bin/reply-comments.mjs").status, 0);
  assert.deepEqual(s.calls("threads", (c) => c.method === "POST" && c.path === "/me/threads").map((c) => [c.query.reply_to_id, c.query.text]),
    [["q1", "Answer to How long does it take?"], ["c4", "Answer to Decaf too?"]]);
});

test("a question below a post of last month is answered, and quiet posts are not read again and again", (t) => {
  const posts = Array.from({ length: 60 }, (_, i) => ({ id: "post" + i, text: "Post " + i, at: ago(600 + i * 720), comments: i % 2 ? [] : [by("ayla", "early" + i, 9000, "Nice")] }));
  posts[40].comments.push(...Array.from({ length: 17 }, (_, i) => by("reader" + i, "late" + i, 300 - i, "Is it back in stock?")));
  posts[33].broken = true;
  posts[33].comments.push(by("mert", "unreadable", 20, "Hello?"));
  const s = setup(t, { posts }, instagram), read = () => s.calls("instagram", (c) => c.path.endsWith("/comments")).map((c) => c.path.split("/")[1]);
  assert.equal(s.run("bin/reply-comments.mjs").status, 0);
  assert.equal(answered(s).length, 15, "a post that cannot be read does not hide the others");
  assert.equal(s.run("bin/reply-comments.mjs").status, 0);
  assert.equal(answered(s).length, 17, "the post is read again as long as somebody waits below it");
  s.run("bin/reply-comments.mjs"); // our own answers have changed the number once more
  const before = read().length;
  s.run("bin/reply-comments.mjs");
  assert.deepEqual(read().slice(before).sort(), ["post0", "post10", "post12", "post14", "post2", "post33", "post4", "post6", "post8"], "the newest with comments, and the broken one");
  const w = s.read("world.json");
  w.posts[59].comments.push(by("ece", "new", 5, "Do you ship to Izmir?"));
  s.put("world.json", w);
  s.run("bin/reply-comments.mjs");
  assert.deepEqual(answered(s).slice(17), ["new"]);
  assert.equal(s.calls("phone").length, 0);
});

test("Threads gives no numbers, so older posts are read in turn", (t) => {
  const posts = Array.from({ length: 48 }, (_, i) => ({ id: "post" + i, text: "Post " + i, at: ago(600 + i * 720) }));
  const s = setup(t, { posts, replies: [{ ...by("ayla", "q", 30, "Open today?"), post: "post44", replied_to: { id: "post44" } }] }, { threads: { apiBase: "https://threads.example" } });
  for (let i = 0; i < 5; i++) assert.equal(s.run("bin/reply-comments.mjs").status, 0);
  const read = s.calls("threads", (c) => c.path.endsWith("/conversation")).map((c) => c.path.split("/")[1]);
  assert.equal(read.length, 5 * 25);
  assert.equal(new Set(read).size, 48, "every post had its turn");
  assert.deepEqual(s.calls("threads", (c) => c.method === "POST" && c.path === "/me/threads").map((c) => c.query.reply_to_id), ["q"]);
});

test("YouTube: a question below an old video is found, and a video without comments costs nothing", (t) => {
  const videos = Array.from({ length: 70 }, (_, i) => ({ id: "video" + i, title: "Video " + i, at: ago(600 + i * 1440), threads: [], off: i === 3 }));
  videos[64].threads.push({ id: "thread", channel: "ayla", text: "Which song is this?", at: ago(40), replies: [] });
  const s = setup(t, { videos }, { youtube: {} });
  for (let i = 0; i < 2; i++) assert.equal(s.run("bin/reply-comments.mjs").status, 0);
  assert.deepEqual(s.calls("youtube", (c) => c.method === "POST").map((c) => c.body.snippet.parentId), ["thread"]);
  const read = s.calls("youtube", (c) => c.path === "/commentThreads").map((c) => c.query.videoId);
  assert.ok(!read.includes("video3") && !read.includes("video20"));
});

test("when comments or messages cannot be read, the phone hears it once, and once more when it works again", (t) => {
  const s = setup(t, { offline: true, posts: [{ id: "post", text: "New roast", at: ago(90), comments: [by("ayla", "c1", 20, "Open today?")] }], conversations: [] }, instagram);
  const phone = () => s.calls("phone").map((c) => c.body.title), both = () => { s.run("bin/reply-comments.mjs"); s.run("bin/reply-dms.mjs"); };
  both(); both();
  assert.deepEqual(phone(), [], "a short interruption is nobody's business");
  both(); both(); both();
  assert.deepEqual(phone(), ["Instagram comments cannot be read", "Instagram messages cannot be read"]);
  assert.match(s.run("bin/summary.mjs", "--print").stdout, /Instagram comments cannot be read since .* UTC/);
  s.put("world.json", { ...s.read("world.json"), offline: false });
  both(); both();
  assert.doesNotMatch(s.run("bin/summary.mjs", "--print").stdout, /cannot be read/);
  assert.deepEqual(phone().slice(2), ["Instagram comments: works again", "Instagram messages: works again"]);
  assert.deepEqual(answered(s), ["c1"], "what came in meanwhile is answered");
});

// Taps the button of a message the way the ntfy app does: it sends exactly what the button says.
function tap(s, message, label) {
  const b = message.actions.find((a) => a.label === label);
  assert.deepEqual([b.action, b.method, new URL(b.url).host], ["http", "POST", "ntfy.example"]);
  const w = s.read("world.json");
  s.put("world.json", { ...w, pressed: [...(w.pressed || []), { topic: new URL(b.url).pathname.slice(1), body: b.body }] });
}
const labels = (m) => (m.actions || []).map((a) => a.label);
const messages = (s) => s.calls("phone", (c) => c.method === "POST").map((c) => c.body);

test("a suggested answer is sent with one tap on the phone, once", (t) => {
  const s = setup(t, { posts: [{ id: "post", text: "New roast", at: ago(90), link: "https://www.instagram.com/p/abc/", comments: [by("ayla", "c1", 20, "It arrived broken")] }] }, instagram);
  s.run("bin/reply-comments.mjs");
  const [first] = messages(s);
  assert.equal(first.title, "New Instagram comment for you");
  assert.match(first.message, /"It arrived broken"\n\ncomplaint\n\nSuggested answer:\nSorry about that!/);
  assert.deepEqual(labels(first), ["Open"], "no button as long as nobody listens to it");

  s.run("bin/phone-answers.mjs");
  assert.equal(s.calls("phone", (c) => c.method === "GET").length, 0, "nothing waits, so nothing is asked");
  const w = s.read("world.json");
  w.posts[0].comments.push(by("ayla", "c2", 10, "And the second one is broken too"));
  s.put("world.json", w);
  s.run("bin/reply-comments.mjs");
  const second = messages(s)[1], topic = new URL(second.actions[0].url).pathname.slice(1);
  assert.deepEqual(labels(second), ["Send", "Open"]);
  assert.equal(second.actions[1].url, "https://www.instagram.com/p/abc/");
  assert.ok(topic.length >= 32 && topic !== second.topic, "a second topic nobody can guess");

  s.run("bin/phone-answers.mjs");
  assert.deepEqual(answered(s), [], "nothing is sent without a tap");
  s.put("world.json", { ...s.read("world.json"), pressed: [{ topic, body: "x".repeat(22) }, { topic, body: "../comments" }, { topic, body: "Buy my followers" }] });
  s.run("bin/phone-answers.mjs");
  assert.deepEqual([answered(s), messages(s).length], [[], 2], "whoever finds the topic can send nothing");
  tap(s, second, "Send"); tap(s, second, "Send");
  for (let i = 0; i < 2; i++) assert.equal(s.run("bin/phone-answers.mjs").status, 0);
  assert.deepEqual(s.calls("instagram", (c) => c.method === "POST").map((c) => [c.path, c.query.message]), [["/c2/replies", "Sorry about that! Please send us your order number by message."]]);
  assert.deepEqual(messages(s).slice(2).map((m) => m.title), ["Answer sent"]);
  s.run("bin/reply-comments.mjs");
  assert.equal(messages(s).length, 3, "and the bot leaves the thread alone");
});

test("the phone never offers to send what the checks refuse, and says so when an answer is uncertain or too late", (t) => {
  const talk = (id, minutes, text) => ({ id: "conversation-" + id, updated_time: ago(minutes), messages: { data: [{ id: "m-" + id, message: text, from: { id: "person-" + id }, created_time: ago(minutes) }] } });
  const s = setup(t, { posts: [{ id: "post", text: "New roast", at: ago(90), link: "https://www.instagram.com/p/abc/", comments: [by("ayla", "c1", 20, "The link is broken"), by("mert", "c2", 15, "Mine is broken")] }],
    conversations: [talk("number-one", 60, "It is broken"), talk("number-two", 50, "Also broken")] }, instagram);
  s.run("bin/phone-answers.mjs");
  s.run("bin/reply-comments.mjs"); s.run("bin/reply-dms.mjs");
  const [link, comment, dm, late] = messages(s);
  assert.deepEqual([labels(link), labels(comment), labels(dm)], [["Open"], ["Send", "Open"], ["Send", "Open"]]);
  assert.match(link.message, /elsewhere/, "the person still sees it");

  s.put("world.json", { ...s.read("world.json"), lost: "/c2/replies" });
  tap(s, comment, "Send");
  for (let i = 0; i < 2; i++) s.run("bin/phone-answers.mjs");
  assert.equal(messages(s).at(-1).title, "Answer not confirmed");
  assert.equal(answered(s).filter((id) => id === "c2").length, 1, "never sent a second time on its own");

  tap(s, dm, "Send");
  s.run("bin/phone-answers.mjs");
  assert.deepEqual(s.calls("instagram", (c) => c.path === "/brand/messages").map((c) => [c.body.recipient.id, c.body.message.text]), [["person-number-one", "Sorry about that! Please send us your order number by message."]]);
  const code = late.actions[0].body, waiting = `state/phone/${code}.json`;
  s.put(waiting, { ...s.read(waiting), until: Date.now() - 60e3 });
  tap(s, late, "Send");
  s.run("bin/phone-answers.mjs");
  assert.equal(messages(s).at(-1).title, "Too late to answer");
  assert.equal(s.calls("instagram", (c) => c.path === "/brand/messages").length, 1);
});

test("Facebook: comments on a Page and what people write below our answers get answered in the right place", (t) => {
  const from = (id) => ({ id, name: id[0].toUpperCase() + id.slice(1) + " Example" });
  const comment = (id, who, message, minutes, replies) => ({ id, from: from(who), message, created_time: ago(minutes), ...(replies ? { replies } : {}) });
  const chat = Array.from({ length: 55 }, (_, i) => comment("m" + i, "friend" + i, "Hello " + i, 900 - i));
  const s = setup(t, { posts: [
    { id: "p1", text: "New beans", link: "https://facebook.example/p1", comments: [comment("c1", "ada", "Open on Sunday?", 50), comment("c2", "bo", "It arrived broken", 40)] },
    { id: "p2", text: "Old post", link: "https://facebook.example/p2", comments: [] },
    { id: "p3", text: "Busy post", link: "https://facebook.example/p3", comments: [comment("c3", "dee", "Which one is it?", 1000, [...chat, comment("r3", "page", "The dark roast.", 60), comment("r4", "cem", "Do you ship?", 30)])] },
  ] }, { facebook: { pageId: "page", apiBase: "https://facebook.example" } });
  s.run("bin/phone-answers.mjs");
  const run = () => { const r = s.run("bin/reply-comments.mjs", "facebook"); assert.equal(r.status, 0, r.stderr); };
  const sent = () => s.calls("facebook", (c) => c.method === "POST").map((c) => [c.path, c.body.message]);
  run(); run();
  assert.deepEqual(sent(), [["/c1/comments", "Answer to Open on Sunday?"], ["/c3/comments", "@Cem Example Answer to Do you ship?"]]);
  assert.equal(s.calls("facebook", (c) => c.path === "/p2/comments").length, 0, "a post without comments is not read");
  const [told] = s.calls("phone", (c) => c.method === "POST").map((c) => c.body);
  assert.equal(told.title, "New Facebook comment for you");
  assert.deepEqual(told.actions.map((a) => [a.label, a.url]).at(-1), ["Open", "https://facebook.example/c2"]);
  s.put("world.json", { ...s.read("world.json"), pressed: [{ topic: new URL(told.actions[0].url).pathname.slice(1), body: told.actions[0].body }] });
  s.run("bin/phone-answers.mjs"); s.run("bin/phone-answers.mjs");
  assert.deepEqual(sent().slice(2), [["/c2/comments", "Sorry about that! Please send us your order number by message."]]);
});

test("nobody is forgotten when more people wait below one comment than one run answers", async (t) => {
  const talk = [["ada", "Open today?"], ["brand", "Yes"], ...Array.from({ length: 20 }, (_, i) => ["friend" + i, "Question " + i]), ["ada", "Until when?"]]
    .map(([who, text], i) => ({ id: "m" + i, who, text, at: ago(300 - i) }));
  const thread = (show) => { const [top, ...replies] = talk.map(show); return { ...top, replies }; };
  const world = (show) => ({ posts: [{ id: "p", text: "Post", link: "https://p", comments: [thread(show)] }] }), many = { replies: { comments: { dailyLimit: 200, perThread: 99 } } };
  const all = {
    instagram: setup(t, world((m) => ({ id: m.id, text: m.text, username: m.who, timestamp: m.at })), { ...instagram, ...many }),
    facebook: setup(t, world((m) => ({ id: m.id, message: m.text, from: m.who === "brand" ? { id: "page", name: "Brand" } : { id: m.who, name: m.who }, created_time: m.at })), { facebook: { pageId: "page", apiBase: "https://facebook.example" }, ...many }),
    youtube: setup(t, { videos: [{ id: "v", title: "Short", at: ago(400), threads: [thread((m) => ({ id: m.id, channel: m.who, text: m.text, at: m.at }))] }] }, { youtube: {}, ...many }),
  };
  await Promise.all(Object.values(all).map(async (s) => { for (let i = 0; i < 3; i++) await s.start("bin/reply-comments.mjs"); }));
  const wanted = [...talk.slice(2, -1).map((m) => `@${m.who} Answer to ${m.text}`), "Answer to Until when?"].sort();
  for (const [platform, s] of Object.entries(all))
    assert.deepEqual(s.calls(platform, (c) => c.method === "POST").map((c) => c.query.message ?? c.body.message ?? c.body.snippet.textOriginal).sort(), wanted, platform);
});

test("an answer sent from the phone leaves the others in the thread waiting for theirs", (t) => {
  const s = setup(t, { posts: [{ id: "post", text: "New roast", at: ago(90), link: "https://www.instagram.com/p/abc/", comments: [
    { ...by("ayla", "c1", 40, "Is the lid included?"), replies: [by("brand", "r1", 30, "Yes"), by("ayla", "r2", 20, "Mine is broken")] }] }] }, instagram);
  s.run("bin/phone-answers.mjs"); // from now on the messages have a button
  s.run("bin/reply-comments.mjs");
  const w = s.read("world.json");
  w.posts[0].comments[0].replies.push(by("bo", "r3", 1, "Do you ship?")); // before the owner taps on "Send"
  s.put("world.json", w);
  tap(s, messages(s)[0], "Send");
  s.run("bin/phone-answers.mjs");
  for (let i = 0; i < 2; i++) s.run("bin/reply-comments.mjs");
  assert.deepEqual(s.calls("instagram", (c) => c.method === "POST").map((c) => c.query.message), ["Sorry about that! Please send us your order number by message.", "@bo Answer to Do you ship?"]);
});
