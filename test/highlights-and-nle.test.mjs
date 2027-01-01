import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildDynamicCoordExpr, quickEdit, resolveFfmpeg, trackSubject } from "../lib/quick-edit.mjs";
import { findHighlights } from "../lib/highlights.mjs";
import { exportFcpxml, exportOtio } from "../lib/nle-export.mjs";

function hasFfmpeg() {
  return spawnSync(resolveFfmpeg(), ["-version"], { encoding: "utf8" }).status === 0;
}

test("buildDynamicCoordExpr produces valid piecewise linear FFmpeg crop expressions", () => {
  const expr = buildDynamicCoordExpr(
    [
      { t: 0, x: 0.3, y: 0.42 },
      { t: 2, x: 0.7, y: 0.42 },
    ],
    "x"
  );
  assert.match(expr, /lt\(t,2\.000\)/);
  assert.match(expr, /gte\(t,2\.000\)\*0\.7000/);
});

test("trackSubject and quickEdit --focus auto track and render a 9:16 video in one pass", (t) => {
  if (!hasFfmpeg()) return t.skip("ffmpeg not available");
  const dir = mkdtempSync(join(tmpdir(), "postweft-track-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const input = join(dir, "wide.mp4");
  const out = join(dir, "vertical.mp4");
  const gen = spawnSync(
    resolveFfmpeg(),
    [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=2.5",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=2.5,volume=0.3",
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k",
      input,
    ],
    { encoding: "utf8" }
  );
  assert.equal(gen.status, 0, gen.stderr);

  const tracked = trackSubject(input);
  assert.ok(tracked && tracked.keyframes.length >= 1, "should return subject keyframes");

  const res = quickEdit({
    input,
    out,
    aspect: "9:16",
    focus: "auto",
    lufs: -14,
    preset: "ultrafast",
    report: false,
  });
  assert.equal(res.verify.info.width, 1080);
  assert.equal(res.verify.info.height, 1920);
  assert.ok(existsSync(out));
});

test("findHighlights picks non-overlapping hook-strong short clips in Turkish", () => {
  const words = [];
  const addSentence = (text, start) => {
    let t = start;
    for (const w of text.split(" ")) {
      words.push({ w, a: Number(t.toFixed(2)), b: Number((t + 0.35).toFixed(2)) });
      t += 0.4;
    }
    return t + 0.3;
  };
  let t = 0.2;
  t = addSentence("Neden videoların ilk üç saniyesinde izleyici kaçıyor?", t);
  t = addSentence("Çünkü çoğu kişi uzun bir selamlaşmayla başlıyor ve konuyu geciktiriyor.", t);
  t = addSentence("İlk cümlede doğrudan sorunu söylersen izlenme iki katına çıkar.", t);
  t += 1.0;
  t = addSentence("Şimdi biraz da kahveden bahsedelim.", t);
  t = addSentence("Sabahları sıcak bir fincan güzel oluyor.", t);
  t += 1.0;
  t = addSentence("İşte ses kalitesini düzeltmenin en önemli üç adımı.", t);
  t = addSentence("Önce dip gürültüyü azalt, sonra sesi eksi on dört seviyesine dengele.", t);
  t = addSentence("Son olarak müziği konuşmanın altında yumuşakça kıs.", t);

  const clips = findHighlights(words, { lang: "tr", count: 2, minSeconds: 5, maxSeconds: 18 });
  assert.equal(clips.length, 2);
  assert.ok(clips[0].hook.includes("Neden"), `expected hook question first, got: ${clips[0].hook}`);
  assert.ok(clips[1].start >= clips[0].end - 1.0, "highlights must not overlap");
});

test("exportFcpxml and exportOtio produce valid NLE timelines and CLI works", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "postweft-nle-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const edl = {
    version: 1,
    clips: [
      { ref: "take1:1", take: "take1", file: join(dir, "take1.mp4"), start: 0.5, end: 2.5, duration: 2.0, text: "First line." },
      { ref: "take2:2", take: "take2", file: join(dir, "take2.mp4"), start: 1.0, end: 3.5, duration: 2.5, text: "Second line." },
    ],
  };
  const xml = exportFcpxml(edl, { name: "Demo Cut", fps: 30 });
  assert.match(xml, /<fcpxml version="1\.10">/);
  assert.match(xml, /<asset-clip name="take1:1" ref="r2" offset="0\/30s" start="15\/30s" duration="60\/30s"/);
  assert.match(xml, /<asset-clip name="take2:2" ref="r3" offset="60\/30s" start="30\/30s" duration="75\/30s"/);

  const otio = JSON.parse(exportOtio(edl, { name: "Demo Cut", fps: 30 }));
  assert.equal(otio.OTIO_SCHEMA, "Timeline.1");
  assert.equal(otio.tracks.children.length, 2);
  assert.equal(otio.tracks.children[0].children.length, 2);

  const edlPath = join(dir, "edl.json");
  const outXml = join(dir, "cut.fcpxml");
  writeFileSync(edlPath, JSON.stringify(edl), "utf8");
  const cli = spawnSync(process.execPath, ["bin/takes.mjs", "export", edlPath, "--format", "fcpxml", "-o", outXml], { encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(readFileSync(outXml, "utf8"), /<fcpxml version="1\.10">/);
});
