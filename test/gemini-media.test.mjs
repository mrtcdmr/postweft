import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { generateMedia } from "../lib/gemini-media.mjs";

const args = { dir: "demo", type: "image", prompt: "rain" };
const png = Buffer.from("89504e470d0a1a0a0102", "hex");
const mp3 = Buffer.from("ID3audio");
const mp4 = Buffer.from("0000ftypisom");
const mockKey = "fixture-only";
const quote = async ({ jobs: [job] }) => ({ id: job.key, summary: job.summary, completed: false });
const execute = async ({ jobs: [job], approve }) => {
  assert.equal(approve, "approved");
  return { id: job.key, summary: job.summary, completed: true, bytes: await job.generate() };
};
const run = (type, fetchImpl, runPaid = execute) => generateMedia(
  { ...args, type, approve: "approved" }, { apiKey: mockKey, fetchImpl, runPaid },
);
const inline = (mimeType, bytes) => Response.json({ steps: [{ type: "model_output", content: [
  { type: "text", text: "description" },
  { type: mimeType.split("/")[0] === "image" ? "image" : "audio", mime_type: mimeType, data: bytes.toString("base64") },
] }] });

test("quotes are stable, prompt- and model-specific, and need no credentials", async () => {
  const get = changes => generateMedia({ ...args, ...changes }, { runPaid: quote, apiKey: "" });
  const result = await get();
  assert.deepEqual(result, await get());
  assert.match(result.id, /^[a-f0-9]{64}$/);
  assert.match(result.summary, /Nano Banana 3/);
  assert.equal("path" in result, false);
  assert.notEqual(result.id, (await get({ prompt: "sun" })).id);
  assert.notEqual(result.id, (await get({ type: "music" })).id);
  assert.match((await get({ type: "video" })).summary, /\$0\.42/);
});

test("cache hit returns only the public fields and relative path", async () => {
  const result = await generateMedia(args, { apiKey: "", runPaid: async ({ dir, jobs }) => {
    assert.equal(dir, resolve(args.dir));
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].file, resolve(dir, "assets", `image-${jobs[0].key}.png`));
    return { id: "hit", completed: true, summary: "cached", internal: true };
  } });
  assert.deepEqual(Object.keys(result).sort(), ["completed", "id", "path", "summary"]);
  assert.match(result.path, /^assets[/\\]image-\w+\.png$/);
});

for (const [type, model, mime, bytes] of [
  ["image", "gemini-nano-banana-3", "image/png", png],
  ["cutout", "gemini-nano-banana-3", "image/png", png],
  ["music", "lyria-4", "audio/mpeg", mp3],
  ["clip", "lyria-3-clip-preview", "audio/mpeg", mp3],
]) {
  test(`${type} uses one authenticated inline request`, async () => {
    let calls = 0;
    const result = await run(type, async (url, options) => {
      calls++;
      assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/interactions");
      assert.equal(options.headers["x-goog-api-key"], mockKey);
      assert.equal(options.redirect, "error");
      assert.equal(options.method, "POST");
      const body = JSON.parse(options.body);
      assert.equal(body.model, model);
      assert.equal(body.store, false);
      assert.match(body.input, /rain/);
      if (mime.startsWith("audio")) {
        assert.match(body.input, /instrumental only/i);
        assert.deepEqual(body.response_format, { type: "audio" });
      } else {
        assert.equal(body.response_format.type, "image");
        assert.equal(body.response_format.aspect_ratio, "9:16");
        assert.equal(body.response_format.background, type === "cutout" ? "transparent" : undefined);
      }
      return inline(mime, bytes);
    }, async context => {
      const result = await execute(context);
      assert.deepEqual(result.bytes, bytes);
      return result;
    });
    assert.equal(calls, 1);
    assert.ok(result.path.endsWith(mime.startsWith("audio") ? ".mp3" : ".png"));
    assert.ok(!JSON.stringify(result).includes(mockKey));
  });
}

test("pending video saves an ID and resumes with GET only", async () => {
  let state;
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push([url, options.method, options.redirect]);
    if (options.method === "POST") return Response.json({ id: "op1", status: "in_progress" });
    return Response.json({ steps: [{ type: "model_output", content: [
      { type: "video", mime_type: "video/mp4", data: mp4.toString("base64") },
    ] }] });
  };
  const paid = async ({ jobs: [job] }) => {
    assert.deepEqual(await job.generate(value => { state = value; }, state), mp4);
    return { id: job.key, summary: job.summary, completed: true };
  };
  await assert.rejects(run("video", fetchImpl, paid), /unavailable/);
  assert.deepEqual(state, { id: "op1" });
  assert.ok((await run("video", fetchImpl, paid)).path.endsWith(".mp4"));
  const root = "https://generativelanguage.googleapis.com/v1beta/interactions";
  assert.deepEqual(requests, [[root, "POST", "error"], [root + "/op1", "GET", "error"]]);
});

test("no redirects, remote file downloads, error leaks or automatic retries", async () => {
  for (const response of [
    () => { throw new Error(mockKey); },
    () => new Response(mockKey, { status: 503 }),
    () => Response.json({ steps: [{ type: "model_output", content: [{ type: "image", uri: "https://example.org/" }] }] }),
    () => inline("image/png", mp3),
    () => inline("audio/mpeg", png),
  ]) {
    let calls = 0;
    await assert.rejects(run("image", () => { calls++; return response(); }), error =>
      !error.message.includes(mockKey) && /unavailable/.test(error.message));
    assert.equal(calls, 1);
  }
});

test("invalid arguments and missing credentials stop before transport", async () => {
  for (const change of [{ type: "constructor" }, { prompt: " " }, { dir: "" }, { approve: "" }]) {
    await assert.rejects(generateMedia({ ...args, ...change }, { runPaid: quote }), /Expected/);
  }
  await assert.rejects(generateMedia({ ...args, approve: "approved" },
    { runPaid: execute, apiKey: "", fetchImpl: assert.fail }), /GEMINI_API_KEY/);
});

test("the quote of a clip names what is wrong with the prompt, the approved run does not", async () => {
  const bad = { ...args, type: "video", prompt: "Static camera, slow push-in at night in bright sunlight" };
  const quoted = await generateMedia(bad, { runPaid: quote, apiKey: "" });
  assert.match(quoted.check.join("\n"), /night and day at once[^]*goes in and stands still/);
  assert.equal("check" in await generateMedia({ ...bad, type: "music" }, { runPaid: quote, apiKey: "" }), false);
  const done = await generateMedia(bad, { apiKey: "", runPaid: async () => ({ id: "x", summary: "cached", completed: true }) });
  assert.equal("check" in done, false);
});

test("CLI emits a single safe JSON failure", () => {
  const result = spawnSync(process.execPath, ["bin/generate-media.mjs", "--unknown", mockKey], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.equal(result.stderr, "");
  assert.equal(JSON.parse(result.stdout).completed, false);
  assert.ok(!result.stdout.includes(mockKey));
});

test("real payment journal resumes an interrupted video once and reuses the installed asset", async t => {
  const { mkdtempSync, rmSync, readFileSync, readdirSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(resolve(tmpdir(), "postweft-media-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const request = { ...args, dir, type: "video" };
  const { id } = await generateMedia(request);
  const approved = { ...request, approve: id };
  await assert.rejects(generateMedia(approved, { apiKey: "" }), /GEMINI_API_KEY/);
  assert.deepEqual(readdirSync(dir), []);
  const calls = [];
  const options = { apiKey: mockKey, fetchImpl: async (url, init) => {
    calls.push(init.method);
    if (init.method === "POST") return Response.json({ id: "pending1", status: "in_progress" });
    assert.ok(url.endsWith("/pending1"));
    return Response.json({ steps: [{ type: "model_output", content: [
      { type: "video", mime_type: "video/mp4", data: mp4.toString("base64") },
    ] }] });
  } };
  await assert.rejects(generateMedia(approved, options), /Resume/);
  const result = await generateMedia(approved, options);
  assert.deepEqual(readFileSync(resolve(dir, result.path)), mp4);
  assert.deepEqual(await generateMedia(approved, options), result);
  assert.deepEqual(calls, ["POST", "GET"]);
});
