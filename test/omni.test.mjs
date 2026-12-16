import test from "node:test";
import assert from "node:assert/strict";
import { generateVideo, videoModel, videoSummary } from "../lib/omni.mjs";

const mp4 = Buffer.concat([Buffer.from("0000ftypisom", "ascii"), Buffer.from("mock video")]);
const completed = (overrides = {}) => ({
  id: "v1_mock-id",
  status: "completed",
  steps: [{ type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: mp4.toString("base64") }] }],
  ...overrides,
});
const jsonResponse = (value, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => value,
});

test("posts the official Omni video request and returns validated MP4 bytes", async () => {
  let saved;
  let calls = 0;
  const result = await generateVideo({
    prompt: "A quiet mountain sunrise",
    apiKey: "test-key",
    saveState: async (state) => { saved = state; },
    fetchImpl: async (url, options) => {
      calls++;
      assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/interactions");
      assert.equal(options.method, "POST");
      assert.equal(options.headers["x-goog-api-key"], "test-key");
      assert.deepEqual(JSON.parse(options.body), {
        model: videoModel,
        input: "A quiet mountain sunrise",
        response_format: { type: "video", aspect_ratio: "9:16", duration: "6s" },
      });
      return jsonResponse(completed());
    },
  });
  assert.deepEqual(result, mp4);
  assert.deepEqual(saved, { id: "v1_mock-id" });
  assert.equal(calls, 1);
  assert.match(videoSummary, /\$0\.42/);
});

test("recovers a saved interaction with GET and never starts another generation", async () => {
  let call;
  const result = await generateVideo({
    prompt: "ignored during recovery",
    apiKey: "test-key",
    previousState: { id: "v1_saved/id" },
    fetchImpl: async (...args) => { call = args; return jsonResponse(completed()); },
  });
  assert.equal(call[0], "https://generativelanguage.googleapis.com/v1beta/interactions/v1_saved%2Fid");
  assert.equal(call[1].method, "GET");
  assert.deepEqual(result, mp4);
});

test("saves an interaction ID before reporting an unfinished response", async () => {
  let saved;
  await assert.rejects(generateVideo({
    prompt: "A clip",
    apiKey: "test-key",
    saveState: async (state) => { saved = state; },
    fetchImpl: async () => jsonResponse({ id: "v1_pending", status: "in_progress", steps: [] }),
  }), /no completed MP4.*in_progress/);
  assert.deepEqual(saved, { id: "v1_pending" });
});

test("rejects non-MP4 output and missing required input", async () => {
  await assert.rejects(generateVideo({
    prompt: "A clip",
    apiKey: "test-key",
    fetchImpl: async () => jsonResponse({ steps: [{ type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: Buffer.from("not mp4").toString("base64") }] }] }),
  }), /not a valid MP4/);
  await assert.rejects(generateVideo({ prompt: " ", apiKey: "test-key" }), /prompt is required/);
  await assert.rejects(generateVideo({ prompt: "A clip", apiKey: "" }), /apiKey is required/);
});

test("surfaces API errors without retrying", async () => {
  let calls = 0;
  await assert.rejects(generateVideo({
    prompt: "A clip",
    apiKey: "test-key",
    fetchImpl: async () => { calls++; return jsonResponse({ error: { message: "bad request" } }, 400); },
  }), /Gemini Omni request failed: HTTP 400/);
  assert.equal(calls, 1);
});

test("a broken recovery ID cannot initiate another charge", async () => {
  await assert.rejects(generateVideo({ prompt: "A clip", apiKey: "test-key", previousState: {},
    fetchImpl: () => assert.fail("unexpected request") }), /Missing recovery ID/);
});
