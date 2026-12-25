import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { createStudio } from "../lib/studio.mjs";
import { browserHandler, uiAssets } from "../lib/studio-http.mjs";

async function fixture(t, kind = "starter") {
  const root = await mkdtemp(join(tmpdir(), "pw-studio-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, "draft");
  await mkdir(dir);
  for (const name of ["video.html", "timeline.mjs"]) {
    const original = await readFile(new URL(`../video/templates/${kind}/${name}`, import.meta.url), "utf8");
    await writeFile(join(dir, name), original);
  }
  return { root, dir };
}

test("Starter preview runs the template and saves strictly typed overrides", async t => {
  const { dir } = await fixture(t);
  const studio = await createStudio(dir);
  const initial = await studio.dispatch("state");
  const settings = structuredClone(initial.settings);
  settings.data.hook = '</script><img src=x onerror="alert(1)">';
  settings.timing.starts = [3, 6, 9];
  settings.timing.end = 12;
  settings.timing.duration = 16;
  settings.musicLevel = 0.17;
  const channel = "preview-channel-unique";
  const { html } = await studio.dispatch("preview", { settings, channel });
  assert.match(html, /window\.render = \(t\)/);
  assert.match(html, /preview-channel-unique/);
  assert.doesNotMatch(html, /<img src=x/);
  const saved = await studio.dispatch("save", { settings, version: initial.version });
  assert.notEqual(saved.version, initial.version);
  assert.deepEqual(JSON.parse(await readFile(join(dir, "studio-overrides.json"), "utf8")), settings);
  assert.deepEqual((await (await createStudio(dir)).dispatch("state")).settings, settings);
  await assert.rejects(studio.dispatch("save", {
    version: saved.version, settings: { ...settings, musicLevel: 2 },
  }), /Music level/);
  await assert.rejects(studio.dispatch("save", {
    version: initial.version, settings,
  }), /changed in another view/);
});

test("Carousel preview uses the slide renderer and refuses linked workspace paths", async t => {
  const { root, dir } = await fixture(t, "carousel");
  const target = join(root, "other.txt");
  await writeFile(target, "outside");
  const studio = await createStudio(dir);
  const { settings, version, platforms } = await studio.dispatch("state");
  assert.deepEqual(platforms, ["instagram", "threads", "facebook", "x"]);
  settings.data.tips = [{ title: "New tip", note: "<strong>plain text</strong>" }];
  settings.closing = false;
  const { html } = await studio.dispatch("preview", { settings, channel: "preview-channel-carousel" });
  assert.match(html, /window\.render = \(i\)/);
  assert.match(html, /"SLIDES":2/);
  await symlink(target, join(dir, "studio-overrides.json"));
  await assert.rejects(studio.dispatch("save", { settings, version }), /without links/);
  assert.equal(await readFile(target, "utf8"), "outside");
});

test("Queue staging exposes exact final content and enforces one approval of a current snapshot", async t => {
  const { root, dir } = await fixture(t);
  const at = "2099-12-18T12:00";
  const backendFolder = join(root, "reviews");
  const entries = new Map();
  const approvals = [];
  let seq = 0;
  const studio = await createStudio(dir, {
    async runCommand(script, args) {
      if (script === "video/build.mjs") {
        assert.deepEqual(args, [dir]);
        await writeFile(dir + ".mp4", "test video bytes");
        await writeFile(dir + ".jpg", "test cover bytes");
        return "";
      }
      assert.equal(script, "bin/queue-add.mjs");
      const options = Object.fromEntries(Array.from({ length: args.length / 2 }, (_, i) => args.slice(i * 2, i * 2 + 2)));
      assert.ok(options["--review"]);
      assert.equal(await readFile(options["--caption-file"], "utf8"), "Original #caption");
      const revision = "revision-" + ++seq;
      const folder = join(backendFolder, revision);
      await mkdir(folder, { recursive: true });
      const snapshots = [];
      for (const [option, extension] of [["--video", ".mp4"], ["--cover", ".jpg"]]) {
        const target = join(folder, "snapshot" + extension);
        await writeFile(target, await readFile(options[option]));
        snapshots.push(target);
      }
      entries.set(options["--platform"], { revision, timezone: "UTC", item: {
        platform: options["--platform"], caption: "Original", at: options["--at"], video: snapshots[0], cover: snapshots[1],
      } });
      return "";
    },
    async reviewBackend() {
      return {
        assets: item => [item.video, item.cover], reviewDir: () => backendFolder, reviews: () => [...entries.values()],
        validPostingTime: () => true, fromLocal: value => new Date(value + "Z"),
        async approveReview(...args) { approvals.push(args); },
      };
    },
  });
  let state = await studio.dispatch("state");
  const stage = platform => studio.dispatch("stage", { platform, at, caption: "Original #caption", title: "", version: state.version });
  await assert.rejects(stage("instagram"), /Render the current project/);
  state = await studio.dispatch("render", { version: state.version });
  const first = await stage("threads");
  assert.equal(first.caption, "Original");
  assert.equal(first.instant, "2099-12-18T12:00:00.000Z");
  const media = await studio.dispatch("media", { id: first.files[0].id, offset: 0 });
  assert.equal(Buffer.from(media.base64, "base64").toString(), "test video bytes");
  assert.deepEqual(approvals, []);
  const second = await stage("threads");
  const approve = id => studio.dispatch("approve", { platform: "threads", id, version: state.version });
  await assert.rejects(approve(first.id), /no longer current/);
  await studio.dispatch("discard", { platform: "threads", id: first.id, version: state.version });
  const results = await Promise.allSettled([approve(second.id), approve(second.id)]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(approvals.length, 1);
  assert.equal(approvals[0][2], "revision-2");
  await assert.rejects(approve(second.id), /no longer current/);
  await assert.rejects(stage("threads"), /unavailable/);
  const instagram = await stage("instagram");
  await writeFile(entries.get("instagram").item.video, "replacement bytes");
  await assert.rejects(studio.dispatch("approve", { id: instagram.id, platform: "instagram", version: state.version }), /media changed/i);
  await assert.rejects(studio.dispatch("media", { id: "../../other", offset: 0 }), /unavailable/);
  const tiktok = await stage("tiktok");
  const newSettings = structuredClone(state.settings);
  newSettings.data.hook = "Updated hook";
  state = await studio.dispatch("save", { settings: newSettings, version: state.version });
  await assert.rejects(studio.dispatch("approve", { id: tiktok.id, platform: "tiktok", version: state.version }), /no longer current/);
});

test("Gemini and speech quotes require distinct, one-use approval", async t => {
  const { dir } = await fixture(t);
  const calls = [];
  const studio = await createStudio(dir, {
    async runCommand(script, args) {
      calls.push([script, ...args]);
      return JSON.stringify({ id: "receipt-1", summary: "Estimated charge USD 0.10" });
    },
  });
  let state = await studio.dispatch("state");
  const quote = await studio.dispatch("quote", { version: state.version, type: "image", prompt: "An original illustration" });
  assert.deepEqual(calls[0], ["bin/generate-media.mjs", "--dir", dir, "--type", "image", "--prompt", "An original illustration"]);
  await assert.rejects(studio.dispatch("generate", { version: state.version, id: "receipt-1" }), /fresh quote/);
  const generated = await studio.dispatch("generate", { version: state.version, id: quote.id });
  assert.deepEqual(calls[1].slice(-2), ["--approve", "receipt-1"]);
  state = generated.state;
  await assert.rejects(studio.dispatch("generate", { version: state.version, id: quote.id }), /fresh quote/);
  const speech = await studio.dispatch("quote", { version: state.version, type: "speech" });
  assert.deepEqual(calls[2], ["video/voice.mjs", dir, "--quote"]);
  await writeFile(join(dir, "other.json"), "{}");
  await assert.rejects(studio.dispatch("generate", { version: state.version, id: speech.id }), /project changed/);
  assert.equal(calls.length, 3);
});

test("Browser transport authenticates the exact host, origin and CSRF token", async () => {
  const origin = "http://127.0.0.1:46000";
  const secret = "test-secret-token";
  const calls = [];
  const handler = browserHandler({ dispatch: async (...args) => { calls.push(args); return { ok: true }; } },
    await uiAssets(), () => origin, secret);
  async function request(headers, body = '{"action":"state","input":{}}', method = "POST", url = "/api") {
    const req = Object.assign(Readable.from([Buffer.from(body)]), { headers, method, url });
    let response;
    const res = {
      writeHead(status, headers) { response = { status, headers }; },
      end(body) { response.body = body; },
    };
    await handler(req, res);
    return response;
  }
  const valid = { host: "127.0.0.1:46000", origin, "content-type": "application/json", "x-studio-token": secret };
  assert.equal((await request({ ...valid, host: "example.test:46000" })).status, 403);
  assert.equal((await request({ ...valid, origin: "null" })).status, 403);
  assert.equal((await request({ ...valid, origin: undefined })).status, 403);
  assert.equal((await request({ ...valid, "x-studio-token": undefined })).status, 403);
  assert.equal((await request(valid, "x".repeat(65537))).status, 413);
  assert.equal(calls.length, 0);
  assert.equal((await request(valid)).status, 200);
  assert.deepEqual(calls, [["state", {}]]);
  const page = await request({ host: valid.host }, "", "GET", "/");
  assert.match(page.body, /Live preview/);
  assert.doesNotMatch(page.body, /test-secret-token/);
  assert.match(page.headers["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.equal((await request({ host: valid.host }, "", "GET", "/.env")).status, 404);
});

test("Starter lists local media and saves only existing assets of the expected type", async t => {
  const { dir } = await fixture(t);
  await mkdir(join(dir, "assets"));
  for (const name of ["loop.mp3", "sky.mp4", "notes.txt"]) await writeFile(join(dir, "assets", name), "fixture");
  const studio = await createStudio(dir);
  const { settings, version, available } = await studio.dispatch("state");
  assert.deepEqual(available, ["assets/loop.mp3", "assets/sky.mp4"]);
  for (const musicTrack of ["../file.mp3", "assets/sky.mp4", "assets/missing.mp3"]) {
    await assert.rejects(studio.dispatch("save", { version, settings: { ...settings, musicTrack } }), /asset/);
  }
  const next = { ...settings, musicTrack: available[0], backgroundVideo: available[1] };
  await studio.dispatch("save", { version, settings: next });
  assert.deepEqual((await (await createStudio(dir)).dispatch("state")).settings, next);
});
