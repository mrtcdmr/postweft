import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { weeklyExperiment } from "../lib/weekly.mjs";

test("mobile approval freezes media, rejects old previews and queues one platform exactly once", async t => {
  const home = mkdtempSync(join(tmpdir(), "postweft-review-"));
  const env = { ...process.env, POSTWEFT_HOME: home };
  const run = (cmd, args, expected = 0) => {
    const res = spawnSync(process.execPath, [`bin/${cmd}.mjs`, ...args], { env, encoding: "utf8" });
    assert.equal(res.status, expected, res.stderr); return res.stdout;
  };
  const queue = join(home, "queue");
  writeFileSync(join(home, "config.json"), JSON.stringify({ timezone: "UTC", threads: { topicTag: "Demo" } }));
  const at = new Date(Date.now() + 86400e3).toISOString().slice(0, 16);
  const later = new Date(Date.now() + 2 * 86400e3).toISOString().slice(0, 16);
  const video = join(home, "movie.mp4");
  const stage = (platform, ...args) => run("queue-add", ["--platform", platform, "--at", at, "--review", "week", ...args]);
  writeFileSync(video, "first version");
  stage("threads", "--caption", "See #tag <test>", "--video", video);
  stage("x", "--caption", "More at https://example.com");
  const child = spawn(process.execPath, ["bin/review.mjs", "week"], { env, stdio: ["ignore", "pipe", "inherit"] });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) { const closed = once(child, "exit"); child.kill(); await closed; }
    rmSync(home, { recursive: true, force: true });
  });
  const [output] = await once(child.stdout, "data");
  const base = output.toString().trim();
  const view = async () => (await fetch(base)).text();
  const action = html => new URL(html.match(/action="(approve\/threads\/[^"]+)"/)[1], base);
  const old = await view();
  assert.match(old, /See &lt;test&gt;/);
  assert.match(old, /0\.2 USD/);
  assert.equal((await fetch(new URL("/", base))).status, 404);
  // Browsers add the origin of the page to a form, or "null" when the page forbids every referrer.
  const { headers } = await fetch(base);
  const Origin = headers.get("referrer-policy") === "no-referrer" ? "null" : new URL(base).origin;
  const post = url => fetch(url, { method: "POST", redirect: "manual", headers: { Origin } });
  writeFileSync(video, "second version");
  stage("threads", "--caption", "New caption", "--video", video);
  assert.equal((await post(action(old))).status, 409);
  const current = await view();
  const approve = action(current);
  writeFileSync(video, "later edit");
  const media = new URL(current.match(/src="(media\/[^"]+)"/)[1], base);
  const slice = await fetch(media, { headers: { Range: "bytes=0-5" } });
  assert.equal(slice.status, 206); assert.equal(await slice.text(), "second");
  assert.equal((await fetch(approve)).status, 404);
  for (const foreign of ["https://example.org", "null"])
    assert.equal((await fetch(approve, { method: "POST", headers: { Origin: foreign } })).status, 403);
  assert.deepEqual(readdirSync(queue), []);
  assert.deepEqual((await Promise.all([post(approve), post(approve)])).map(r => r.status), [303, 303]);
  const list = date => JSON.parse(run("queue", ["list", date.slice(0, 10)])).posts;
  assert.equal(list(at).length, 1);
  const [{ id }] = list(at);
  const file = join(queue, id);
  const item = JSON.parse(readFileSync(file));
  assert.equal(item.caption, "New caption");
  assert.equal(readFileSync(item.video, "utf8"), "second version");
  run("queue", ["move", id, "2000-01-01T12:00"], 1);
  run("queue", ["move", id, later]);
  assert.deepEqual(list(at), []);
  assert.equal(list(later)[0].id, id);
  writeFileSync(file, JSON.stringify({ ...item, status: "prepared" }));
  run("queue", ["cancel", id], 1);
  writeFileSync(file, JSON.stringify(item));
  run("queue", ["cancel", id]);
  assert.equal((await post(approve)).status, 409);
  assert.equal(JSON.parse(readFileSync(file)).status, "cancelled");
  assert.deepEqual(list(at), []);
});

test("weekly report compares matching formats and metrics, even with sparse or mixed data", () => {
  const p = (views, text, kind = "reel") => ({ platform: "instagram", views, text, kind });
  const rows = [p(12, "One"), p(8, "Two"), p(3, "a".repeat(61)), p(5, "b".repeat(70))];
  const result = weeklyExperiment([...rows, p(900, "Photo", "image")], "instagram");
  assert.equal(result.shortAverage, 10); assert.equal(result.longAverage, 4);
  assert.match(result.message, /Test a shorter opening/);
  assert.equal(weeklyExperiment(rows, "youtube").comparable, false);
  assert.equal(weeklyExperiment([rows[0], rows[1], { ...rows[2], views: undefined, reach: 3 }, rows[3]], "instagram").comparable, false);
});

test("an approved reel is prepared early, published when due and linked in the summary", async t => {
  const home = mkdtempSync(join(tmpdir(), "postweft-reel-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const movie = join(home, "example.mp4"), mock = join(home, "api.mjs");
  const at = new Date(Date.now() + 3600e3).toISOString().slice(0, 16);
  const due = Date.parse(at + "Z");
  writeFileSync(movie, "approved reel");
  writeFileSync(join(home, "config.json"), JSON.stringify({ timezone: "UTC", instagram: { userId: "example" },
    media: { mode: "dir", dir: join(home, "media"), publicBaseUrl: "https://media.example" } }));
  writeFileSync(mock, `
    import assert from "node:assert/strict";
    Date.now = () => Number(process.env.TEST_NOW);
    globalThis.fetch = async (url, init) => {
      const u = new URL(url);
      assert.equal(u.host, "graph.facebook.com");
      if (u.pathname.endsWith("/example/media")) {
        assert.equal(u.searchParams.get("caption"), "Reel preview");
        return Response.json({id:"container"});
      }
      if (u.pathname.endsWith("/container")) return Response.json({status_code:"FINISHED"});
      if (u.pathname.endsWith("/media_publish")) {
        assert.equal(u.searchParams.get("creation_id"), "container");
        assert.ok(Date.now() >= ${due});
        return Response.json({id:"published"});
      }
      if (u.pathname.endsWith("/published")) return Response.json({permalink:"https://example.org/reel"});
      throw new Error("Unexpected test endpoint");
    };`);
  const env = { ...process.env, POSTWEFT_HOME: home, INSTAGRAM_TOKEN: "test" };
  const run = (args, now = Date.now()) => {
    const res = spawnSync(process.execPath, ["--import", mock, ...args], { env: { ...env, TEST_NOW: String(now) }, encoding: "utf8" });
    assert.equal(res.status, 0, res.stderr); return res.stdout;
  };
  const staged = run(["bin/queue-add.mjs", "--review", "example", "--platform", "instagram", "--video", movie,
    "--at", at, "--caption", "Reel preview"]);
  const revision = staged.trim().split(" ").at(-1);
  const id = run(["--input-type=module", "-e",
    'import {approveReview} from "./lib/review.mjs"; console.log(await approveReview("example","instagram",process.argv[1]))', revision]).trim();
  const current = () => JSON.parse(readFileSync(join(home, "queue", id)));
  run(["bin/publish-queue.mjs"], due - 40 * 60e3);
  assert.equal(current().status, "prepared");
  run(["bin/publish-queue.mjs"], due);
  assert.equal(current().status, "published");
  assert.match(run(["bin/summary.mjs", "--print"], due), /https:\/\/example\.org\/reel/);
});
