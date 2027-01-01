import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { resolveFfmpeg } from "../lib/quick-edit.mjs";
import { buildEdl, groupReadings, renderEdl, scanTakes, sentenceSimilarity } from "../lib/takes.mjs";

function hasFfmpeg() {
  const res = spawnSync(resolveFfmpeg(), ["-version"], { encoding: "utf8" });
  return res.status === 0;
}

test("sentenceSimilarity handles Turkish case folding and ignores fillers", () => {
  const score = sentenceSimilarity("Iıı İstanbul bugün çok güzel.", "İstanbul bugün çok güzel!", "tr");
  assert.equal(score, 1);
  const diff = sentenceSimilarity("Kahve demleme yöntemi", "Akşam yürüyüşü", "tr");
  assert.equal(diff, 0);
});

test("groupReadings aligns repeated lines across multiple takes", () => {
  const takes = [
    {
      name: "take1",
      file: "/tmp/take1.mp4",
      sentences: [
        { index: 1, start: 0.2, end: 2.0, duration: 1.8, text: "Merhaba, bugün hızlı kurguyu konuşuyoruz.", words: [] },
        { index: 2, start: 2.5, end: 4.1, duration: 1.6, text: "İlk adım boşlukları temizlemek.", words: [] },
      ],
    },
    {
      name: "take2",
      file: "/tmp/take2.mp4",
      sentences: [
        { index: 1, start: 0.1, end: 1.7, duration: 1.6, text: "Merhaba bugün hızlı kurguyu konuşuyoruz!", words: [] },
      ],
    },
  ];
  const groups = groupReadings(takes, { lang: "tr" });
  assert.equal(groups.length, 2);
  assert.equal(groups[0].readings.length, 2);
  assert.deepEqual(
    groups[0].readings.map((r) => r.ref),
    ["take1:1", "take2:1"]
  );
  assert.equal(groups[1].readings.length, 1);
});

test("takes scan, plan, and single-pass render assemble selected clips from two takes", (t) => {
  if (!hasFfmpeg()) return t.skip("ffmpeg not available");
  const dir = mkdtempSync(join(tmpdir(), "postweft-takes-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const makeTake = (name, freq, words) => {
    const mp4 = join(dir, `${name}.mp4`);
    const res = spawnSync(
      resolveFfmpeg(),
      [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=3",
        "-f", "lavfi", "-i", `sine=frequency=${freq}:sample_rate=48000:duration=3,volume=0.35`,
        "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k",
        mp4,
      ],
      { encoding: "utf8" }
    );
    assert.equal(res.status, 0, res.stderr);
    writeFileSync(join(dir, `${name}.words.json`), JSON.stringify(words), "utf8");
  };

  makeTake("take1", 440, [
    { w: "Hello", a: 0.2, b: 0.6 },
    { w: "world.", a: 0.65, b: 1.1 },
    { w: "Second", a: 1.6, b: 2.0 },
    { w: "part.", a: 2.05, b: 2.5 },
  ]);
  makeTake("take2", 520, [
    { w: "Hello", a: 0.3, b: 0.7 },
    { w: "world!", a: 0.75, b: 1.2 },
  ]);

  const scan = scanTakes(dir, { lang: "en" });
  assert.equal(scan.takes.length, 2);
  assert.equal(scan.groups.length, 2);
  assert.equal(scan.groups[0].readings.length, 2);

  const edl = buildEdl(scan, "take2:1,take1:2");
  assert.equal(edl.clips.length, 2);
  assert.equal(edl.clips[0].take, "take2");
  assert.equal(edl.clips[1].take, "take1");

  const out = join(dir, "assembled.mp4");
  const rendered = renderEdl(edl, {
    out,
    aspect: "9:16",
    captions: "auto",
    lufs: -14,
    preset: "ultrafast",
  });
  assert.equal(rendered.clips, 2);
  assert.equal(rendered.verify.info.width, 1080);
  assert.equal(rendered.verify.info.height, 1920);
  assert.ok(existsSync(out));
});
