import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../video/voice.mjs", import.meta.url));

function fixture(t, provider, { lines = [{ text: "Words for narration" }] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "pw-voice-paid-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const project = join(dir, "clip"), requests = join(dir, "requests"), preload = join(dir, "mock.mjs");
  mkdirSync(project);
  writeFileSync(join(dir, "config.json"), JSON.stringify({
    voice: { provider, voiceId: "mock_voice", instructions: "Read the text" },
  }));
  writeFileSync(join(project, "timeline.mjs"), "export const LINES = " + JSON.stringify(lines));
  writeFileSync(preload, `
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
if (process.env.TEST_BREAK_INSTALL === "1") {
  const install = fs.linkSync;
  fs.linkSync = (from, to) => {
    if (to === process.env.TEST_OUT) throw new Error("Simulated disk error during WAV install");
    return install(from, to);
  };
  syncBuiltinESMExports();
}
globalThis.fetch = async (url, init) => {
  fs.appendFileSync(process.env.TEST_REQUESTS, new URL(url).hostname + "\\n");
  if (init.redirect !== "error") throw new Error("Unexpected redirect policy");
  const pcm = Buffer.alloc(2400, 1);
  if (url.includes("elevenlabs.io")) return new Response(pcm, { headers: { "content-type": "audio/pcm" } });
  const header = Buffer.from("524946468409000057415645666d74201000000001000100c05d000080bb0000020010006461746160090000", "hex");
  if (url.includes("googleapis.com")) {
    const body = JSON.parse(init.body);
    if (body.model !== "gemini-3.8-flash-tts" || body.generation_config.speech_config[0].voice !== "Kore"
      || body.input[0].content[0].annotations[0].style !== "Read the text") throw new Error("Unexpected Gemini request");
    return Response.json({ steps: [{ type: "model_output", content: [
      { type: "audio", mime_type: "audio/wav", data: Buffer.concat([header, pcm]).toString("base64") },
    ] }] });
  }
  if (!url.includes("api.openai.com")) throw new Error("Unexpected provider");
  if (process.env.TEST_BAD_WAV === "1") return new Response("MOCK_PRIVATE_RESPONSE");
  return new Response(Buffer.concat([header, pcm]));
};
`);
  const out = join(project, "voice", "0.wav");
  const { NODE_TEST_CONTEXT, ...testEnv } = process.env;
  const run = (args = [], extraEnv = {}) => {
    const output = join(dir, "stdout"), errors = join(dir, "stderr");
    const stdout = openSync(output, "w"), stderr = openSync(errors, "w");
    let result;
    try {
      result = spawnSync(process.execPath, ["--import", preload, cli, project, ...args], {
        stdio: ["ignore", stdout, stderr],
        env: {
          ...testEnv, POSTWEFT_HOME: dir, TEST_REQUESTS: requests, TEST_OUT: out,
          ELEVENLABS_API_KEY: "mock-key", OPENAI_API_KEY: "mock-key", GEMINI_API_KEY: "mock-key", ...extraEnv,
        },
      });
    } finally {
      closeSync(stdout);
      closeSync(stderr);
    }
    if (result.error) throw result.error;
    return { status: result.status, stdout: readFileSync(output, "utf8"), stderr: readFileSync(errors, "utf8") };
  };
  const quote = (args = []) => {
    const result = run(["--quote", ...args]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
    const value = JSON.parse(result.stdout);
    assert.deepEqual(Object.keys(value), ["id", "summary", "completed"]);
    return value;
  };
  const count = () => existsSync(requests) ? readFileSync(requests, "utf8").trim().split("\n").length : 0;
  return { project, run, quote, count, out };
}

for (const provider of ["elevenlabs", "openai", "gemini"]) {
  test(`${provider} voice requires an approved quote and default builds use cached WAVs`, (t) => {
    const { project, run, quote, count, out } = fixture(t, provider);
    const cost = quote();
    assert.match(cost.summary, /characters|tokens/);
    assert.equal(cost.completed, false);
    assert.equal(existsSync(join(project, "voice")), false);
    const blocked = run();
    assert.equal(blocked.status, 1);
    assert.ok(blocked.stderr.includes(cost.id));
    assert.equal(run(["--approve", "0".repeat(64)]).status, 1);
    assert.equal(count(), 0);
    const approved = run(["--approve", cost.id]);
    assert.equal(approved.status, 0, approved.stderr);
    assert.equal(JSON.parse(approved.stdout).id, cost.id);
    assert.equal(readFileSync(out).toString("ascii", 0, 4), "RIFF");
    assert.equal(quote().completed, true);
    assert.equal(run([]).status, 0);
    assert.equal(count(), 1);
  });
}

test("paid force requires a fresh quote, creates a new revision, and preserves manual takes", (t) => {
  const { project, run, quote, count } = fixture(t, "elevenlabs", {
    lines: [{ text: "Generated audio" }, { text: "Manual audio" }],
  });
  const manual = join(project, "voice", "1.wav");
  mkdirSync(join(project, "voice"));
  writeFileSync(manual, "manual audio");
  const first = quote();
  assert.equal(run(["--approve", first.id]).status, 0);
  const force = quote(["--force"]);
  assert.equal(force.completed, false);
  assert.doesNotMatch(force.summary, /line 1/);
  assert.equal(run(["--force"]).status, 1);
  assert.equal(run(["--force", "--approve", first.id]).status, 1);
  assert.equal(count(), 1);
  assert.equal(run(["--force", "--approve", force.id]).status, 0);
  assert.equal(run(["--force", "--approve", force.id]).status, 1);
  assert.equal(run().status, 0);
  assert.equal(count(), 2);
  assert.equal(readFileSync(manual, "utf8"), "manual audio");

  const replacement = join(project, "voice", "0.wav");
  writeFileSync(replacement, "recorded over previously generated audio");
  const onlyManual = quote(["--force"]);
  assert.equal(onlyManual.completed, true);
  assert.equal(run(["--force", "--approve", onlyManual.id]).status, 0);
  assert.equal(count(), 2);
  assert.equal(readFileSync(replacement, "utf8"), "recorded over previously generated audio");
});

test("default voice run completes interrupted local installation without a second charge", (t) => {
  const { run, quote, count, out } = fixture(t, "openai");
  const initial = quote();
  const failed = run(["--approve", initial.id], { TEST_BREAK_INSTALL: "1" });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /Simulated disk error/);
  assert.equal(count(), 1);
  assert.equal(existsSync(out), false);
  assert.equal(quote().completed, true);
  const recovery = run([], { OPENAI_API_KEY: "" });
  assert.equal(recovery.status, 0, recovery.stderr);
  assert.equal(existsSync(out), true);
  assert.equal(count(), 1);
});

test("paid voice rejects invalid provider output and keeps the uncertainty record", (t) => {
  const { run, quote, count, out } = fixture(t, "openai");
  const initial = quote();
  const failed = run(["--approve", initial.id], { TEST_BAD_WAV: "1" });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /uncertain/);
  assert.doesNotMatch(failed.stderr, /MOCK_PRIVATE_RESPONSE|mock-key/);
  const retry = run(["--approve", initial.id]);
  assert.equal(retry.status, 1);
  assert.match(retry.stderr, /Uncertain paid request/);
  assert.equal(count(), 1);
  assert.equal(existsSync(out), false);
});

test("free voice quote always prints the same JSON shape, with no paid jobs", (t) => {
  const { project, run, quote, count } = fixture(t, "none");
  const cost = quote();
  assert.equal(cost.completed, true);
  assert.equal(cost.summary, "No paid generation needed.");
  assert.equal(run(["--approve", cost.id]).status, 0);
  assert.equal(existsSync(join(project, "voice")), false);
  assert.equal(count(), 0);
});
