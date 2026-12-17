import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seconds, vocabularyFor, wordsFromInteraction, transcribeWords } from "../lib/transcribe.mjs";
import { replyGuard, guardSettings, scoreVideo, videoWarnings } from "../lib/decide.mjs";

const key = "fixture-only";

test("seconds parses duration strings and numbers", () => {
  assert.equal(seconds("1.25s"), 1.25);
  assert.equal(seconds("2"), 2);
  assert.equal(seconds(0.5), 0.5);
  assert.ok(Number.isNaN(seconds("abc")));
  assert.ok(Number.isNaN(seconds(null)));
});

test("vocabulary keeps names, brands and numbers from the script plus extra terms", () => {
  const v = vocabularyFor(["Download Acme Tools today, 30% off!", "see you"], ["PostWeft"]);
  assert.deepEqual(v, ["PostWeft", "Download", "Acme", "Tools", "30"]);
});

test("word_info annotations use text, or UTF-8 byte offsets when text is missing", () => {
  const text = "Çok güzel";
  const interaction = { steps: [{ type: "model_output", content: [{ type: "text", text, annotations: [
    { type: "word_info", start_index: 0, end_index: Buffer.byteLength("Çok"), start_offset: "0.10s", end_offset: "0.42s" },
    { type: "word_info", text: "güzel", start_offset: "0.5s", end_offset: "0.9s" },
    { type: "word_info", text: "segment-without-times" },
  ] }] }] };
  assert.deepEqual(wordsFromInteraction(interaction), [{ w: "Çok", a: 0.1, b: 0.42 }, { w: "güzel", a: 0.5, b: 0.9 }]);
});

test("transcription sends inline WAV, word timestamps and vocabulary", async () => {
  const words = await transcribeWords(Buffer.from("RIFFxxxxWAVE"), {
    apiKey: key, language: "tr", vocabulary: ["Acme"],
    fetchImpl: async (url, init) => {
      assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/interactions");
      assert.equal(init.redirect, "error");
      const body = JSON.parse(init.body);
      assert.equal(body.model, "gemini-transcribe-1");
      assert.equal(body.store, false);
      assert.equal(body.input[0].mime_type, "audio/wav");
      assert.deepEqual(body.generation_config.transcription_config, {
        mode: { type: "verbatim", timestamp_granularities: ["word"] }, custom_vocabulary: ["Acme"], language_codes: ["tr"],
      });
      return Response.json({ steps: [{ type: "model_output", content: [{ type: "text", text: "Acme", annotations: [
        { type: "word_info", text: "Acme", start_offset: "0s", end_offset: "0.4s" }] }] }] });
    },
  });
  assert.deepEqual(words, [{ w: "Acme", a: 0, b: 0.4 }]);
  await assert.rejects(transcribeWords(Buffer.from("x"), { apiKey: key, fetchImpl: async () => new Response(key, { status: 500 }) }),
    (e) => !e.message.includes(key));
});

const choice = (probabilities) => async (url, init) => {
  assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/decisions");
  const body = JSON.parse(init.body);
  assert.equal(body.model, "gemini-decision-2");
  assert.equal(body.questions.topic.type, "choice");
  const top = Object.entries(probabilities).sort((a, b) => b[1] - a[1])[0][0];
  return Response.json({ answers: { topic: { type: "choice", choice: top, probabilities, confidence: probabilities[top] } } });
};

test("reply guard hands complaints and offers to a person, lets ordinary messages through", async () => {
  const opts = (p) => ({ apiKey: key, fetchImpl: choice(p) });
  assert.match(await replyGuard("It arrived broken!", { threshold: 0.35 },
    opts({ complaint: 0.7, business: 0.05, safety: 0.05, question: 0.1, chat: 0.05, spam: 0.05 })), /complaint \(80%\)/);
  assert.equal(await replyGuard("Love it", { threshold: 0.35 },
    opts({ complaint: 0.02, business: 0.02, safety: 0.01, question: 0.05, chat: 0.85, spam: 0.05 })), null);
  assert.equal(await replyGuard("x", {}, { apiKey: key, fetchImpl: async () => Response.json({ answers: { topic: {} } }) }),
    "triage returned no probabilities");
});

test("guard settings are opt-in with a clamped threshold", () => {
  assert.equal(guardSettings({ ai: {} }), null);
  assert.deepEqual(guardSettings({ ai: { triage: true } }), { threshold: 0.35 });
  assert.deepEqual(guardSettings({ ai: { triage: { threshold: 2 } } }), { threshold: 0.95 });
});

test("video score sends the file inline and turns answers into warnings", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pw-score-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "clip.mp4");
  writeFileSync(file, Buffer.from("0000ftypisom"));
  const report = await scoreVideo(file, { apiKey: key, fetchImpl: async (url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.input[0].type, "video");
    assert.equal(body.input[0].mime_type, "video/mp4");
    return Response.json({ answers: {
      hook: { type: "score", score: 0.6, confidence: 0.7 },
      readability: { type: "score", score: 2.8, confidence: 0.8 },
      clarity: { type: "score", score: 2.1, confidence: 0.6 },
      text_cut_off: { type: "noul", noul: 0.81, confidence: 0.81 },
      typo: { type: "noul", noul: 0.04, confidence: 0.96 },
    } });
  } });
  assert.equal(report.hook.level, "Weak hook");
  assert.deepEqual(videoWarnings(report), ["hook: Weak hook (0.6/3)", "text may be cut off or overlapping (81%)"]);
  await assert.rejects(scoreVideo(join(dir, "x.gif")), /MP4/);
});
