import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseBrollSpecs, quickEdit, resolveFfmpeg } from "../lib/quick-edit.mjs";
import { pickCover } from "../lib/cover-picker.mjs";
import { planSpeakerSwitches, renderActiveSpeaker, renderSplitScreen } from "../lib/interview.mjs";
import { repurposeContent, splitIntoThread } from "../lib/repurpose.mjs";

function hasFfmpeg() {
  return spawnSync(resolveFfmpeg(), ["-version"], { encoding: "utf8" }).status === 0;
}

test("parseBrollSpecs validates file@start-end and quickEdit overlays B-roll cleanly", (t) => {
  if (!hasFfmpeg()) return t.skip("ffmpeg not available");
  const dir = mkdtempSync(join(tmpdir(), "postweft-broll-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const mainVid = join(dir, "talk.mp4");
  const brollImg = join(dir, "product.png");
  const out = join(dir, "with-broll.mp4");

  const ff = resolveFfmpeg();
  assert.equal(
    spawnSync(ff, [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=3",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=3,volume=0.35",
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", mainVid,
    ]).status,
    0
  );
  assert.equal(
    spawnSync(ff, [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "color=c=0x1f6f5f:s=640x360:d=1",
      "-frames:v", "1", brollImg,
    ]).status,
    0
  );

  const specs = parseBrollSpecs([`${brollImg}@0.8-2.0`]);
  assert.equal(specs.length, 1);
  assert.equal(specs[0].isImage, true);

  const res = quickEdit({
    input: mainVid,
    out,
    aspect: "9:16",
    broll: [`${brollImg}@0.8-2.0`],
    lufs: -14,
    preset: "ultrafast",
    report: false,
  });
  assert.equal(res.verify.info.width, 1080);
  assert.equal(res.verify.info.height, 1920);
  assert.ok(existsSync(out));
});

test("pickCover scores frames, writes cover.jpg and candidate sheet", (t) => {
  if (!hasFfmpeg()) return t.skip("ffmpeg not available");
  const dir = mkdtempSync(join(tmpdir(), "postweft-cover-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const vid = join(dir, "clip.mp4");
  assert.equal(
    spawnSync(resolveFfmpeg(), [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=480x270:rate=25:duration=2.5",
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", vid,
    ]).status,
    0
  );

  const res = pickCover({ video: vid, top: 3, samples: 8 });
  assert.ok(res.candidates.length >= 1);
  assert.ok(existsSync(res.cover));
  assert.ok(res.sheet && existsSync(res.sheet));
});

test("planSpeakerSwitches enforces minHold and interview renders split & switch layouts", (t) => {
  // Pure unit test for active-speaker switching logic
  const rmsA = [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01];
  const rmsB = [0.01, 0.01, 0.2, 0.01, 0.01, 0.01, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25];
  const switches = planSpeakerSwitches(rmsA, rmsB, { windowSec: 0.25, minHold: 1.0 });
  assert.equal(switches.length, 2);
  assert.equal(switches[0].speaker, 0);
  assert.equal(switches[1].speaker, 1);

  if (!hasFfmpeg()) return t.skip("ffmpeg not available");
  const dir = mkdtempSync(join(tmpdir(), "postweft-interview-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const camA = join(dir, "camA.mp4");
  const camB = join(dir, "camB.mp4");
  const ff = resolveFfmpeg();
  // camA loud in 0-1.5s, quiet in 1.5-3s; camB quiet in 0-1.5s, loud in 1.5-3s
  assert.equal(
    spawnSync(ff, [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=480x270:rate=25:duration=3",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=3,volume='if(lt(t,1.5),0.4,0.01)':eval=frame",
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", camA,
    ]).status,
    0
  );
  assert.equal(
    spawnSync(ff, [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "smptebars=size=480x270:rate=25:duration=3",
      "-f", "lavfi", "-i", "sine=frequency=520:sample_rate=48000:duration=3,volume='if(gte(t,1.5),0.4,0.01)':eval=frame",
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", camB,
    ]).status,
    0
  );

  const splitRes = renderSplitScreen({ inputA: camA, inputB: camB, out: join(dir, "split.mp4"), preset: "ultrafast" });
  assert.equal(splitRes.verify.info.width, 1080);
  assert.equal(splitRes.verify.info.height, 1920);

  const swRes = renderActiveSpeaker({
    inputA: camA,
    inputB: camB,
    out: join(dir, "switch.mp4"),
    minHold: 1.0,
    preset: "ultrafast",
  });
  assert.equal(swRes.switches.length, 2);
  assert.equal(swRes.verify.info.width, 1080);
  assert.equal(swRes.verify.info.height, 1920);
});

test("repurposeContent generates platform-limit-compliant threads, LinkedIn, carousel, and YouTube chapters", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "postweft-repurpose-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const wordsFile = join(dir, "talk.words.json");
  const outDir = join(dir, "pack");
  const sentences = [
    "Kısa videolarda ilk üç saniye her şeydir.",
    "İzleyiciye hemen ne kazanacağını söylersen videoda kalır.",
    "Sessiz boşlukları temizlemek tempoyu iki katına çıkarır.",
    "Ayrıca B-roll görüntüleri konuşmayı görsel olarak güçlendirir.",
    "Son olarak her videoyu mutlaka net bir kapak karesiyle paylaş.",
  ];
  const words = [];
  let cursor = 0.2;
  for (const s of sentences) {
    for (const w of s.split(" ")) {
      words.push({ w, a: Number(cursor.toFixed(2)), b: Number((cursor + 0.35).toFixed(2)) });
      cursor += 0.4;
    }
    cursor += 1.0;
  }
  writeFileSync(wordsFile, JSON.stringify(words), "utf8");

  const pack = repurposeContent({ input: wordsFile, lang: "tr", title: "Kısa Video Rehberi", outDir });
  assert.ok(pack.threads.length >= 1 && pack.threads.every((p) => [...p].length <= 500));
  assert.ok(pack.bluesky.length >= 1 && pack.bluesky.every((p) => [...p].length <= 300));
  assert.ok(pack.x.length >= 1 && pack.x.every((p) => [...p].length <= 280));
  assert.ok([...pack.linkedin].length <= 3000 && pack.linkedin.includes("Kısa Video Rehberi"));
  assert.ok(pack.carousel.length >= 3);
  assert.equal(pack.youtubeChapters[0].time, "00:00");
  assert.ok(existsSync(join(outDir, "pack.json")));
  assert.match(readFileSync(join(outDir, "youtube-chapters.txt"), "utf8"), /^00:00 /);

  const thread = splitIntoThread(["#hashtag ilk cümle.", "İkinci cümle."], { maxLen: 500, stripHashtags: true });
  assert.ok(!thread[0].includes("#hashtag"));
});
