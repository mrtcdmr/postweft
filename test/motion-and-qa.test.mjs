import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { resolveCaptionStyle, buildCaptionCss } from "../lib/video.mjs";
import { parseLoudness, analyzeFrames, findFlashing } from "../video/check.mjs";
import "../video/lib/motion.js";

const M = globalThis.PostWeftMotion;

test("video/lib/motion.js provides deterministic easing, springs, noise, colors, and layout helpers", () => {
  assert.equal(M.tw(0.5, 0, 1, M.E.lin), 0.5);
  assert.ok(M.E.outB(0.7) > 1, "outB overshoots smoothly before settling at 1");
  assert.equal(M.spring(0, 1), 0);
  assert.ok(Math.abs(M.spring(5, 0) - 1) < 0.01);
  assert.equal(M.win(0.5, 0, 1, 0.2, 0.2), 1);
  assert.equal(M.win(-0.1, 0, 1, 0.2, 0.2), 0);
  assert.equal(M.fbm1(1.25, 7), M.fbm1(1.25, 7));
  assert.deepEqual(M.hex("#063849"), [6, 56, 73]);
  assert.equal(M.tx("tr-TR", { tr: "Merhaba", en: "Hello" }), "Merhaba");
  assert.equal(M.tx("en", "Türkçe", "English"), "English");
  assert.equal(M.pick(1920, 1080, "wide", "tall"), "wide");
  assert.equal(M.pick(1080, 1920, "wide", "tall"), "tall");
  assert.equal(M.pick(1080, 1080, "wide", "tall", "square"), "square");

  const curve = M.smooth([[0, 0], [50, 100], [100, 0]], 4);
  assert.equal(curve.length, 9);
  const p = M.poly([[0, 0], [30, 40], [30, 140]]);
  assert.equal(Math.round(p.T), 150);
  const mid = p.at(50);
  assert.equal(Math.round(mid[0]), 30);
  assert.equal(Math.round(mid[1]), 40);
});

test("kinetic caption style resolves cleanly and emits animation-ready CSS", () => {
  assert.equal(resolveCaptionStyle({ CAPTION_STYLE: "kinetic" }), "kinetic");
  const css = buildCaptionCss(1620, "kinetic", { width: 1080 });
  assert.match(css, /top:1620px/);
  assert.match(css, /#sa-cap \.k\{display:inline-block/);
  assert.match(css, /#sa-cap \.k\.on,#sa-cap \.k\.hl/);
});

test("captions.mjs generates word-by-word script-timed captions without voiceover", () => {
  const dir = mkdtempSync(join(tmpdir(), "postweft-silent-cap-"));
  try {
    writeFileSync(join(dir, "timeline.mjs"), `
      export const LANG = "tr";
      export const DURATION = 6;
      export const CAPTION_HOOK = true;
      export const CAPTION_STYLE = "kinetic";
      export const CAPTION_SOURCE = "script";
      export const LINES = [
        { at: 0.4, until: 2.2, text: "Tek kodla sosyal medya.", hl: ["kodla"] },
        { at: 2.5, until: 4.5, text: "Seslendirme olmadan da akıcı." },
      ];
    `);
    execFileSync(process.execPath, [join(process.cwd(), "video/captions.mjs"), dir], { stdio: "pipe" });
    const data = JSON.parse(readFileSync(join(dir, "captions.json"), "utf8"));
    assert.equal(data.style, "kinetic");
    assert.equal(data.words.length, 8);
    assert.equal(data.words[0].w, "Tek");
    assert.equal(data.words[1].hl, true);
    assert.ok(data.words[3].b <= 2.21);
    assert.ok(data.words[4].a >= 2.5);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("video/check.mjs parses loudness and detects single-frame glitches and freezes", () => {
  const loud = parseLoudness("  Summary:\n    Integrated loudness:\n      I:         -14.2 LUFS\n    True peak:\n      Peak:       -1.1 dBFS\n");
  assert.equal(loud.lufs, -14.2);
  assert.equal(loud.truePeakDbtp, -1.1);

  const w = 20, h = 20, frameSize = w * h * 3, count = 25;
  const raw = Buffer.alloc(frameSize * count, 120);
  // Inject a bright single-frame flash glitch at frame 5
  raw.fill(240, 5 * frameSize, 6 * frameSize);
  const report = analyzeFrames(raw, w, h, 30);
  assert.equal(report.frameCount, count);
  assert.equal(report.glitches.length, 1);
  assert.equal(report.glitches[0].frame, 5);
  assert.ok(report.frozenFrom.length >= 1, "detects static stretch after glitch");
});

test("flashing that can set off a seizure is found, and a fast camera, small lights or slow pulses are not mistaken for it", () => {
  const w = 40, h = 40, seconds = 3;
  // light(second, x, y) from 0 to 255
  const film = (light, fps = 30) => {
    const raw = Buffer.alloc(w * h * 3 * fps * seconds);
    for (let f = 0, p = 0; f < fps * seconds; f++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++, p += 3) raw.fill(light(f / fps, x, y), p, p + 3);
    return findFlashing(raw, w, h, fps);
  };
  const strobe = (hz) => (t) => (t >= 1 && t < 2.4 && Math.floor(t * hz * 2 + 1e-6) % 2 ? 230 : 20);
  const [found, ...more] = film(strobe(5));
  assert.deepEqual([more, found.area], [[], 1]);
  assert.ok(found.from >= 1 && found.from < 1.2 && found.to > 2.2 && found.to <= 2.45, JSON.stringify(found));
  assert.deepEqual(film(strobe(3)), [], "three a second are allowed");
  assert.deepEqual(film((t, x, y) => (x < 20 && y < 10 ? strobe(5)(t) : 20)), [], "an eighth of the picture");
  assert.equal(film((t, x) => (x < 20 ? strobe(5)(t) : 250 - strobe(5)(t))).length, 1, "two halves that take turns");
  assert.deepEqual(film((t) => (strobe(5)(t) > 100 ? 40 : 20)), [], "too faint to matter");
  for (const fps of [30, 60]) {
    assert.deepEqual(film((t, x, y) => (Math.floor((x + y * 3 + t * 260) / 40) % 2 ? 230 : 20), fps), [], "what passes by changes one spot after the other");
    assert.equal(film((t, x) => (100 + x * 3) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 5 * t)), fps).length, 1, "soft pulses on a picture with light and dark places");
  }
});

test("video/film starter engine is complete and brand-neutral", () => {
  const filmJson = JSON.parse(readFileSync(join(process.cwd(), "video/film/film.json"), "utf8"));
  assert.equal(typeof filmJson.fps, "number");
  assert.ok(Array.isArray(filmJson.languages) && filmJson.languages.length > 0);
  assert.ok(filmJson.shapes && Object.keys(filmJson.shapes).length > 0);
  const makePy = readFileSync(join(process.cwd(), "video/film/make.py"), "utf8");
  assert.match(makePy, /python3 make\.py setup/);
  const textCheck = readFileSync(join(process.cwd(), "video/film/checks/text.js"), "utf8");
  assert.match(textCheck, /may lie under the/);
  const brandPy = readFileSync(join(process.cwd(), "video/film/sound/brand.py"), "utf8");
  assert.match(brandPy, /from export import/);
  const markSvg = readFileSync(join(process.cwd(), "docs/brand/postweft-mark.svg"), "utf8");
  assert.match(markSvg, /<svg/);
});

test("video/film cut check shows both sides of every cut at 60 fps", (t) => {
  const candidates = [
    process.env.PYTHON,
    join(process.cwd(), ".venv/bin/python"),
    join(process.cwd(), "video/film/.venv/bin/python"),
    "python3",
  ].filter(Boolean);
  const python = candidates.find((p) => spawnSync(p, ["-c", "import numpy, PIL"], { stdio: "ignore" }).status === 0);
  const hasFfmpeg = ["ffmpeg", "ffprobe"].every((c) => spawnSync(c, ["-version"], { stdio: "ignore" }).status === 0);
  if (!python || !hasFfmpeg) return t.skip("needs ffmpeg and ffprobe on PATH, and Python with numpy and pillow (set PYTHON)");
  const dir = mkdtempSync(join(tmpdir(), "postweft-cuts-"));
  try {
    const film = join(dir, "film.mp4"), sheet = join(dir, "cuts.png");
    // five flat grounds, far apart in brightness: four hard cuts
    const grounds = ["black", "white", "0x303030", "0xd0d0d0", "0x101010"];
    const inputs = grounds.flatMap((c) => ["-f", "lavfi", "-i", `color=c=${c}:s=180x320:r=60:d=0.7`]);
    execFileSync("ffmpeg", ["-v", "error", ...inputs, "-filter_complex", `concat=n=${grounds.length}`, "-pix_fmt", "yuv420p", film]);
    const run = spawnSync(python, ["-B", "video/film/checks/cuts.py", film, sheet], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /cuts\s+4:/);
    assert.ok(readFileSync(sheet).length > 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("video/film sync check measures the hit, not the note of the score right next to it", (t) => {
  const python = [process.env.PYTHON, join(process.cwd(), ".venv/bin/python"), "python3"].filter(Boolean).find((p) => spawnSync(p, ["-c", "import numpy, scipy"], { stdio: "ignore" }).status === 0);
  if (!python || spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status !== 0) return t.skip("needs ffmpeg, and Python with numpy and scipy (set PYTHON)");
  const dir = mkdtempSync(join(tmpdir(), "postweft-sync-"));
  try {
    cpSync("video/film", dir, { recursive: true });
    writeFileSync(join(dir, "film.json"), JSON.stringify({ name: "x", languages: ["en"], shapes: { tall: [36, 64] }, fps: 50, seconds: 4, marks: { hit: 2 }, sync: ["hit"] }));
    // a knock exactly on the mark, and 60 ms before it a note of the score that comes out of silence and so stands out more
    const sound = `import numpy as np, sys; sys.path.insert(0, "sound"); from dsp import *
BUILD.mkdir(parents=True, exist_ok=True); t = np.arange(N) / SR
def tone(at, f, level, fall): u = np.clip(t - at, 0, None); return np.where(t >= at, level * np.sin(2 * np.pi * f * u) * np.exp(-fall * u), 0)
sfx, music = np.stack([tone(2, 900, 0.5, 30)] * 2), np.stack([tone(1.94, 440, 0.3, 3)] * 2)
np.save(BUILD / "sfx.npy", sfx.astype(np.float32)); wav(BUILD / "mix.wav", sfx + music)`;
    const run = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: dir, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
    run(python, ["-B", "-c", sound]);
    run("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=black:s=36x64:r=50:d=2", "-f", "lavfi", "-i", "color=white:s=36x64:r=50:d=2", "-i", "build/en/mix.wav", "-filter_complex", "[0][1]concat=n=2[v]", "-map", "[v]", "-map", "2", "-pix_fmt", "yuv420p", "film.mp4"]);
    const [, off] = /hit at 2\.000: sound ([+-]\d+) ms/.exec(run(python, ["-B", "checks/master.py", join(dir, "film.mp4")]));
    assert.ok(Math.abs(off) <= 5, `the knock is on the mark, but the check says ${off} ms`);

    // how much brighter every frame is than the one before it, from frame 97 on; frame 100 is the mark
    const picture = (steps) => {
      let v = 20;
      const frames = Buffer.concat(Array.from({ length: 200 }, (_, i) => Buffer.alloc(36 * 64, (v += steps[i - 97] || 0))));
      writeFileSync(join(dir, "frames.raw"), frames);
      run("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", "36x64", "-r", "50", "-i", "frames.raw", "-i", "build/en/mix.wav", "-c:v", "libx264", "-crf", "1", "-pix_fmt", "yuv420p", "-c:a", "aac", "film.mp4"]);
      return /hit at 2\.000: .*/.exec(run(python, ["-B", "checks/master.py", join(dir, "film.mp4")]))[0];
    };
    assert.match(picture([0, 0, 0, 0, 10, 12, 16, 18, 20, 21, 21]), /picture \+20 ms$/, "it opens with the hit and goes on opening: the opening counts");
    assert.match(picture([0, 0, 0, 0, 1, 1, 2, 3, 5, 7, 8, 9]), /picture \+\d\d+ ms {2}<< more than 50 ms apart/, "one that begins gently comes too late");
    assert.match(picture([14, 14, 14, 30]), /picture \+0 ms$/, "a stamp that comes down fast hits when it stops, not when it starts");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("video/film text.js groups per-letter draws and splits disjoint warning spans", () => {
  const src = readFileSync(join(process.cwd(), "video/film/checks/text.js"), "utf8");
  assert.match(src, /function groupWords\(/);
  assert.match(src, /t - q\.to <= STEP \* 1\.5/);
  // letters 60 wide at size 100, one after the other; the space between two words is 28 wide
  const groupWords = new Function(`${/function groupWords\(list\) \{[\s\S]*?\n\}/.exec(src)[0]}\nreturn groupWords;`)();
  const row = (text, y) => [...text].reduce((r, s) => {
    if (s !== " ") r.list.push({ s, x: r.x, x1: r.x + 60, y0: y - 80, y, w: 60, px: 100, k: 36, line: false });
    return { ...r, x: r.x + (s === " " ? 28 : 60) };
  }, { x: 0, list: [] }).list;
  const found = groupWords([...row("bu bir satır", 100), ...row("ikinci", 260)]);
  assert.deepEqual(found.map((p) => p.s), ["bu bir satır", "ikinci"]);
});

test("video/film places every letter where the kerned word has it", () => {
  const dir = mkdtempSync(join(tmpdir(), "postweft-letters-"));
  try {
    const put = (path, text) => {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), text);
    };
    // a canvas that only measures: every letter has a width, and the pair "Yo" stands 6 closer
    put("node_modules/@napi-rs/canvas/index.js", `
      const wide = { Y: 70, o: 60, l: 30, c: 55, u: 60 };
      const width = (s) => [...s].reduce((sum, c, i) => sum + wide[c] - (c === "o" && s[i - 1] === "Y" ? 6 : 0), 0);
      const context = { measureText: (s) => ({ width: width(s) }) };
      module.exports = { GlobalFonts: {}, Path2D: class {}, createCanvas: () => ({ getContext: () => context }) };
    `);
    put("node_modules/opentype.js/index.js", "module.exports = {};");
    put("film.json", JSON.stringify({ languages: ["en"], shapes: { tall: [1080, 1920] }, fps: 60, fonts: {} }));
    mkdirSync(join(dir, "picture/lib"), { recursive: true });
    for (const f of ["type.js", "frame.js"]) copyFileSync(join(process.cwd(), "video/film/picture/lib", f), join(dir, "picture/lib", f));
    const { glyphs } = createRequire(import.meta.url)(join(dir, "picture/lib/type.js"));
    const plain = glyphs("Yolcu", "100px test");
    assert.deepEqual(plain.g.map((q) => q.x), [0, 64, 124, 154, 209]);
    assert.equal(plain.W, 269, "the letters end where the word ends");
    const spaced = glyphs("Yolcu", "100px test", 10);
    assert.deepEqual(spaced.g.map((q) => q.x), [0, 74, 144, 184, 249]);
    assert.equal(spaced.W, 309);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("video/film text.js catches words sliced by an inner clip rect and ignores words scrolled outside it", () => {
  const src = readFileSync(join(process.cwd(), "video/film/checks/text.js"), "utf8");
  const checkBounds = new Function(
    "W",
    "H",
    "SMALL",
    "TALL",
    "AD",
    "UI",
    "let out = ''; const note = (_r, _s, w) => { out = w; };\n" +
      /function checkBounds\(p\) \{[\s\S]*?\n\}/.exec(src)[0] +
      "\nreturn (p) => { out = ''; checkBounds(p); return out; };",
  )(1080, 1920, 11, true, false, { top: 0.1, bottom: 0.8 });

  // Inside an inner clipped card strip [160, 150, 920, 600], a word extending to x1 = 980 is cut by the clip edge
  assert.equal(
    checkBounds({ s: "Clipped label", x: 760, x1: 980, y0: 300, y: 340, w: 220, k: 14, clip: [160, 150, 920, 600] }),
    "cut by the edge",
  );
  // A word fully inside the same clip box passes cleanly
  assert.equal(
    checkBounds({ s: "Clean label", x: 200, x1: 420, y0: 300, y: 340, w: 220, k: 14, clip: [160, 150, 920, 600] }),
    "",
  );
});
