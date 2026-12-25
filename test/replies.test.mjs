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
    if (path === "/brand/media") return { data: w.posts.map((p) => ({ id: p.id, caption: p.text, timestamp: p.at, comments_count: p.comments.length })) };
    if (path === "/brand/conversations") return graph(page([...w.conversations].sort(newest("updated_time")), q));
    if (path === "/brand/messages") {
      const c = w.conversations.find((x) => x.messages.data.some((m) => m.from.id === body.recipient.id)), now = new Date().toISOString();
      c.messages.data.unshift({ id: "sent-" + Math.random(), message: body.message.text, from: { id: "brand" }, created_time: now });
      c.updated_time = now;
      return { message_id: "sent" };
    }
    const [, id, edge] = path.split("/");
    if (edge === "comments") {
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
    if (path === "/me/threads" && method === "GET") return { data: w.posts.map((p) => ({ id: p.id, text: p.text, timestamp: p.at })) };
    if (path === "/me/threads") { w.container = { text: q.get("text"), to: q.get("reply_to_id") }; return { id: "container" }; }
    if (path === "/container") return { status: "FINISHED" };
    if (path === "/me/threads_publish") {
      const id = "own-" + Math.random();
      w.replies.push({ id, text: w.container.text, username: "brand", timestamp: new Date().toISOString(), replied_to: { id: w.container.to } });
      return { id };
    }
    const [, id, edge] = path.split("/");
    if (edge === "replies") return graph(page(w.replies.filter((r) => r.replied_to.id === id).sort(newest("timestamp")), q));
    if (edge === "conversation") return graph(page([...w.replies].sort(newest("timestamp")), q));
  },
  youtube(w, method, path, q, body) {
    const comment = (c) => ({ id: c.id, snippet: { authorChannelId: { value: c.channel }, authorDisplayName: "@" + c.channel, textOriginal: c.text, publishedAt: c.at } });
    if (path === "/channels") return { items: [{ id: "brand", contentDetails: { relatedPlaylists: { uploads: "uploads" } } }] };
    if (path === "/playlistItems") return { items: w.videos.map((v) => ({ contentDetails: { videoId: v.id, videoPublishedAt: v.at }, snippet: { title: v.title } })) };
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
      parent.replies.push({ id: "own-" + Math.random(), channel: "brand", text: body.snippet.textOriginal, at: new Date().toISOString() });
      return { id: "own" };
    }
  },
};
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url), method = init.method || "GET", form = String(init.body ?? "");
  if (u.host === "oauth2.googleapis.com") return Response.json({ access_token: "test", expires_in: 3600 });
  const body = form.startsWith("{") ? JSON.parse(form) : null;
  const kind = u.host === "ntfy.example" ? "phone" : u.host === "www.googleapis.com" ? "youtube" : u.host.split(".")[0];
  const path = u.pathname.replace("/youtube/v3", "");
  appendFileSync(dir + "/calls.jsonl", JSON.stringify({ kind, method, path, query: Object.fromEntries(u.searchParams), body }) + "\\n");
  if (kind === "phone") return Response.json({ ok: true });
  const w = load(), out = answers[kind](w, method, path, u.searchParams, body);
  save(w);
  return Response.json(out ?? { error: { message: "unexpected " + method + " " + path } });
};
`;
// The fake "AI" answers everything, passes complaints on to a person and can be switched off.
const AI = `
import { existsSync, readFileSync, writeFileSync } from "node:fs";
if (existsSync(process.env.POSTWEFT_HOME + "/ai-off")) process.exit(1);
if (existsSync(process.env.POSTWEFT_HOME + "/ai-slow")) await new Promise((r) => setTimeout(r, 1500));
if (existsSync(process.env.POSTWEFT_HOME + "/ai-babbles")) { console.log("Sorry, I cannot help with that."); process.exit(0); }
const prompt = readFileSync(0, "utf8"), rows = JSON.parse(/\\\`\\\`\\\`json\\n([\\s\\S]*?)\\n\\\`\\\`\\\`/.exec(prompt)[1]);
writeFileSync(process.env.POSTWEFT_HOME + "/asked.json", JSON.stringify(rows));
console.log(JSON.stringify(rows.map((r) => {
  const text = r.comment ?? r.messages.at(-1).text;
  return /broken/.test(text) ? { id: r.id, decision: "notify", reason: "complaint" } : { id: r.id, decision: "reply", reply: "Answer to " + text.split("\\n").at(-1) };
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
  put(".env", ["INSTAGRAM_TOKEN", "THREADS_TOKEN", "YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"].map((k) => k + "=test\n").join(""));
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
