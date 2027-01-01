import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  buildSegmentsFromWords,
  generateAssCaptions,
  groupSentences,
  intersectRanges,
  invertRanges,
  isFiller,
  loadWords,
  parseRanges,
  parseSilences,
  parseTime,
  quickEdit,
  remapWords,
  resolveFfmpeg,
} from "../lib/quick-edit.mjs";

function hasFfmpeg() {
  const res = spawnSync(resolveFfmpeg(), ["-version"], { encoding: "utf8" });
  return res.status === 0;
}

test("time and interval helpers parse, invert, and intersect cleanly", () => {
  assert.equal(parseTime("12.5"), 12.5);
  assert.equal(parseTime("1:05"), 65);
  assert.equal(parseTime("01:02:03.5"), 3723.5);
  assert.deepEqual(parseRanges("0:05-0:09, 12-15"), [
    { start: 5, end: 9 },
    { start: 12, end: 15 },
  ]);
  assert.deepEqual(invertRanges([{ start: 2, end: 4 }, { start: 7, end: 9 }], 0, 10), [
    { start: 0, end: 2 },
    { start: 4, end: 7 },
    { start: 9, end: 10 },
  ]);
  assert.deepEqual(
    intersectRanges([{ start: 1, end: 8 }], [{ start: 0, end: 3 }, { start: 5, end: 10 }]),
    [{ start: 1, end: 3 }, { start: 5, end: 8 }]
  );
});

test("multilingual filler detection and sentence-based segment selection", () => {
  assert.equal(isFiller("Iıı,", "tr"), true);
  assert.equal(isFiller("eee...", "tr"), true);
  assert.equal(isFiller("um,", "en"), true);
  assert.equal(isFiller("merhaba", "tr"), false);

  const words = [
    { w: "Merhaba", a: 0.2, b: 0.7 },
    { w: "arkadaşlar.", a: 0.75, b: 1.4 },
    { w: "Iıı", a: 2.3, b: 2.7 },
    { w: "bugün", a: 2.8, b: 3.2 },
    { w: "başlıyoruz.", a: 3.25, b: 4.0 },
  ];
  const sentences = groupSentences(words);
  assert.equal(sentences.length, 2);
  assert.equal(sentences[0].text, "Merhaba arkadaşlar.");

  const built = buildSegmentsFromWords(words, { lang: "tr", noFillers: true, noPauses: true, pad: 0.05 });
  assert.equal(built.removedFillers.length, 1);
  assert.equal(built.segments.length, 2);
  assert.ok(built.segments[0].end < 2.0);
  assert.ok(built.segments[1].start > 2.7);

  const remapped = remapWords(built.keptWords, built.segments);
  assert.equal(remapped.length, 4);
  assert.ok(remapped[2].a < 2.0, "remapped timestamp should shift earlier after removing gap/filler");

  const ass = generateAssCaptions(remapped, { width: 1080, height: 1920, title: "Test Title" });
  assert.match(ass, /PlayResX: 1080/);
  assert.match(ass, /Dialogue: 1,.*Test Title/);
  assert.match(ass, /\{\\c&H004CE6FF&\}Merhaba/);
});

test("parseSilences converts FFmpeg silencedetect output into kept speech stretches", () => {
  const stderr = [
    "[silencedetect @ 0x1] silence_start: 1.50",
    "[silencedetect @ 0x1] silence_end: 3.00 | silence_duration: 1.50",
  ].join("\n");
  const kept = parseSilences(stderr, 5.0, { pad: 0.1 });
  assert.equal(kept.length, 2);
  assert.equal(kept[0].start, 0);
  assert.equal(kept[0].end, 1.6);
  assert.equal(kept[1].start, 2.9);
  assert.equal(kept[1].end, 5.0);
});

test("loadWords parses both JSON and SRT transcripts", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "postweft-words-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const srt = join(dir, "clip.srt");
  writeFileSync(srt, "1\n00:00:00,500 --> 00:00:01,500\nHello world\n", "utf8");
  const w1 = loadWords(srt);
  assert.equal(w1.length, 2);
  assert.equal(w1[0].w, "Hello");
  assert.equal(w1[0].a, 0.5);

  const js = join(dir, "clip.json");
  writeFileSync(js, JSON.stringify({ segments: [{ words: [{ word: "Hi", start: 0.1, end: 0.4 }] }] }), "utf8");
  const w2 = loadWords(js);
  assert.deepEqual(w2, [{ w: "Hi", a: 0.1, b: 0.4 }]);
});

test("quickEdit renders a single-pass vertical clip with pause removal, captions, loudness, and report", (t) => {
  if (!hasFfmpeg()) return t.skip("ffmpeg not available");
  const dir = mkdtempSync(join(tmpdir(), "postweft-qedit-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const input = join(dir, "talk.mp4");
  const transcript = join(dir, "talk.words.json");
  const out = join(dir, "short.mp4");

  // 4.5s 16:9 video: tone 0-1.3s, silence 1.3-2.9s, tone 2.9-4.5s
  const gen = spawnSync(
    resolveFfmpeg(),
    [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=4.5",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=4.5,volume='if(between(t,1.3,2.9),0,0.4)':eval=frame",
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k",
      input,
    ],
    { encoding: "utf8" }
  );
  assert.equal(gen.status, 0, gen.stderr);

  writeFileSync(
    transcript,
    JSON.stringify([
      { w: "First", a: 0.2, b: 0.6 },
      { w: "line.", a: 0.65, b: 1.1 },
      { w: "Um", a: 1.8, b: 2.2 },
      { w: "Second", a: 3.1, b: 3.6 },
      { w: "line.", a: 3.65, b: 4.2 },
    ]),
    "utf8"
  );

  // Check CLI --sentences mode first
  const sentCli = spawnSync(
    process.execPath,
    ["bin/quick-edit.mjs", input, "--transcript", transcript, "--sentences"],
    { encoding: "utf8" }
  );
  assert.equal(sentCli.status, 0, sentCli.stderr);
  assert.match(sentCli.stdout, /1 \(0\.9 s\).*First line\./);

  const result = quickEdit({
    input,
    out,
    transcript,
    lang: "en",
    noPauses: true,
    noFillers: true,
    aspect: "9:16",
    captions: "auto",
    title: "Quick Demo",
    clean: true,
    lufs: -14,
    preset: "ultrafast",
  });

  assert.equal(result.mode, "rendered");
  assert.equal(result.verify.info.width, 1080);
  assert.equal(result.verify.info.height, 1920);
  assert.equal(result.removedFillers, 1);
  assert.ok(result.outputDuration < 3.4, `expected pause cut, got ${result.outputDuration}s`);
  assert.ok(existsSync(out));
  assert.ok(result.report && existsSync(result.report));
});

test("quickEdit applies a .cube LUT cleanly in a single pass", (t) => {
  if (!hasFfmpeg()) return t.skip("ffmpeg not available");
  const dir = mkdtempSync(join(tmpdir(), "postweft-lut-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const input = join(dir, "in.mp4");
  const lut = join(dir, "warm.cube");
  const out = join(dir, "graded.mp4");
  assert.equal(
    spawnSync(resolveFfmpeg(), [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=25:duration=1.5",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=1.5,volume=0.3",
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", input,
    ]).status,
    0
  );
  // Minimal valid 2x2x2 .cube 3D LUT with slight warm tint
  writeFileSync(
    lut,
    [
      'TITLE "Warm"',
      "LUT_3D_SIZE 2",
      "0.00 0.00 0.00",
      "1.00 0.00 0.00",
      "0.00 0.98 0.00",
      "1.00 0.98 0.00",
      "0.00 0.00 0.92",
      "1.00 0.00 0.92",
      "0.00 0.98 0.92",
      "1.00 0.98 0.92",
      "",
    ].join("\n"),
    "utf8"
  );

  const res = quickEdit({ input, out, lut, lufs: -14, preset: "ultrafast", report: false });
  assert.equal(res.mode, "rendered");
  assert.ok(existsSync(out));
});
