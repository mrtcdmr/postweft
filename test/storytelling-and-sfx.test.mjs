import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, cpSync, readdirSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { SFX_PRESETS, makeSfxWav, ensureSfxFile } from "../lib/sfx.mjs";
import { trimmedWavSeconds, mixFfmpegArgs } from "../lib/video.mjs";
import { checkAdSafety } from "../lib/verify.mjs";
import "../video/lib/story.js";

function makeSineWav(activeSec, { padBeforeSec = 0, padAfterSec = 0, rate = 24000 } = {}) {
  const nBefore = Math.round(padBeforeSec * rate);
  const nActive = Math.round(activeSec * rate);
  const nAfter = Math.round(padAfterSec * rate);
  const total = nBefore + nActive + nAfter;
  const pcm = Buffer.alloc(total * 2);
  for (let i = 0; i < nActive; i++) {
    const sample = Math.round(12000 * Math.sin((2 * Math.PI * 300 * i) / rate));
    pcm.writeInt16LE(sample, (nBefore + i) * 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

function makeStereoBed(seconds, rate = 44100) {
  const frames = Math.round(seconds * rate);
  const pcm = Buffer.alloc(frames * 4);
  for (let i = 0; i < frames; i++) {
    const s = Math.round(6000 * Math.sin((2 * Math.PI * 180 * i) / rate));
    pcm.writeInt16LE(s, i * 4);
    pcm.writeInt16LE(s, i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

test("lib/sfx.mjs and video/sfx.mjs produce deterministic 44.1 kHz WAV presets", () => {
  assert.deepEqual(SFX_PRESETS, ["stamp", "telex", "marker", "whoosh", "pop", "shutter", "cut"]);
  for (const preset of SFX_PRESETS) {
    const wavA = makeSfxWav(preset);
    const wavB = makeSfxWav(preset);
    assert.equal(wavA.toString("ascii", 0, 4), "RIFF");
    assert.equal(wavA.readUInt32LE(24), 44100);
    assert.equal(wavA.readUInt16LE(22), 1);
    assert.equal(wavA.equals(wavB), true);
  }
  // Telex clicks start right at 0.002s so leading silence trimming never shifts them
  const telex = makeSfxWav("telex");
  assert.ok(trimmedWavSeconds(telex) >= 0.6);

  const dir = mkdtempSync(join(tmpdir(), "pw-sfx-"));
  const out = execFileSync("node", ["video/sfx.mjs", dir, "stamp", "marker"], { encoding: "utf8" });
  assert.match(out, /sfx written \(2\): stamp\.wav, marker\.wav/);
  assert.ok(existsSync(join(dir, "stamp.wav")));
  assert.ok(existsSync(join(dir, "marker.wav")));
});

test("trimmedWavSeconds and separate SFX bus in mixFfmpegArgs / video/mix.mjs", () => {
  const padded = makeSineWav(1.5, { padBeforeSec: 0.4, padAfterSec: 0.35 });
  const trimmed = trimmedWavSeconds(padded);
  assert.ok(Math.abs(trimmed - 1.5) < 0.05, `expected ~1.5s trimmed duration, got ${trimmed}`);

  const ff = process.env.FFMPEG || "ffmpeg";
  const args = mixFfmpegArgs("/tmp/m.wav", "/tmp/out.wav", [
    { src: "/tmp/v0.wav", at: 0.2, isSfx: false },
    { src: "/tmp/stamp.wav", at: 1.5, isSfx: true, volume: 0.35 },
  ], { duration: 6, musicUp: 5, musicLevel: 0.2 });
  const fc = args[args.indexOf("-filter_complex") + 1];
  assert.match(fc, /\[v0\].*\[vox\]/);
  assert.match(fc, /\[s1\].*\[sfx\]/);
  assert.match(fc, /volume=0\.35/);
  assert.match(fc, /\[mus\]\[vox\]\[sfx\]amix=inputs=3/);

  if (spawnSync(ff, ["-version"], { stdio: "ignore" }).status !== 0) return;

  const home = mkdtempSync(join(tmpdir(), "pw-mix-sfx-"));
  const vdir = join(home, "vid");
  mkdirSync(join(vdir, "voice"), { recursive: true });
  writeFileSync(join(home, "config.json"), JSON.stringify({ timezone: "UTC" }));
  writeFileSync(join(vdir, "music.wav"), makeStereoBed(4));
  writeFileSync(join(vdir, "voice", "0.wav"), makeSineWav(1.0));
  writeFileSync(join(vdir, "timeline.mjs"), [
    "export const DURATION = 4;",
    "export const MUSIC_UP = 3;",
    "export const MUSIC_LEVEL = 0.2;",
    "export const LINES = [",
    '  { at: 0.2, until: 2.0, text: "Hello" },',
    '  { at: 2.2, sfx: "stamp", volume: 0.35 },',
    "];",
  ].join("\n"));

  const env = { ...process.env, POSTWEFT_HOME: home, FFMPEG: ff };
  execFileSync("node", ["video/mix.mjs", vdir], { env, stdio: "pipe" });
  assert.ok(existsSync(join(vdir, "sfx", "stamp.wav")));
  assert.ok(existsSync(join(vdir, "audio.wav")));
  const mixArgs = JSON.parse(readFileSync(join(vdir, "mix.args.json"), "utf8"));
  const realFc = mixArgs[mixArgs.indexOf("-filter_complex") + 1];
  assert.match(realFc, /\[vox\]/);
  assert.match(realFc, /\[sfx\]/);

  // SFX-only timeline without speech WAVs still mixes cleanly
  ensureSfxFile("cut", join(vdir, "assets"));
  writeFileSync(join(vdir, "timeline.mjs"), [
    "export const DURATION = 3;",
    "export const LINES = [{ at: 0.5, file: \"assets/cut.wav\", sfx: true, volume: 0.4 }];",
  ].join("\n"));
  execFileSync("node", ["video/mix.mjs", vdir], { env, stdio: "pipe" });
  assert.ok(existsSync(join(vdir, "audio.wav")));
});

test("video/lib/story.js decodes world-110m.json maps, paths, camera, and sketches deterministically", () => {
  const Story = globalThis.Story;
  assert.ok(Story && typeof Story.renderMap === "function");

  const topo = JSON.parse(readFileSync("video/lib/world-110m.json", "utf8"));
  const col = Story.topoFeatures(topo, "countries");
  assert.equal(col.type, "FeatureCollection");
  assert.equal(col.features.length, 177);

  const rendered = Story.renderMap(null, topo, {
    fit: [-95, 18, 22, 64],
    extent: [[0, 0], [800, 400]],
  });
  assert.ok(rendered.paths.length >= 170);
  const [nyX, nyY] = rendered.proj([-74.0, 40.7]);
  const [lonX, lonY] = rendered.proj([-0.1, 51.5]);
  assert.ok(nyX < lonX && lonY < nyY);

  const u1 = Story.sketchUnderline(null, 10, 40, 220, 40, { seed: 7 });
  const u2 = Story.sketchUnderline(null, 10, 40, 220, 40, { seed: 7 });
  assert.equal(u1[0].d, u2[0].d);
  assert.equal(Story.sketchEllipse(null, 100, 80, 50, 24).length, 1);
  assert.equal(Story.routeArc(null, [nyX, nyY], [lonX, lonY]).length, 1);

  const camMid = Story.cameraAt(null, 1.5, [
    { at: 1, x: 0, y: 0, s: 1 },
    { at: 3, x: 100, y: -40, s: 1.5 },
  ]);
  assert.ok(camMid.s > 1 && camMid.s < 1.5);
  assert.equal(Story.countAt(1200, 2, 1, 1, { sep: "," }), "1,200");
});

test("ad-safety scanner handles Turkish/English word boundaries and --timeline verification", () => {
  const trClean = checkAdSafety("yirmi bir Aralık bölümü için takip et");
  assert.equal(trClean.findings.length, 0);

  const trFlagged = checkAdSafety("Meclis'te idam ve ölüm tartışması");
  assert.deepEqual(trFlagged.findings.map((f) => f.id).sort(), ["idam", "olum"]);
  assert.match(trFlagged.suggestedScreen, /İd\*m/);
  assert.match(trFlagged.suggestedScreen, /Öl\*m/);

  const enClean = checkAdSafety("Let us execute the engineering roadmap next week.");
  assert.equal(enClean.findings.length, 0);

  const enFlagged = checkAdSafety("Details of the murder and bombing investigation");
  assert.deepEqual(enFlagged.findings.map((f) => f.id).sort(), ["bombing", "murder"]);

  const dir = mkdtempSync(join(tmpdir(), "pw-timeline-check-"));
  const tlDir = join(dir, "clip");
  mkdirSync(tlDir, { recursive: true });
  writeFileSync(join(dir, "config.json"), JSON.stringify({ timezone: "UTC", brand: { name: "Demo", allowedLinks: [] } }));
  writeFileSync(join(tlDir, "timeline.mjs"), 'export const LINES = [{ at: 0.2, text: "O sabah piyasa verileri aciklandi." }];\n');

  const okOut = execFileSync("node", ["bin/verify-copy.mjs", "--ad-safe", "--timeline", tlDir, "--json"], {
    env: { ...process.env, POSTWEFT_HOME: dir },
    encoding: "utf8",
  });
  assert.equal(JSON.parse(okOut).status, "clean");

  writeFileSync(join(tlDir, "timeline.mjs"), 'export const LINES = [{ at: 0.2, text: "Meclis te idam tartismasi vardi." }];\n');
  const failRes = spawnSync("node", ["bin/verify-copy.mjs", "--ad-safe", "--timeline", tlDir, "--json"], {
    env: { ...process.env, POSTWEFT_HOME: dir },
    encoding: "utf8",
  });
  assert.equal(failRes.status, 1);
  assert.equal(JSON.parse(failRes.stdout).status, "reject");
});

test("explainer template has no emoji and capture.mjs stills + range modes work", async (t) => {
  const html = readFileSync("video/templates/explainer/video.html", "utf8");
  assert.equal(/[\u2600-\u27BF\u{1F000}-\u{1FFFF}]/u.test(html), false, "emoji found in explainer/video.html");

  const { chromium } = await import("playwright");
  let browserOk = true;
  try {
    const b = await chromium.launch();
    await b.close();
  } catch {
    browserOk = false;
  }
  if (!browserOk) {
    t.skip("Chromium system libs unavailable in current environment");
    return;
  }

  const work = mkdtempSync(join(tmpdir(), "pw-explainer-"));
  const vdir = join(work, "exp");
  cpSync("video/templates/explainer", vdir, { recursive: true });
  // Keep range quick inside test by setting DURATION = 4 in copy
  const tlSrc = readFileSync(join(vdir, "timeline.mjs"), "utf8").replace("export const DURATION = 16.0;", "export const DURATION = 1.0;");
  writeFileSync(join(vdir, "timeline.mjs"), tlSrc);

  execFileSync("node", ["video/capture.mjs", vdir, "stills", "0.3", "5.8", "10.5"], { stdio: "pipe" });
  assert.ok(existsSync(join(vdir, "stills", "t0.30.jpg")));
  assert.ok(existsSync(join(vdir, "stills", "t5.80.jpg")));
  assert.ok(existsSync(join(vdir, "stills", "t10.50.jpg")));

  // Seed a stale trailing frame and verify range prunes frames >= DURATION * FPS and writes requested range
  mkdirSync(join(vdir, "frames"), { recursive: true });
  writeFileSync(join(vdir, "frames", "0099.jpg"), "stale");
  execFileSync("node", ["video/capture.mjs", vdir, "range", "0.5", "1.0"], { stdio: "pipe" });
  const frames = readdirSync(join(vdir, "frames")).sort();
  assert.equal(frames.length, 30);
  assert.equal(frames[0], "0000.jpg");
  assert.equal(frames.at(-1), "0029.jpg");
  assert.equal(existsSync(join(vdir, "frames", "0099.jpg")), false);
});
