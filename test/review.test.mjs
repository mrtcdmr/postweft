import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { weeklyExperiment } from "../lib/weekly.mjs";

test("the review page shows the alt text and the AI label, because both are part of the post", async t => {
  const home = mkdtempSync(join(tmpdir(), "postweft-review-label-"));
  const env = { ...process.env, POSTWEFT_HOME: home };
  writeFileSync(join(home, "config.json"), JSON.stringify({ timezone: "UTC" }));
  for (const f of ["1.jpg", "2.jpg"]) writeFileSync(join(home, f), "x");
  writeFileSync(join(home, "alt.txt"), "A <red> cup\nThe price\n");
  const added = spawnSync(process.execPath, ["bin/queue-add.mjs", "--platform", "instagram", "--at", "2030-01-01T10:00", "--review", "week", "--caption", "Hello",
    "--media", `${join(home, "1.jpg")},${join(home, "2.jpg")}`, "--alt-file", join(home, "alt.txt"), "--ai-label", "yes"], { env, encoding: "utf8" });
  assert.equal(added.status, 0, added.stderr);
  const child = spawn(process.execPath, ["bin/review.mjs", "week"], { env, stdio: ["ignore", "pipe", "inherit"] });
  t.after(async () => { const closed = once(child, "exit"); child.kill(); await closed; rmSync(home, { recursive: true, force: true }); });
  const html = await (await fetch((await once(child.stdout, "data")).toString().trim())).text();
  assert.match(html, /<img alt="A &lt;red&gt; cup"[^>]*><p><small>Alt text · A &lt;red&gt; cup/);
  assert.match(html, /Alt text · The price/);
  assert.match(html, /With the AI label/);
});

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
  for (const sent of [{ status: "published" }, { status: "prepared", sentAt: new Date().toISOString() }]) {
    writeFileSync(file, JSON.stringify({ ...item, ...sent }));
    run("queue", ["cancel", id], 1);
  }
  writeFileSync(file, JSON.stringify(item));
  run("queue", ["cancel", id]);
  assert.equal((await post(approve)).status, 409);
  assert.equal(JSON.parse(readFileSync(file)).status, "cancelled");
  assert.deepEqual(list(at), []);
});

test("a film is shown after the assistant has fixed what it found itself, and notes keep the second", async t => {
  const home = mkdtempSync(join(tmpdir(), "postweft-film-review-"));
  const env = { ...process.env, POSTWEFT_HOME: home };
  const run = (args, expected = 0) => {
    const res = spawnSync(process.execPath, ["bin/review.mjs", "launch", ...args], { env, encoding: "utf8" });
    assert.equal(res.status, expected, res.stderr); return expected ? res.stderr : res.stdout;
  };
  writeFileSync(join(home, "config.json"), JSON.stringify({ timezone: "UTC" }));
  mkdirSync(join(home, "film/out"), { recursive: true });
  const video = join(home, "film/out/shop-tr-tall-draft.mp4"), found = join(home, "film/review.md");
  writeFileSync(video, "first cut");

  // the page is the last look of the user, not the first look of anybody
  assert.match(run(["--film", video], 1), /Look at the film yourself first/);
  writeFileSync(found, "# Round 1\n- 4.2 s: the stamp is gone after the cut → drawn from the mark on\n- 7 s: words over the face\n");
  assert.match(run(["--film", video], 1), /Not fixed yet: 7 s: words over the face/);
  writeFileSync(found, "# Round 1\n- 4.2 s: the stamp is gone after the cut → drawn from the mark on\n- 7 s: words over the <face> -> moved up\n- The end is slow → 2 s shorter\n");
  run(["--film", video, "--title", "Shop <film>"]);

  const child = spawn(process.execPath, ["bin/review.mjs", "launch"], { env, stdio: ["ignore", "pipe", "inherit"] });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) { const closed = once(child, "exit"); child.kill(); await closed; }
    rmSync(home, { recursive: true, force: true });
  });
  const base = (await once(child.stdout, "data"))[0].toString().trim();
  const view = async (query = "") => (await fetch(base + query, { headers: { "Accept-Language": "en" } })).text();
  let html = await view();
  assert.match(html, /Shop &lt;film&gt;/);
  assert.match(html, /4\.2 s[\s\S]*the stamp is gone after the cut[\s\S]*drawn from the mark on[\s\S]*words over the &lt;face&gt;[\s\S]*2 s shorter/);
  const media = new URL(html.match(/<video[^>]* src="([^"#]+)/)[1], base);
  assert.equal(await (await fetch(media)).text(), "first cut");

  // one small script reads the second; the policy names exactly this one
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  const policy = (await fetch(base)).headers.get("content-security-policy");
  assert.match(policy, /default-src 'none'/);
  assert.ok(policy.includes(`script-src 'sha256-${createHash("sha256").update(scripts[0][1]).digest("base64")}';`));
  assert.doesNotMatch(scripts[0][1], /fetch|XMLHttp|innerHTML|cookie|storage|location/i);

  const action = () => new URL(html.match(/action="(note\/[^"]+)"/)[1], base);
  const note = (url, body, origin = new URL(base).origin) => fetch(url, { method: "POST", redirect: "manual", headers: { Origin: origin }, body: new URLSearchParams(body) });
  const res = await note(action(), { at: "12.4", text: "Kuyruk uzuyor <b>" });
  assert.equal(res.status, 303);
  html = await (await fetch(new URL(res.headers.get("location"), base))).text();
  assert.match(html, /src="[^"]+#t=12\.4"/, "the film goes on where the note was written");
  assert.match(html, /12\.4 s[\s\S]*Kuyruk uzuyor &lt;b&gt;/);
  assert.equal((await note(action(), { at: "3", text: "Too fast" })).status, 303);
  for (const [body, status] of [[{ at: "", text: "no second" }, 400], [{ at: "-1", text: "x" }, 400], [{ at: "5", text: "  " }, 400], [{ at: "5", text: "x".repeat(30000) }, 413]])
    assert.equal((await note(action(), body)).status, status);
  assert.equal((await note(action(), { at: "5", text: "x" }, "https://example.org")).status, 403);
  assert.match(run(["--notes"]), /shop-tr-tall\n +n2 +3\.0 s +Too fast\n +n1 +12\.4 s +Kuyruk uzuyor <b>/, "in the order of the film");

  // a new version has to answer every note, and keeps them
  writeFileSync(video.replace("-draft", ""), "second cut");
  assert.match(run(["--film", video.replace("-draft", "")], 1), /Answer the open notes first: n2 .* n1/);
  run(["--done", "n1", "The tail keeps its length"]);
  run(["--done", "n2", "Slower from 2.6 s"]);
  run(["--done", "n9", "?"], 1);
  const old = action();
  run(["--film", video.replace("-draft", ""), "--title", "Shop"]);
  html = await view();
  assert.equal([...html.matchAll(/<article/g)].length, 1, "the draft and the finished film are the same film");
  assert.match(html, /Kuyruk uzuyor[\s\S]*The tail keeps its length/);
  assert.equal((await note(old, { at: "1", text: "late" })).status, 409, "a note for a version that is gone");
  assert.equal((await fetch(media)).status, 404);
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

test("film review page renders clickable transcript words, saves cuts, and prints --cut spec", async t => {
  const home = mkdtempSync(join(tmpdir(), "postweft-review-cuts-"));
  const env = { ...process.env, POSTWEFT_HOME: home };
  writeFileSync(join(home, "config.json"), JSON.stringify({ timezone: "UTC" }));
  const video = join(home, "talk.mp4");
  const found = join(home, "review.md");
  const words = join(home, "talk.words.json");
  writeFileSync(video, "fake video");
  writeFileSync(found, "- 1.0 s: loud breath → trimmed before review\n");
  writeFileSync(words, JSON.stringify([
    { w: "Hello", a: 0.2, b: 0.6 },
    { w: "um", a: 0.8, b: 1.2 },
    { w: "world.", a: 1.4, b: 1.9 },
  ]));
  const stage = spawnSync(process.execPath, [
    "bin/review.mjs", "talk", "--film", video, "--found", found, "--transcript", words,
  ], { env, encoding: "utf8" });
  assert.equal(stage.status, 0, stage.stderr);
  assert.match(stage.stdout, /3 words loaded/);

  const child = spawn(process.execPath, ["bin/review.mjs", "talk"], { env, stdio: ["ignore", "pipe", "inherit"] });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) { const closed = once(child, "exit"); child.kill(); await closed; }
    rmSync(home, { recursive: true, force: true });
  });
  const base = (await once(child.stdout, "data")).toString().trim();
  const html = await (await fetch(base)).text();
  assert.match(html, /class="word" data-a="0\.8" data-b="1\.2">um<\/button>/);
  const cutAction = new URL(html.match(/action="(cut\/[^"]+)"/)[1], base);

  const Origin = new URL(base).origin;
  const saved = await fetch(cutAction, {
    method: "POST",
    redirect: "manual",
    headers: { Origin, "Content-Type": "application/x-www-form-urlencoded" },
    body: "cuts=0.80-1.20",
  });
  assert.equal(saved.status, 303);

  const after = await (await fetch(base)).text();
  assert.match(after, /class="word cut" data-a="0\.8" data-b="1\.2">um<\/button>/);

  const cli = spawnSync(process.execPath, ["bin/review.mjs", "talk", "--cuts"], { env, encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /talk: --cut 0\.80-1\.20/);

  // Test pinning a frame coordinate (x, y) on a review note
  const noteAction = new URL(html.match(/action="(note\/[^"]+)"/)[1], base);
  const pinned = await fetch(noteAction, {
    method: "POST",
    redirect: "manual",
    headers: { Origin, "Content-Type": "application/x-www-form-urlencoded" },
    body: "at=1.2&x=0.35&y=0.62&text=Move+logo+left",
  });
  assert.equal(pinned.status, 303);
  const withPin = await (await fetch(base)).text();
  assert.match(withPin, /\(35%, 62%\)/);

  const notesCli = spawnSync(process.execPath, ["bin/review.mjs", "talk", "--notes"], { env, encoding: "utf8" });
  assert.equal(notesCli.status, 0, notesCli.stderr);
  assert.match(notesCli.stdout, /\(35%, 62%\).*Move logo left/);
});
