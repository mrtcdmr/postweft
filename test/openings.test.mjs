// The same film with different first seconds: which opening do people stay for?
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { judgeOpenings } from "../lib/openings.mjs";

function setup(t, reels, { skip = true } = {}) {
  const home = mkdtempSync(join(tmpdir(), "postweft-openings-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const put = (name, value) => writeFileSync(join(home, name), typeof value === "string" ? value : JSON.stringify(value), { mode: 0o600 });
  for (const d of ["queue", "state"]) mkdirSync(join(home, d));
  put("config.json", { timezone: "UTC", instagram: { userId: "brand", apiBase: "https://instagram.example" }, notify: { ntfyServer: "https://ntfy.example/", ntfyTopic: "a-long-random-test-topic" } });
  put(".env", "INSTAGRAM_TOKEN=test\n");
  put("fake.mjs", `
    import { appendFileSync, readFileSync } from "node:fs";
    const reels = () => JSON.parse(readFileSync(${JSON.stringify(join(home, "reels.json"))}, "utf8"));
    globalThis.fetch = async (url, init) => {
      const u = new URL(url);
      if (u.host === "ntfy.example") { appendFileSync(${JSON.stringify(join(home, "phone.jsonl"))}, init.body + "\\n"); return Response.json({}); }
      const [, id, edge] = u.pathname.split("/"), r = reels().find((x) => x.id === id), metrics = (u.searchParams.get("metric") || "").split(",");
      if (edge === "media") return Response.json({ data: reels().filter((x) => x.listed).map((x) => ({ id: x.id, timestamp: x.at, media_type: "VIDEO", media_product_type: "REELS", permalink: "https://www.instagram.com/reel/" + x.id + "/", caption: "Film" })) });
      if (edge !== "insights" || (${!skip} && metrics.includes("reels_skip_rate"))) return Response.json({ error: { message: "metric is not available" } });
      const values = { views: r.views, reach: r.views - 10, reels_skip_rate: r.skip, ig_reels_avg_watch_time: r.watch * 1000, likes: 1, comments: 0, shares: 0, saved: 0 };
      return Response.json({ data: metrics.map((name) => ({ name, values: [{ value: values[name] }] })) });
    };`);
  const publish = (list) => {
    put("reels.json", list.map((r) => ({ ...r, id: r.id || r.opening, at: new Date(Date.now() - r.hours * 3600e3).toISOString() })));
    for (const r of list) put(`queue/${r.id || r.opening}.json`, { platform: "instagram", kind: "reel", at: "2026-12-01T18:00", caption: "Film", video: "x.mp4", status: r.status || "published",
      ...(r.opening ? { trial: "manual", test: { name: "launch", opening: r.opening } } : {}), mediaId: r.id || r.opening, link: `https://www.instagram.com/reel/${r.id || r.opening}/`, publishedAt: new Date(Date.now() - r.hours * 3600e3).toISOString() });
  };
  publish(reels);
  const run = (...args) => {
    const r = spawnSync(process.execPath, ["--import", pathToFileURL(join(home, "fake.mjs")).href, ...args], { env: { ...process.env, POSTWEFT_HOME: home }, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr); return r.stdout;
  };
  appendFileSync(join(home, "phone.jsonl"), "");
  const phone = () => readFileSync(join(home, "phone.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  return { home, put, publish, run, phone, memory: () => JSON.parse(readFileSync(join(home, "state/memory.json"), "utf8")) };
}
const analyze = ["bin/analyze-posts.mjs", "--no-ai"];

test("the phone hears once which opening people stayed for, and why", (t) => {
  const s = setup(t, [{ opening: "question", hours: 100, views: 320, skip: 48, watch: 6.2 }, { opening: "object", hours: 90, views: 300, skip: 31, watch: 9.1 }, { opening: "number", hours: 80, views: 290, skip: 52.5, watch: 5.8 }]);
  for (let i = 0; i < 2; i++) s.run(...analyze);
  assert.equal(s.phone().length, 1);
  const { title, message } = s.phone()[0];
  assert.match(title, /launch/);
  assert.match(message, /^"object" holds best: 31% left in the first 3 seconds\./);
  assert.match(message, /question: 48% left, 6\.2 s watched on average, 310 viewers/);
  assert.match(message, /number: 52\.5% left/);
  const [lesson] = s.memory().lessons;
  assert.equal(lesson.status, "pending", "nothing is learned without the user");
  assert.match(lesson.lesson, /"object"/);
  assert.deepEqual(s.memory().analyses, [], "trials do not move the median of the normal Reels");
});

test("a small difference is not sold as a result: it waits, and after a week it says so", (t) => {
  const close = (hours) => [{ opening: "question", hours, views: 200, skip: 44, watch: 6 }, { opening: "object", hours, views: 210, skip: 40, watch: 6.3 }];
  const s = setup(t, close(80));
  s.run(...analyze);
  assert.deepEqual(s.phone(), []);
  s.publish(close(24 * 7 + 1));
  for (let i = 0; i < 2; i++) s.run(...analyze);
  assert.equal(s.phone().length, 1);
  assert.match(s.phone()[0].message, /^No clear difference/);
  assert.deepEqual(s.memory().lessons, []);
});

test("a Reel that is gone does not block the result for ever, and a name can be used for a new test", (t) => {
  const s = setup(t, [{ opening: "question", hours: 200, views: 320, skip: 48, watch: 6 }, { opening: "object", hours: 200, views: 300, skip: 31, watch: 9 }, { opening: "number", hours: 200, views: 290, skip: 20, watch: 11 }]);
  s.put("reels.json", JSON.parse(readFileSync(join(s.home, "reels.json"), "utf8")).filter((r) => r.id !== "number"));
  s.run(...analyze);
  assert.match(s.phone()[0].message, /^"object" holds best/);
  const memory = s.memory();
  memory.tests[0].date = new Date(Date.now() - 150 * 3600e3).toISOString();
  s.put("state/memory.json", memory);
  s.run(...analyze);
  assert.equal(s.phone().length, 1);
  s.publish([{ opening: "face", hours: 90, views: 320, skip: 20, watch: 9 }, { opening: "hand", hours: 90, views: 300, skip: 45, watch: 6 }]);
  s.run(...analyze);
  assert.match(s.phone()[1].message, /^"face" holds best/);
});

test("an opening that was published twice counts as one", () => {
  const r = judgeOpenings([{ opening: "a", viewers: 100, views: 100, skipRate: 20, avgSeconds: 8 }, { opening: "a", viewers: 300, views: 300, skipRate: 40, avgSeconds: 6 }, { opening: "b", viewers: 400, views: 400, skipRate: 60, avgSeconds: 5 }]);
  assert.deepEqual(r.rows.map((x) => [x.opening, x.viewers, x.skipRate, x.avgSeconds]), [["a", 400, 35, 6.5], ["b", 400, 60, 5]]);
  assert.equal(r.winner, "a");
});

test("it waits for every opening, but not for one that was never published", (t) => {
  const s = setup(t, [{ opening: "question", hours: 100, views: 320, skip: 48, watch: 6 }, { opening: "object", hours: 90, views: 300, skip: 31, watch: 9 }, { opening: "number", hours: 60, views: 290, skip: 20, watch: 11 }]);
  s.run(...analyze);
  assert.deepEqual(s.phone(), [], "the third one is not three days old");
  s.publish([{ opening: "question", hours: 100, views: 320, skip: 48, watch: 6 }, { opening: "object", hours: 90, views: 300, skip: 31, watch: 9 }, { opening: "number", hours: 0, views: 0, skip: 0, watch: 0, status: "failed" }]);
  s.run(...analyze);
  assert.match(s.phone()[0].message, /^"object" holds best/);
});

test("without the skip rate the watch time of the same film decides", (t) => {
  const s = setup(t, [{ opening: "question", hours: 100, views: 320, watch: 6.2 }, { opening: "object", hours: 90, views: 300, watch: 9.1 }], { skip: false });
  s.run(...analyze);
  assert.match(s.phone()[0].message, /^"object" holds best: 9\.1 s watched on average\./);
});

test("the learning feed measures the openings at the same age, in a group of their own", (t) => {
  const s = setup(t, [{ opening: "question", hours: 48.2, views: 320, skip: 48, watch: 6.2 }, { opening: "object", hours: 48.1, views: 300, skip: 31, watch: 9.1 }, { id: "normal", hours: 48.1, views: 900, skip: 40, watch: 7, listed: true }]);
  const report = JSON.parse(s.run("bin/adaptive.mjs", "collect"));
  assert.deepEqual(report.openings, { launch: { 2880: [{ opening: "object", skipRate: 31, avgSeconds: 9.1, views: 300 }, { opening: "question", skipRate: 48, avgSeconds: 6.2, views: 320 }] } });
  const { samples } = JSON.parse(readFileSync(join(s.home, "state/adaptive.json"), "utf8"));
  assert.deepEqual(samples.map((x) => [x.key, x.group.split("/")[1]]).sort(), [["instagram:normal", "reel"], ["instagram:object", "trial"], ["instagram:question", "trial"]]);
});

test("queue-add ties an opening to its test, and only as a trial that stays one", (t) => {
  const s = setup(t, []);
  s.put("film.mp4", "x");
  s.put("slots.json", { instagram: { reel: { days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, ["18:00"]])) } } });
  const add = (...args) => spawnSync(process.execPath, ["bin/queue-add.mjs", "--platform", "instagram", "--video", join(s.home, "film.mp4"), "--caption", "Film", "--dry", ...args], { env: { ...process.env, POSTWEFT_HOME: s.home }, encoding: "utf8" });
  assert.deepEqual(JSON.parse(add("--test", "launch", "--opening", "object").stdout), { platform: "instagram", kind: "reel", trial: "manual", caption: "Film", video: join(s.home, "film.mp4"), test: { name: "launch", opening: "object" }, slug: "film", at: JSON.parse(add().stdout).at });
  assert.match(add("--test", "launch").stderr, /--opening/);
  assert.match(add("--test", "launch", "--opening", "object", "--trial", "auto").stderr, /manual/);
});
