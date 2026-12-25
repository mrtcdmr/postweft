import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const execFileAsync = promisify(execFile);
const runNode = async (args, dir) => (await execFileAsync("node", args, {
  env: { ...process.env, POSTWEFT_HOME: dir },
  encoding: "utf8",
})).stdout;

const home = mkdtempSync(join(tmpdir(), "pw-learn-"));
writeFileSync(join(home, "config.json"), JSON.stringify({
  timezone: "UTC",
  brand: { name: "Demo Roasters", language: "English", allowedLinks: ["demo.example"] },
  notify: { ntfyServer: "http://127.0.0.1:1/", ntfyTopic: "valid-long-random-topic-name-1234" },
}));
writeFileSync(join(home, ".env"), "INSTAGRAM_TOKEN=ig-tok\n", { mode: 0o600 });
process.env.POSTWEFT_HOME = home;

const {
  addHooks,
  addLesson,
  addTopics,
  approvedLessons,
  median,
  pendingLessons,
  readMemory,
  recordAnalysis,
  setLessonStatus,
  setTopicStatus,
  writeMemory,
} = await import("../lib/memory.mjs");
const { classifyPost, instagramShortcode, pickMaturePosts } = await import("../lib/analyze.mjs");
const { findOutliers } = await import("../lib/niche.mjs");
const {
  isOnCooldown,
  markCooldown,
  matchKeywordRule,
  sendPrivateReply,
} = await import("../lib/keyword-dm.mjs");
const { auditInstagramPermissions } = await import("../lib/meta-permissions.mjs");
const { checkGuardrails, verifyCopy } = await import("../lib/verify.mjs");
const { MAX_NOTIFY_BYTES, notify, notifyChunked, splitMessage } = await import("../lib/notify.mjs");

async function withMockServer(handler, fn) {
  const requests = [];
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      const url = new URL(req.url, "http://127.0.0.1");
      let body = null;
      if (raw) { try { body = JSON.parse(raw); } catch { body = raw; } }
      requests.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), auth: req.headers.authorization || "", body });
      handler({ req, res, url, body, requests });
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`, requests);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
}

test("shared memory: median, deduplication, lesson approval lifecycle, private atomic writes, and CLI", async () => {
  assert.equal(median([]), 0);
  assert.equal(median([10, 50, 20]), 20);
  assert.equal(median([10, 20, 30, 40]), 25);

  const dir = mkdtempSync(join(tmpdir(), "pw-mem-"));
  const file = join(dir, "state/memory.json");
  const mem = readMemory(file);
  assert.deepEqual(mem.hooks, []);

  assert.equal(addHooks(mem, [
    { firstLine: "Stop over-extracting espresso", account: "barista_a", pattern: "warning" },
    { firstLine: "stop   over-extracting espresso ", account: "BARISTA_A", pattern: "warning" },
  ]).length, 1);

  assert.equal(addTopics(mem, [
    { topic: "Grind size myth", theme: "brewing" },
    { topic: "grind size myth", theme: "brewing" },
  ]).length, 1);

  const l1 = addLesson(mem, { platform: "instagram", kind: "reel", lesson: "Show the pour in frame 1", metric: "120 vs 500" });
  assert.match(l1.id, /^l-[0-9a-f]{6}$/);
  assert.equal(addLesson(mem, { lesson: "show the pour in frame 1" }), null);
  assert.equal(pendingLessons(mem).length, 1);

  setLessonStatus(mem, l1.id, "approved");
  assert.equal(approvedLessons(mem).length, 1);
  assert.equal(pendingLessons(mem).length, 0);

  setTopicStatus(mem, "Grind size myth", "done");
  recordAnalysis(mem, { platform: "threads", id: "t1", outcome: "hit", value: 400 });
  recordAnalysis(mem, { platform: "threads", id: "t1", outcome: "hit", value: 450 });
  assert.equal(mem.analyses.length, 1);
  assert.equal(mem.analyses[0].value, 450);

  writeMemory(mem, file);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const reloaded = readMemory(file);
  assert.equal(reloaded.lessons[0].status, "approved");

  // CLI smoke test
  const out = await runNode(["bin/memory.mjs", "add-lesson", "Keep hooks under 6 words", "3x views"], dir);
  assert.match(out, /Approved lesson added/);
  const summary = await runNode(["bin/memory.mjs", "summary"], dir);
  assert.match(summary, /Lessons: 2 \(approved 2, pending 0\)/);
});

test("72-hour analysis logic: mature selection and the place of a post among its kind", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const h = (hrs) => new Date(now - hrs * 3_600_000).toISOString();
  const posts = [
    { platform: "instagram", id: "too-new", kind: "reel", at: h(24) },
    { platform: "instagram", id: "too-old", kind: "reel", at: h(16 * 24) },
    { platform: "instagram", id: "trial", kind: "trial_reel", at: h(80) },
    { platform: "instagram", id: "story", kind: "story", at: h(80) },
    { platform: "instagram", id: "seen", kind: "reel", at: h(90) },
    { platform: "instagram", id: "older", kind: "reel", at: h(120) },
    { platform: "instagram", id: "newer", kind: "reel", at: h(80) },
  ];
  assert.equal(pickMaturePosts(posts, [{ platform: "instagram", id: "seen" }], { now })?.id, "older");
  assert.deepEqual(
    pickMaturePosts(posts, [{ platform: "instagram", id: "seen" }], { now, limit: 5 }).map((x) => x.id),
    ["older", "newer"],
  );
  assert.equal(instagramShortcode("https://www.instagram.com/reel/AbC123_/"), "AbC123_");

  assert.equal(classifyPost({ value: 500 }, [100, 120, 140, 160, 180]).outcome, "hit");
  assert.equal(classifyPost({ value: 40 }, [100, 120, 140, 160, 180]).outcome, "miss");
  assert.equal(classifyPost({ value: 150 }, [100, 120, 140, 160, 180]).outcome, "normal");
  assert.equal(classifyPost({ value: 500 }, [100]).outcome, "unrated");
  // Floor protects low-volume accounts from false hits
  assert.equal(classifyPost({ value: 15 }, [4, 5, 6], { floors: { hit: 20, baseline: 10 } }).outcome, "normal");
});

test("72-hour analysis CLI end-to-end: one message with the results, no lesson from a single post, IG insights fallback", async () => {
  const now = Date.now();
  const fourDaysAgo = new Date(now - 96 * 3_600_000).toISOString();
  const sixteenDaysAgo = new Date(now - 16 * 86_400_000).toISOString();

  await withMockServer(({ url, res }) => {
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/me/threads") {
      return res.end(JSON.stringify({
        data: [{ id: "th1", text: "Why cold brew tastes smoother\nDetails...", timestamp: fourDaysAgo, permalink: "https://threads.net/@demo/post/1", media_type: "TEXT_POST" }],
      }));
    }
    if (url.pathname === "/th1/insights") {
      return res.end(JSON.stringify({ data: [{ name: "views", total_value: { value: 600 } }] }));
    }
    if (url.pathname === "/178400/media") {
      return res.end(JSON.stringify({
        data: [
          { id: "ig1", caption: "Flat lighting photo", timestamp: fourDaysAgo, like_count: 1, comments_count: 0, permalink: "https://instagram.com/p/IG1/", media_type: "IMAGE" },
          { id: "ig2", caption: "Older post 1", timestamp: sixteenDaysAgo, like_count: 20, comments_count: 5, permalink: "https://instagram.com/p/IG2/", media_type: "IMAGE" },
          { id: "ig3", caption: "Older post 2", timestamp: sixteenDaysAgo, like_count: 18, comments_count: 4, permalink: "https://instagram.com/p/IG3/", media_type: "IMAGE" },
        ],
      }));
    }
    if (url.pathname === "/ig1/insights") {
      res.statusCode = 400;
      return res.end(JSON.stringify({ error: { message: "(#10) Missing instagram_manage_insights" } }));
    }
    if (url.pathname === "/ntfy") {
      return res.end(JSON.stringify({ ok: true }));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: { message: "not found" } }));
  }, async (baseUrl, requests) => {
    const dir = mkdtempSync(join(tmpdir(), "pw-an-"));
    const aiCmd = `${process.execPath} -e 'console.log(JSON.stringify({1:"how-to",2:"masterpiece",lesson:"Use daylight in product photos",hooks:["Hook A"]}));'`;
    writeFileSync(join(dir, "config.json"), JSON.stringify({
      timezone: "UTC",
      brand: { name: "Demo Coffee", language: "English", factsFile: "brand.md" },
      instagram: { userId: "178400", apiBase: baseUrl },
      threads: { apiBase: baseUrl },
      notify: { ntfyServer: `${baseUrl}/ntfy`, ntfyTopic: "valid-long-random-topic-name-1234" },
      ai: { provider: "command", command: aiCmd },
    }));
    writeFileSync(join(dir, "brand.md"), "Demo Coffee roasts small-batch beans.\n");
    writeFileSync(join(dir, ".env"), "INSTAGRAM_TOKEN=ig-t\nTHREADS_TOKEN=th-t\n", { mode: 0o600 });

    // 600 views are six times the median of this account
    mkdirSync(join(dir, "state"), { recursive: true });
    writeMemory({
      hooks: [],
      topics: [],
      lessons: [],
      analyses: [
        { platform: "threads", id: "old1", kind: "text", metric: "views", value: 90, outcome: "normal" },
        { platform: "threads", id: "old2", kind: "text", metric: "views", value: 110, outcome: "normal" },
      ],
    }, join(dir, "state/memory.json"));

    const out = await runNode(["bin/analyze-posts.mjs", "--json"], dir);
    const parsed = JSON.parse(out);
    const thRes = parsed.find((x) => x.platform === "threads");
    const igRes = parsed.find((x) => x.platform === "instagram");
    assert.deepEqual([thRes.multiplier, thRes.baseline, thRes.hooks], [6, 100, undefined]);
    assert.deepEqual([igRes.metric, igRes.value, igRes.baseline, igRes.lessonId], ["engagement", 1, 24, undefined]);

    const saved = readMemory(join(dir, "state/memory.json"));
    assert.deepEqual(saved.lessons, [], "chance alone doubles and halves the numbers of a post: one post teaches nothing");
    const [message, ...more] = requests.filter((r) => r.path === "/ntfy").map((r) => r.body);
    assert.equal(more.length, 0);
    assert.match(message.message, /600 · Why cold brew tastes smoother/);
    assert.doesNotMatch(message.title + message.message, /\b(hit|miss|lesson)\b/i);
  });
});

// An Instagram account with these posts and an AI that answers with `ai(prompt)`. `media` may change between two runs.
const igPost = (id, hours, type, views, caption = id) => ({ id, views, caption, timestamp: new Date(Date.now() - hours * 3_600_000).toISOString(), permalink: `https://instagram.com/p/${id}/`,
  like_count: 1, comments_count: 0, media_type: type === "REELS" ? "VIDEO" : type, media_product_type: type === "REELS" ? "REELS" : "FEED" });
const STYLED = (s) => Object.fromEntries(JSON.parse(/^Posts: (.*)$/m.exec(s)[1]).map((p) => [p.no, p.text.includes("?") ? "question" : "call"]));
async function analyzing({ media, analyses = [], ai = () => ({}) }, fn) {
  await withMockServer(({ url, res }) => {
    const post = media.find((m) => m.id === url.pathname.split("/")[1]);
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/178400/media") return res.end(JSON.stringify({ data: media.toReversed().map(({ views, ...m }) => m) }));
    if (url.pathname.endsWith("/insights")) return res.end(JSON.stringify({ data: post.views == null ? [] : [{ name: "views", values: [{ value: post.views }] }] }));
    res.end(JSON.stringify({ ok: true }));
  }, async (baseUrl, requests) => {
    const dir = mkdtempSync(join(tmpdir(), "pw-analyze-")), memory = join(dir, "state/memory.json"), asked = join(dir, "asked.jsonl");
    writeFileSync(join(dir, "ai.mjs"), `import { appendFileSync, readFileSync } from "node:fs";
      const s = readFileSync(0, "utf8"); appendFileSync(${JSON.stringify(asked)}, JSON.stringify(s) + "\\n"); console.log(JSON.stringify((${ai})(s)));`);
    writeFileSync(join(dir, "config.json"), JSON.stringify({ timezone: "UTC", instagram: { userId: "178400", apiBase: baseUrl }, ai: { provider: "command", command: `${process.execPath} ${join(dir, "ai.mjs")}` },
      notify: { ntfyServer: `${baseUrl}/ntfy`, ntfyTopic: "valid-long-random-topic-name-1234" } }));
    writeFileSync(join(dir, "brand.md"), "Demo Coffee.\n");
    writeFileSync(join(dir, ".env"), "INSTAGRAM_TOKEN=ig-t\n", { mode: 0o600 });
    writeMemory({ analyses }, memory);
    await fn({
      dir,
      run: async (...args) => JSON.parse(await runNode(["bin/analyze-posts.mjs", "--json", ...args], dir)),
      memory: () => readMemory(memory),
      asked: () => (existsSync(asked) ? readFileSync(asked, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []),
      phone: () => requests.filter((r) => r.path === "/ntfy").map((r) => r.body),
    });
  });
}

test("72-hour analysis compares a post only with earlier posts of its own kind and keeps up with several posts a day", async () => {
  // two posts a day; photos of this account get about 300 views, Reels about 1000
  const media = [igPost("photo-1", 240, "IMAGE", 300), igPost("reel-1", 239, "REELS", 1000), igPost("photo-2", 216, "IMAGE", 310), igPost("reel-2", 215, "REELS", 2600),
    igPost("photo-3", 192, "IMAGE", 290), igPost("photo-4", 168, "IMAGE", 90), igPost("carousel-1", 167, "CAROUSEL_ALBUM", 40), igPost("reel-3", 80, "REELS", 900)];
  const reel = (id, value, outcome = "normal") => ({ platform: "instagram", kind: "reel", metric: "views", id, value, outcome, firstLine: "Hit reel" });
  await analyzing({ media, analyses: [reel("r1", 1000), reel("r2", 1100), reel("r3", 3000, "hit")], ai: STYLED }, async ({ run, memory, asked, phone }) => {
    assert.deepEqual((await run()).map((r) => [r.id, r.outcome, r.baseline]), [
      ["photo-1", "unrated", null], ["reel-1", "normal", 1100], ["photo-2", "unrated", null], ["reel-2", "hit", 1050],
      ["photo-3", "normal", 305], ["photo-4", "miss", 300], ["carousel-1", "unrated", null], ["reel-3", "normal", 1100],
    ]);
    assert.deepEqual(memory().lessons, [], "neither the Reel with 2600 views nor the photo with 90 teaches anything");
    const [message, ...more] = phone();
    assert.equal(more.length, 0, "one message for the whole run");
    assert.equal(message.title, "72-hour results · 8 posts");
    assert.match(message.message, /^Instagram image · median of 4 posts: 295 views\n• 310 · photo-2 \(call\)\n• 300[\s\S]*Instagram reel · median of 6 posts: 1050 views\n• 2600 · reel-2/);
    assert.deepEqual(await run(), []);
    assert.equal(asked().length, 1, "every post gets its style once");
    assert.doesNotMatch(asked()[0], /\b(1000|1100|3000|2600|290|views)\b/, "whoever names the style does not see the numbers");
    assert.equal(asked()[0].match(/Hit reel/g).length, 1, "the same first line is asked about once");
  });
});

test("72-hour analysis suggests a lesson only when five posts of a style clearly differ from the others, and only once", async () => {
  const old = (n, style, from) => Array.from({ length: n }, (_, i) => ({ platform: "instagram", kind: "reel", metric: "views", id: style + i, value: from + i, style, firstLine: style + i }));
  const media = [igPost("q4", 100, "REELS", 420, "What is in your cup?")];
  await analyzing({ media, analyses: [...old(3, "question", 400), ...old(12, "call", 30), ...old(3, "other", 20)], ai: STYLED }, async ({ dir, run, memory, phone }) => {
    await run();
    assert.deepEqual(memory().lessons, [], "four questions with ten times the views are not enough");
    media.push(igPost("q5", 90, "REELS", 430, "Milk or no milk?"));
    const rows = await run();
    const [lesson, ...more] = memory().lessons;
    assert.equal(more.length, 0);
    assert.deepEqual([lesson.platform, lesson.kind, lesson.style, lesson.direction, lesson.status], ["instagram", "reel", "question", "more", "pending"]);
    assert.equal(lesson.lesson, "Instagram reel: posts of the style \"question\" get more views than the others. Use it more often.");
    assert.equal(lesson.metric, "median 402 of 5 posts, against 34 of 15 others");
    assert.equal(rows.at(-1).lessonId, lesson.id);
    media.push(igPost("q6", 80, "REELS", 440, "Filter or espresso?"));
    await run();
    assert.equal(memory().lessons.length, 1);
    assert.deepEqual(phone().map((m) => m.title), ["72-hour results · 1 post", "72-hour results · 1 post", "Lesson idea", "72-hour results · 1 post"]);
    assert.match(phone()[2].message, new RegExp(`approve ${lesson.id}`));
    assert.match(await runNode(["bin/memory.mjs", "reject", lesson.id], dir), /rejected/);
    media.push(igPost("q7", 76, "REELS", 450, "Hot or cold?"));
    await run();
    assert.deepEqual(memory().lessons.map((l) => l.status), ["rejected"], "a rejected lesson does not come back");
  });
});

test("72-hour analysis asks again tomorrow when Instagram has no views yet, instead of saving a 0", async () => {
  const media = [igPost("old", 200, "REELS", 0), igPost("empty", 100, "REELS"), igPost("zero", 90, "REELS", 0), igPost("fine", 80, "REELS", 25)];
  await analyzing({ media }, async ({ run }) => {
    assert.deepEqual((await run("--no-ai")).map((r) => [r.id, r.value]), [["old", 0], ["fine", 25]], "after a week a 0 is believed");
    Object.assign(media[1], { views: 22 });
    Object.assign(media[2], { views: 167 });
    assert.deepEqual((await run("--no-ai")).map((r) => [r.id, r.value]), [["empty", 22], ["zero", 167]]);
  });
});

test("--recheck rates old records by their own kind, asks for the missing views and names the lessons that rest on one post", async () => {
  const old = (id, kind, value, baseline, outcome) => ({ platform: "instagram", id, kind, metric: "views", value, baseline, multiplier: Math.round((value / baseline) * 10) / 10, outcome, firstLine: id });
  // the photos were compared with Reels; r5 was saved while Instagram had no views yet
  const analyses = [old("p1", "image", 98, 300, "miss"), old("p2", "image", 81, 90, "normal"), old("p3", "image", 63, 78, "normal"), old("p4", "image", 300, 280, "normal"),
    old("r1", "reel", 900, 300, "hit"), old("r2", "reel", 1000, 310, "hit"), old("r3", "reel", 2600, 320, "hit"), old("r4", "reel", 1100, 330, "hit"), old("r5", "reel", 0, 81, "miss"), old("c1", "carousel", 83, 22, "hit")];
  await analyzing({ media: [igPost("r5", 500, "REELS", 950), igPost("new", 90, "REELS", 700)], analyses }, async ({ dir, run, memory, asked, phone }) => {
    const mem = memory(), pick = (list) => list.map((a) => [a.id, a.value, a.baseline, a.outcome]);
    mem.lessons.push({ id: "l-one", platform: "instagram", lesson: "No photos", sourceId: "p1", status: "approved" }, { id: "l-openings", platform: "instagram", lesson: "Start with the object", status: "approved" }, { id: "l-no", platform: "instagram", lesson: "No Reels", sourceId: "r5", status: "rejected" });
    writeMemory(mem, join(dir, "state/memory.json"));
    const before = memory(), dry = await run("--recheck", "--dry");
    assert.deepEqual(memory(), before, "--dry saves nothing");
    const result = await run("--recheck");
    assert.deepEqual(result, dry);
    assert.deepEqual(pick(result.changed), [["p1", 98, 90, "normal"], ["p4", 300, 90, "hit"], ["r1", 900, 1000, "normal"], ["r2", 1000, 1000, "normal"], ["r4", 1100, 1000, "normal"], ["r5", 950, 1000, "normal"], ["c1", 83, null, "unrated"]]);
    assert.deepEqual(result.changed[0].was, { value: 98, baseline: 300, multiplier: 0.3, outcome: "miss" }, "what it said before is kept");
    assert.deepEqual(result.lessons.map((l) => l.id), ["l-one"]);
    assert.deepEqual(pick(memory().analyses).slice(-2), [["r5", 950, 1000, "normal"], ["c1", 83, null, "unrated"]], "the new post waits for a normal run");
    assert.equal(memory().lessons[0].status, "approved", "the user decides about lessons");
    assert.deepEqual((await run("--recheck")).changed, []);
    assert.match(await runNode(["bin/analyze-posts.mjs", "--recheck"], dir), /Nothing changed[\s\S]*l-one[\s\S]*rests on one post[\s\S]*reject l-one/);
    assert.deepEqual([asked().length, phone().length], [0, 0]);
  });
});

test("niche outlier scanner: median math, Business Discovery CLI, and #10 error hint", async () => {
  const now = Date.now();
  const d = (days) => new Date(now - days * 86_400_000).toISOString();
  const sample = [{
    username: "roastlab",
    bd: {
      username: "roastlab",
      media: {
        data: [
          { media_product_type: "REELS", view_count: 1000, like_count: 30, comments_count: 2, timestamp: d(5), caption: "Normal 1", permalink: "https://ig/1" },
          { media_product_type: "REELS", view_count: 1100, like_count: 35, comments_count: 3, timestamp: d(6), caption: "Normal 2", permalink: "https://ig/2" },
          { media_product_type: "REELS", view_count: 900, like_count: 25, comments_count: 1, timestamp: d(7), caption: "Normal 3", permalink: "https://ig/3" },
          { media_product_type: "REELS", view_count: 1050, like_count: 32, comments_count: 2, timestamp: d(8), caption: "Normal 4", permalink: "https://ig/4" },
          { media_product_type: "REELS", view_count: 5000, like_count: 250, comments_count: 20, timestamp: d(9), caption: "Outlier hook\nBody", permalink: "https://ig/5" },
          { media_product_type: "REELS", view_count: 9000, like_count: 400, comments_count: 40, timestamp: d(1), caption: "Too fresh", permalink: "https://ig/6" },
        ],
      },
    },
  }];
  const res = findOutliers(sample, { threshold: 3, minDays: 3, now });
  assert.equal(res.outliers.length, 1);
  assert.equal(res.outliers[0].firstLine, "Outlier hook");
  assert.ok(res.outliers[0].multiplier >= 4);

  // End-to-end scan-niche.mjs with mock Business Discovery API
  await withMockServer(({ res: httpRes }) => {
    httpRes.setHeader("Content-Type", "application/json");
    httpRes.end(JSON.stringify({ business_discovery: sample[0].bd }));
  }, async (baseUrl) => {
    const dir = mkdtempSync(join(tmpdir(), "pw-niche-"));
    const aiCmd = `${process.execPath} -e 'console.log(JSON.stringify({hooks:[{account:"roastlab",pattern:"question",firstLine:"Why did your pour stall?",multiplier:4.8,link:"https://ig/5"}],topics:[{topic:"Pour-over grind check",theme:"brewing",reason:"High curiosity"}]}))'`;
    writeFileSync(join(dir, "config.json"), JSON.stringify({
      timezone: "UTC",
      brand: { name: "Demo Coffee", language: "English", factsFile: "brand.md" },
      instagram: { userId: "178400", apiBase: baseUrl },
      ai: { provider: "command", command: aiCmd },
    }));
    writeFileSync(join(dir, "brand.md"), "Demo Coffee facts.\n");
    writeFileSync(join(dir, ".env"), "INSTAGRAM_TOKEN=ig-t\n", { mode: 0o600 });
    writeFileSync(join(dir, "niche-accounts.json"), JSON.stringify({ accounts: ["roastlab"], threshold: 3, minDays: 3 }));

    const out = await runNode(["bin/scan-niche.mjs", "--json"], dir);
    const j = JSON.parse(out);
    assert.equal(j.addedHooks.length, 1);
    assert.equal(j.addedHooks[0].estimated, true);
    assert.equal(j.addedTopics.length, 1);
    const saved = readMemory(join(dir, "state/memory.json"));
    assert.equal(saved.hooks.length, 1);
    assert.equal(saved.topics.length, 1);
  });
});

test("keyword Private Reply DM: matching, cooldown, official API call, and reply-comments integration", async () => {
  const rules = [
    { name: "guide", enabled: true, requirePostTrigger: true, keywords: ["guide", "link"], dm: "Here is the link!", commentReply: "Sent via DM!", cooldownReply: "Already sent recently!", cooldownDays: 7 },
    { name: "off", enabled: false, keywords: ["secret"], dm: "Nope" },
  ];
  assert.equal(matchKeywordRule("GUIDE please!", "Comment GUIDE to get it", rules)?.name, "guide");
  assert.equal(matchKeywordRule("guide", "Regular post with no CTA", rules)?.name, "guide"); // short 1-word request
  assert.equal(matchKeywordRule("I wrote a whole paragraph mentioning link somewhere", "Regular post", rules), null);
  assert.equal(matchKeywordRule("secret", "Comment secret", rules), null);

  const st = { sent: {} };
  const t0 = Date.parse("2026-12-01T10:00:00Z");
  assert.equal(isOnCooldown(st, "guide", "Alice", { now: t0 }), false);
  markCooldown(st, "guide", "Alice", t0);
  assert.equal(isOnCooldown(st, "guide", "alice", { now: t0 + 3 * 86_400_000 }), true);
  assert.equal(isOnCooldown(st, "guide", "alice", { now: t0 + 8 * 86_400_000 }), false);

  // Direct sendPrivateReply unit check
  let captured = null;
  const r = await sendPrivateReply({
    igUserId: "178400",
    commentId: "c-99",
    message: "Hello!",
    token: "dm-tok",
    apiBase: "https://graph.facebook.com/v23.0",
    fetchFn: async (u, init) => {
      captured = { u, auth: init.headers.Authorization, body: JSON.parse(init.body) };
      return { ok: true, status: 200, json: async () => ({ message_id: "m-1" }) };
    },
  });
  assert.equal(r.ok, true);
  assert.equal(captured.auth, "Bearer dm-tok");
  assert.deepEqual(captured.body, { recipient: { comment_id: "c-99" }, message: { text: "Hello!" } });

  // End-to-end reply-comments.mjs using separate INSTAGRAM_DM_TOKEN + cooldown on second comment
  const recent = new Date(Date.now() - 300_000).toISOString();
  let commentSet = [{ id: "c1", text: "GUIDE", username: "reader1", timestamp: recent }];
  await withMockServer(({ req, url, res }) => {
    res.setHeader("Content-Type", "application/json");
    if (req.method === "GET" && url.pathname === "/178400") return res.end(JSON.stringify({ username: "democoffee" }));
    if (req.method === "GET" && url.pathname === "/178400/media") {
      return res.end(JSON.stringify({ data: [{ id: "m1", caption: "Comment GUIDE for the PDF!", timestamp: recent, comments_count: 1 }] }));
    }
    if (req.method === "GET" && url.pathname === "/m1/comments") {
      return res.end(JSON.stringify({ data: commentSet }));
    }
    if (req.method === "POST" && url.pathname === "/178400/messages") {
      return res.end(JSON.stringify({ message_id: "mid-123" }));
    }
    if (req.method === "POST" && /\/c\d+\/replies$/.test(url.pathname)) {
      return res.end(JSON.stringify({ id: "rep-1" }));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: { message: "unexpected " + url.pathname } }));
  }, async (baseUrl, requests) => {
    const dir = mkdtempSync(join(tmpdir(), "pw-kdm-"));
    writeFileSync(join(dir, "config.json"), JSON.stringify({
      timezone: "UTC",
      brand: { name: "Demo Coffee", language: "English", factsFile: "brand.md" },
      instagram: { userId: "178400", apiBase: baseUrl, replyToComments: true },
    }));
    writeFileSync(join(dir, "brand.md"), "Demo Coffee\n");
    writeFileSync(join(dir, ".env"), "INSTAGRAM_TOKEN=main-tok\nINSTAGRAM_DM_TOKEN=dm-only-tok\n", { mode: 0o600 });
    writeFileSync(join(dir, "keyword-dm-rules.json"), JSON.stringify(rules));
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(join(dir, "state/comments.json"), JSON.stringify({ seen: {}, first: false, day: "2020-01-01", count: 0 }));

    // First run: sends Private Reply using INSTAGRAM_DM_TOKEN + public commentReply
    await runNode(["bin/reply-comments.mjs", "instagram"], dir);
    const dmCall = requests.find((x) => x.path === "/178400/messages");
    assert.ok(dmCall);
    assert.equal(dmCall.auth, "Bearer dm-only-tok");
    assert.deepEqual(dmCall.body, { recipient: { comment_id: "c1" }, message: { text: "Here is the link!" } });
    const pubReply1 = requests.find((x) => x.path === "/c1/replies");
    assert.equal(pubReply1.query.message, "Sent via DM!");

    // Second comment by same user within 7 days: cooldownReply only, NO second DM
    commentSet = [{ id: "c2", text: "guide", username: "reader1", timestamp: recent }];
    await runNode(["bin/reply-comments.mjs", "instagram"], dir);
    assert.equal(requests.filter((x) => x.path === "/178400/messages").length, 1);
    const pubReply2 = requests.find((x) => x.path === "/c2/replies");
    assert.equal(pubReply2.query.message, "Already sent recently!");
  });
});

test("Instagram token permission auditor handles scopes, Business Discovery, and separate DM token", async () => {
  await withMockServer(({ req, url, res }) => {
    res.setHeader("Content-Type", "application/json");
    const auth = req.headers.authorization || "";
    if (url.pathname === "/me/permissions") {
      const perms = auth === "Bearer dm-tok"
        ? [{ permission: "instagram_manage_messages", status: "granted" }]
        : [
            { permission: "instagram_basic", status: "granted" },
            { permission: "instagram_content_publish", status: "granted" },
            { permission: "instagram_manage_comments", status: "granted" },
            { permission: "instagram_manage_insights", status: "granted" },
            { permission: "pages_show_list", status: "granted" },
            { permission: "pages_read_engagement", status: "granted" },
          ];
      return res.end(JSON.stringify({ data: perms }));
    }
    if (url.pathname === "/178400" && url.searchParams.get("fields") === "username") {
      return res.end(JSON.stringify({ username: "democoffee" }));
    }
    if (url.pathname === "/178400" && String(url.searchParams.get("fields")).startsWith("business_discovery")) {
      return res.end(JSON.stringify({ business_discovery: { username: "democoffee" } }));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: { message: "not found" } }));
  }, async (baseUrl) => {
    const res = await auditInstagramPermissions({ token: "main-tok", dmToken: "dm-tok", igUserId: "178400", apiBase: baseUrl });
    assert.equal(res.username, "democoffee");
    assert.equal(res.insights, true);
    assert.equal(res.businessDiscovery, true);
    assert.equal(res.messaging, true);
    assert.equal(res.separateDmToken, true);
    assert.deepEqual(res.missing, ["instagram_manage_messages"]);

    // CLI check
    const dir = mkdtempSync(join(tmpdir(), "pw-perm-"));
    writeFileSync(join(dir, "config.json"), JSON.stringify({ timezone: "UTC", instagram: { userId: "178400", apiBase: baseUrl } }));
    writeFileSync(join(dir, ".env"), "INSTAGRAM_TOKEN=main-tok\nINSTAGRAM_DM_TOKEN=dm-tok\n", { mode: 0o600 });
    const out = await runNode(["bin/refresh-tokens.mjs", "--permissions"], dir);
    assert.match(out, /Insights API \(views\/saves\): READY/);
    assert.match(out, /Niche Scanner \(Business Discovery\): READY/);
    assert.match(out, /DMs & Keyword Private Replies: READY \(via INSTAGRAM_DM_TOKEN\)/);
  });
});

test("two-step copy verifier: deterministic guardrails + AI revision re-check + CLI", async () => {
  const guardrails = {
    blockExaggeratedScale: true,
    forbiddenPhrases: ["Android is out", "RivalBrand"],
    customRules: [{ id: "no-free-ship", pattern: "free shipping", message: "We do local pickup only.", exceptKinds: ["promo"] }],
  };
  const issues = checkGuardrails(
    "Thousands of users love us! Android is out now with free shipping at https://evil.example/x",
    { platform: "threads", kind: "post", allowedLinks: ["demo.example"], guardrails },
  );
  assert.deepEqual(issues.map((i) => i.rule).sort(), ["exaggerated-scale", "forbidden-phrase", "foreign-link", "no-free-ship"]);

  // exceptKinds skips custom rule
  const promoIssues = checkGuardrails("Enjoy free shipping at https://demo.example/deal", { kind: "promo", allowedLinks: ["demo.example"], guardrails });
  assert.equal(promoIssues.length, 0);

  // Step B: AI fixes draft and passes re-check
  const fixed = await verifyCopy("Android is out!", {
    guardrails,
    askAi: async () => ({ status: "fixed", issues: ["removed premature launch claim"], text: "Join our beta waitlist today." }),
  });
  assert.equal(fixed.status, "fixed");
  assert.equal(fixed.text, "Join our beta waitlist today.");

  // Step B: AI revision still violates deterministic guardrail -> forced reject
  const rejected = await verifyCopy("Android is out!", {
    guardrails,
    askAi: async () => ({ status: "fixed", issues: [], text: "Android is out on RivalBrand!" }),
  });
  assert.equal(rejected.status, "reject");
  assert.ok(rejected.issues.length >= 2);

  // CLI exit codes: 0 for clean, 1 for reject
  const dir = mkdtempSync(join(tmpdir(), "pw-ver-"));
  writeFileSync(join(dir, "config.json"), JSON.stringify({
    timezone: "UTC",
    brand: { name: "Demo Coffee", allowedLinks: ["demo.example"], guardrails },
  }));
  const cleanOut = await runNode(["bin/verify-copy.mjs", "--platform", "threads", "--json", "Fresh roast at https://demo.example"], dir);
  assert.equal(JSON.parse(cleanOut).status, "clean");
  await assert.rejects(() => runNode(["bin/verify-copy.mjs", "--platform", "threads", "Android is out now"], dir));
});

test("ntfy APNs chunking, action buttons, and daily summary reminders", async () => {
  const para = "Türkçe içerik özeti ".repeat(40); // ~960 bytes
  const longMsg = [para, para, para, para].join("\n\n");
  const chunks = splitMessage(longMsg, 2600);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) assert.ok(Buffer.byteLength(c) <= 2600);

  const sentPayloads = [];
  const fakeFetch = async (_u, init) => {
    sentPayloads.push(JSON.parse(init.body));
    return { ok: true };
  };
  const ok = await notifyChunked("Daily summary", longMsg, 3, "memo", {
    delayMs: 0,
    sequenceId: "sum-1",
    actions: [{ action: "view", label: "Open", url: "https://demo.example" }],
    fetchFn: fakeFetch,
  });
  assert.equal(ok, true);
  assert.equal(sentPayloads.length, chunks.length);
  assert.match(sentPayloads[0].title, /\(1\/2\)$/);
  assert.equal(sentPayloads[0].actions, undefined);
  assert.deepEqual(sentPayloads.at(-1).actions, [{ action: "view", label: "Open", url: "https://demo.example" }]);
  assert.equal(sentPayloads[0].sequence_id, "sum-1-1");

  // Single notify caps body at MAX_NOTIFY_BYTES (3000)
  sentPayloads.length = 0;
  await notify("Big", "a".repeat(5000), 3, "", { fetchFn: fakeFetch });
  assert.ok(Buffer.byteLength(sentPayloads[0].message) <= MAX_NOTIFY_BYTES);

  // Summary CLI shows expiring Threads token + pending lesson reminders
  const dir = mkdtempSync(join(tmpdir(), "pw-sum-"));
  writeFileSync(join(dir, "config.json"), JSON.stringify({ timezone: "UTC" }));
  mkdirSync(join(dir, "state"), { recursive: true });
  writeFileSync(join(dir, "state/tokens.json"), JSON.stringify({
    threads: { refreshedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString() },
  }));
  const mem = readMemory(join(dir, "state/memory.json"));
  addLesson(mem, { lesson: "Open with a visual contrast" });
  writeMemory(mem, join(dir, "state/memory.json"));

  const out = await runNode(["bin/summary.mjs", "--print"], dir);
  assert.match(out, /Threads token expires in \d+ day\(s\)/);
  assert.match(out, /1 performance lesson\(s\) awaiting review/);
});
