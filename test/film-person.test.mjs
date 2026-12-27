// A person who speaks in a recording: which picture of the recording belongs to every frame of the film, where the picture
// has to jump, and the checks for a jump in plain sight and for lips that do not fit. The recording is made here: a room, and
// a head that moves about and opens its mouth when it makes a sound.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

const works = (c, ...args) => spawnSync(c, args, { stdio: "ignore" }).status === 0;
const python = [process.env.PYTHON, join(process.cwd(), ".venv/bin/python"), join(process.cwd(), "video/film/.venv/bin/python"), "python3"].filter(Boolean).find((p) => works(p, "-c", "import numpy, scipy, PIL"));
const ready = python && works("ffmpeg", "-version") && works("ffprobe", "-version");

function film(t) {
  const dir = mkdtempSync(join(tmpdir(), "postweft-person-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), typeof text === "string" ? text : JSON.stringify(text)); };
  const run = (cmd, ...args) => spawnSync(cmd, args, { cwd: dir, encoding: "utf8" });
  const py = (...args) => { const r = run(python, "-B", ...args); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  cpSync("video/film", dir, { recursive: true });
  put("node_modules/opentype.js/index.js", "");
  // a canvas that only remembers where pictures were put
  put("node_modules/@napi-rs/canvas/index.js", `
    class Context {
      constructor() { this.stack = []; this.setTransform(1, 0, 0, 1, 0, 0); this.globalAlpha = 1; }
      setTransform(...m) { this.m = m; }
      getTransform() { const [a, b, c, d, e, f] = this.m; return { a, b, c, d, e, f }; }
      transform(a, b, c, d, e, f) { const [A, B, C, D, E, F] = this.m; this.m = [A*a+C*b, B*a+D*b, A*c+C*d, B*c+D*d, A*e+C*f+E, B*e+D*f+F]; }
      translate(x, y) { this.transform(1, 0, 0, 1, x, y); }
      scale(x, y) { this.transform(x, 0, 0, y, 0, 0); }
      rotate(r) { this.transform(Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0); }
      save() { this.stack.push([this.m, this.globalAlpha]); }
      restore() { [this.m, this.globalAlpha] = this.stack.pop(); }
      createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; }
      drawImage(i, ...q) { (global.drawn ||= []).push(q); }
      putImageData() {} setLineDash() {} clearRect() {} beginPath() {} arc() {} ellipse() {} fill() {} stroke() {} fillRect() {} roundRect() {} clip() {}
    }
    module.exports = { GlobalFonts: {}, Path2D: class {}, Image: class {}, loadImage() {}, createCanvas: (width, height) => { const x = new Context(); return { width, height, getContext: () => x }; } };`);
  return { dir, put, run, py };
}

// words of the recording: "One, two." at 1.0-1.9, "Three four" at 2.6-3.6, "Five six." at 6.0-7.0. From 4.4 to 5.1 it
// shows another room: somebody edited it before.
const RECORDING = `import subprocess, numpy as np
from scipy import signal
SR, W, H, L, words = 48000, 180, 320, 9, [(1, 1.4), (1.46, 1.9), (2.6, 3.1), (3.16, 3.6), (6, 6.4), (6.46, 7)]
g = np.random.default_rng(4); t = np.arange(L * SR) / SR; x = 0.0012 * g.standard_normal(len(t))
for k, (a, b) in enumerate(words):
    m = (t >= a) & (t < b); u = t[m] - a
    y = signal.sawtooth(2 * np.pi * np.cumsum(120 + 9 * k + 10 * np.sin(5 * u + k)) / SR)
    x[m] += 0.16 * signal.sosfilt(signal.butter(2, [300 + 40 * k, 2600 + 90 * k], "band", fs=SR, output="sos"), y) * np.clip(u / 0.012, 0, 1) * np.clip((b - a - u) / 0.05, 0, 1)
x.astype(np.float32).tofile("voice.f32")
walls = [np.clip(g.normal(m, 9, (H // 8, W // 6, 3)).repeat(8, 0).repeat(6, 1), 0, 255).astype(np.uint8) for m in (150, 90)]
p = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "30", "-i", "-", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "voice.f32", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "assets/talk.mp4"], stdin=subprocess.PIPE)
yy, xx = np.mgrid[0:H, 0:W]
for i in range(L * 30):
    s = i / 30; f = walls[4.4 <= s < 5.1].copy(); cx, cy = 90 + 12 * np.sin(s * 1.3), 115 + 5 * np.sin(s * 2.1)
    f[((xx - cx) / 26) ** 2 + ((yy - cy) / 34) ** 2 < 1] = (214, 170, 140); f[(yy > cy + 40) & (np.abs(xx - cx) < 50)] = (40, 70, 140)
    f[((xx - cx) / 9) ** 2 + ((yy - cy - 15) / (6 if any(a <= s < b for a, b in words) else 1.5)) ** 2 < 1] = (90, 20, 30)
    p.stdin.write(f.tobytes())
p.stdin.close(); p.wait()`;
const FILM = { name: "talk", languages: ["en"], shapes: { tall: [180, 320] }, fps: 30, seconds: 4.5, fonts: {}, colors: {}, marks: { start: 0.5 }, clips: { talk: { file: "talk.mp4", skip: [[4.2, 5.2]] } } };
const SCRIPT = [
  { id: "a", clip: "talk", at: "start", words: "One, 1.00 1.40|two. 1.46 1.90" },
  { id: "b", clip: "talk", at: 1.7, words: "Three 2.60 3.10|four 3.16 3.60" }, // 0.3 s after the line before it, 0.7 s in the recording
  { id: "c", clip: "talk", at: 3, words: "five 6.00 6.40|six. 6.46 7.00" }, // so much was left out that the picture has to jump
];

test("a recorded speaker is edited by the script: pictures, jumps, voice, lips, and the check that sees a naked jump", (t) => {
  if (!ready) return t.skip("needs ffmpeg and ffprobe on PATH, and Python with numpy, scipy and pillow (set PYTHON)");
  const { dir, put, run, py } = film(t);
  mkdirSync(join(dir, "assets"), { recursive: true });
  py("-c", RECORDING);
  put("film.json", FILM);
  put("script/en.json", SCRIPT);

  // the first look: the old cuts are found, and so are the pauses a cut can lie in
  const look = py("checks/recording.py", "assets/talk.mp4", "look.png");
  assert.match(look, /180x320, 30 pictures a second, 9\.0\d s/);
  assert.match(look, /cuts in it +4\.40 5\.10 /);
  assert.match(look, /quiet, so that a cut can lie there: 0\.00–(0\.9|1\.0)\d {2}1\.[89]\d–2\.[56]\d {2}3\.[56]\d–(5\.9|6\.0)\d/);
  assert.ok(existsSync(join(dir, "look.png")));

  // the plan: words run as fast as in life, a pause is shortened quietly, and where too much is left out the picture jumps
  const said = py("timing.py");
  assert.match(said, /the picture jumps at 2\.96 s: cover it there/);
  const cues = JSON.parse(readFileSync(join(dir, "build/en/cues.json"), "utf8")).lines, plan = JSON.parse(readFileSync(join(dir, "build/en/speech.json"), "utf8"));
  assert.deepEqual(cues.map((l) => [l.id, l.t, l.end, l.voice]), [["a", 0.5, 1.4, "talk"], ["b", 1.7, 2.7, "talk"], ["c", 3, 4, "talk"]]);
  assert.deepEqual(cues[1].words, [{ w: "Three", a: 1.7, b: 2.2 }, { w: "four", a: 2.26, b: 2.7 }]);
  assert.deepEqual(plan.parts, [{ clip: "talk", from: 0, to: 2.96 }, { clip: "talk", from: 2.96, to: 4.5 }]);
  const seen = plan.frames.map(([, list]) => list.reduce((sum, [i, share]) => sum + i * share, 0)); // which picture is seen
  for (const [at, second] of [[0.5, 1], [1.2, 1.7], [1.7, 2.6], [2.5, 3.4], [3, 6], [3.8, 6.8]])
    assert.ok(Math.abs(seen[Math.round(at * 30)] - second * 30) <= 1, `at ${at} s picture ${seen[Math.round(at * 30)]} is seen, not ${second * 30}`);
  const steps = seen.slice(1).map((p, i) => p - seen[i]);
  assert.ok(steps.every((d, i) => d >= -0.01 && (d < 4 || i === 88)), "no other picture jumps, and none runs backwards");
  assert.ok(seen.every((p) => p < 4.2 * 30 || p >= 5.2 * 30), "what is to be skipped is not seen");
  const made = readdirSync(join(dir, "build/clips/talk")).filter((f) => f.endsWith(".jpg"));
  assert.ok(made.length < 200 && plan.frames.every(([, list]) => list.every(([i]) => made.includes(`${String(i).padStart(5, "0")}.jpg`))), "only the pictures that are needed are taken out");

  // the film as it is drawn: the recording fills the frame, zoom comes closer to the face and never leaves the recording
  put("picture/film.js", 'const F = require("./base"); exports.render = (x, t) => { F.talk(x, t, { zoom: F.jumps.filter((j) => j <= t).length % 2 ? ZOOM : 1 }); };'.replace("ZOOM", "+process.env.ZOOM || 1"));
  const talk = (o) => JSON.parse(run(process.execPath, "-e", `const F = require("./picture/base"), x = F.createCanvas(1, 1).getContext("2d"); F.talk(x, 1, ${JSON.stringify(o)}); console.log(JSON.stringify(drawn.at(-1)));`).stdout);
  assert.deepEqual(talk({}), [0, 0, 180, 320]);
  const [left, up, w, h] = talk({ zoom: 1.5 });
  assert.deepEqual([w, h], [270, 480]);
  assert.ok(left <= 0 && up <= 0 && left + w >= 180 && up + h >= 320);
  assert.match(run(process.execPath, "-e", 'const F = require("./picture/base"); F.person(F.createCanvas(1, 1).getContext("2d"), 1);').stderr, /"talk" is not cut out yet: "cutout": true in film\.json, then python3 make\.py cutout/);

  // closer at every second jump: before the jump at 2.96 as it is, after it larger
  const punch = (at) => JSON.parse(run(process.execPath, "-e", `const F = require("./picture/base"), x = F.createCanvas(1, 1).getContext("2d"); F.talk(x, ${at}, { punch: 1.5 }); console.log(JSON.stringify(drawn.at(-1).slice(2)));`).stdout);
  assert.deepEqual([punch(1), punch(3.5)], [[180, 320], [270, 480]]);

  // the finished film, put together from the plan, and what the check says about it
  py("sound/voice.py");
  py("-c", `import json, subprocess
from pathlib import Path
F = json.loads(Path("build/en/speech.json").read_text())["frames"]
Path("list.txt").write_text("".join(f"file 'build/clips/talk/{max(q, key=lambda v: v[1])[0]:05d}.jpg'\\nduration {1 / 30:.6f}\\n" for _, q in F))
subprocess.run("ffmpeg -v error -y -r 30 -f concat -safe 0 -i list.txt -r 30 -frames:v 135 -pix_fmt yuv420p film.mp4".split(), check=True)`);
  const naked = py("checks/person.py", "film.mp4");
  assert.match(naked, /jumps +1 in the recording {2}<< in plain sight at 2\.96 s/);
  const [, least, most] = /lips +([+-]\d+) to ([+-]\d+) ms \(up to/.exec(naked);
  assert.ok(Math.abs(least) <= 20 && Math.abs(most) <= 20, `lips and voice are ${least} to ${most} ms apart`);
  process.env.ZOOM = "1.3";
  t.after(() => delete process.env.ZOOM);
  assert.match(py("checks/person.py", "film.mp4"), /jumps +1 in the recording\n/, "a face that gets a quarter larger makes a cut of the jump");
});

test("word times come from a transcript, or from the text and the sound alone", (t) => {
  if (!ready) return t.skip("needs ffmpeg and ffprobe on PATH, and Python with numpy, scipy and pillow (set PYTHON)");
  const { dir, put, run, py } = film(t);
  mkdirSync(join(dir, "assets"), { recursive: true });
  py("-c", RECORDING);
  put("film.json", FILM);
  // two shapes of transcripts, and a word that the tool heard without knowing when
  put("a.json", { segments: [{ text: "One, two.", start: 1, end: 1.9, words: [{ word: " One,", start: 1, end: 1.4 }, { word: " two.", start: 1.46, end: 1.9 }] }, { words: [{ word: " Three", start: 2.6, end: 3.1 }, { word: " uh" }] }] });
  put("b.json", { words: [{ text: "One,", start: 1, end: 1.4, type: "word" }, { text: " ", start: 1.4, end: 1.46, type: "spacing" }, { text: "two.", start: 1.46, end: 1.9, type: "word" }, { text: "Three", start: 2.6, end: 3.1, type: "word" }] });
  const want = [{ id: "talk_1", clip: "talk", at: 1, words: "One, 1.00 1.40|two. 1.46 1.90" }, { id: "talk_2", clip: "talk", at: 2.6, words: "Three 2.60 3.10" }];
  assert.deepEqual(JSON.parse(py("words.py", "b.json", "--clip", "talk")), want);
  const lost = run(python, "-B", "words.py", "a.json", "--clip", "talk");
  assert.deepEqual(JSON.parse(lost.stdout), want);
  assert.match(lost.stderr, /without a time, so not in the lines below: uh/);
  assert.deepEqual(JSON.parse(py("words.py", "b.json", "--take", "1.mp3")).map((l) => [l.id, l.voice, l.take]), [["1_1", "1", "1.mp3"], ["1_2", "1", "1.mp3"]]);

  put("said.txt", "One, two.\nThree four\nfive six.\n");
  const rows = JSON.parse(py("words.py", "said.txt", "--clip", "talk")).map((l) => l.words.split("|").map((w) => w.split(" ")));
  assert.deepEqual(rows.map((r) => r.map((w) => w[0]).join(" ")), ["One, two.", "Three four", "five six."]);
  rows.forEach((r, i) => assert.ok(Math.abs(r[0][1] - [1, 2.6, 6][i]) < 0.06 && Math.abs(r.at(-1)[2] - [1.9, 3.6, 7][i]) < 0.12, `row ${i + 1} was heard at ${r[0][1]}-${r.at(-1)[2]}`));
  put("said.txt", "a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk\n");
  assert.match(run(python, "-B", "words.py", "said.txt", "--clip", "talk").stderr, /11 rows of text, but only \d+ stretches of speech .* join rows/);
  assert.match(run(python, "-B", "words.py", "said.txt", "--clip", "tolk").stderr, /film\.json has no clip "tolk"; it has: talk/);
});

test("a tight edit leaves out fillers, unknown sounds and dead air, and never cuts a word short", (t) => {
  if (!ready) return t.skip("needs ffmpeg and ffprobe on PATH, and Python with numpy, scipy and pillow (set PYTHON)");
  const { dir, put, run, py } = film(t);
  mkdirSync(join(dir, "assets"), { recursive: true });
  py("-c", RECORDING);
  put("film.json", FILM);
  const words = (...list) => list.map(([word, start, end]) => ({ word, start, end }));
  // the tool has "two." end too early and "four" begin too late, hears an "Um," and misses what is said at 6.0-6.4
  put("heard.json", { words: words(["One,", 1, 1.4], ["two.", 1.46, 1.7], ["Um,", 2.6, 3.1], ["four", 3.3, 3.6], ["six.", 6.46, 7]) });
  const r = run(python, "-B", "words.py", "heard.json", "--clip", "talk", "--tight");
  assert.equal(r.status, 0, r.stderr);
  const lines = JSON.parse(r.stdout), times = lines.map((l) => l.words.split("|").map((w) => w.split(" ").map((v) => Number(v) || v)));
  assert.deepEqual(times.map((l) => l.map((w) => w[0]).join(" ")), ["One, two.", "four", "six."]);
  assert.ok(Math.abs(times[0][1][2] - 1.9) < 0.05 && Math.abs(times[1][0][1] - 3.16) < 0.06, `the ends of the words are heard, not believed: ${r.stdout}`);
  assert.ok(lines[0].at === 0.3 && Math.abs(lines[1].at - 1.52) < 0.06 && lines[2].at - lines[1].at < 0.65, `one after the other: ${r.stdout}`);
  assert.match(r.stderr, /6\.0 s of speech become 2\.\d s: 1 fillers left out \(um\), 2 cuts/);
  assert.match(r.stderr, /is one of them a word\? (5\.99|6\.0\d)–6\.[34]\d after "four"/);
  put("script/en.json", lines);
  const said = py("timing.py");
  assert.match(said, /the picture jumps at 1\.4\d, 2\.0\d s/);
  assert.doesNotMatch(said, /in the middle of a sound/);
  // what is a filler in one language is a word in another; doubtful words are only shown
  put("heard.json", { words: words(["um", 1, 1.4], ["like", 1.46, 1.9], ["Three", 2.6, 3.1], ["four", 3.16, 3.6]) });
  assert.match(run(python, "-B", "words.py", "heard.json", "--clip", "talk", "--tight").stderr, /take these out of the lines too:\n +1\.46 \[like\] Three four/);
  put("film.json", { ...FILM, languages: ["de"] });
  assert.match(run(python, "-B", "words.py", "heard.json", "--clip", "talk", "--tight").stdout, /"words": "um 1\.00 1\.40\|like/);
});

test("the colours of a recording are put right, gently, and two takes can be made alike", (t) => {
  if (!ready) return t.skip("needs ffmpeg and ffprobe on PATH, and Python with numpy, scipy and pillow (set PYTHON)");
  const { dir, put, run, py } = film(t);
  mkdirSync(join(dir, "assets"), { recursive: true });
  py("-c", RECORDING);
  assert.equal(run("ffmpeg", "-v", "error", "-i", "assets/talk.mp4", "-vf", "format=gbrp,lutrgb=r=val*0.66:g=val*0.6:b=val*0.52", "-pix_fmt", "yuv420p", "-c:a", "copy", "assets/dark.mp4").status, 0);
  const clip = (file, more) => ({ file, from: 0, to: 2, ...more });
  put("film.json", { ...FILM, clips: { good: clip("talk.mp4"), dark: clip("dark.mp4"), better: clip("dark.mp4", { color: true }), alike: clip("dark.mp4", { color: { like: "good" } }) } });
  put("script/en.json", []);
  const out = py("clips.py");
  assert.match(out, /clip better: 60 pictures, .*; colours: .*less red \(-\d%\).*more blue \(\+\d%\), lighter/);
  assert.doesNotMatch(out, /clip (good|dark): .*colours/);
  // the wall, a corner of it that nothing passes: red, green, blue
  const wall = JSON.parse(py("-c", `import json, numpy as np
from PIL import Image
print(json.dumps({k: np.asarray(Image.open(f"build/clips/{k}/00030.jpg"))[:60, :60].reshape(-1, 3).mean(0).tolist() for k in ("good", "dark", "better", "alike")}))`));
  const cast = ([r, g, b]) => (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b);
  assert.ok(cast(wall.dark) > 0.15 && cast(wall.better) < 0.09, JSON.stringify(wall));
  assert.ok(wall.better[1] > wall.dark[1] * 1.1 && wall.better[1] < wall.good[1] * 1.1, `lighter, but not too much: ${JSON.stringify(wall)}`);
  assert.ok(cast(wall.alike) < 0.06 && Math.abs(wall.alike[1] - wall.good[1]) < 12, JSON.stringify(wall));
  assert.match(py("checks/recording.py", "assets/dark.mp4", "look.png"), /colours +less red .* would help: above as it is, below with "color": true: look-color\.png/);
  assert.ok(existsSync(join(dir, "look-color.png")));
});

test("a cut-out person whose recording ends inside the picture is reported, and the checks learn where the face is", (t) => {
  const { put, run } = film(t);
  put("film.json", { ...FILM, shapes: { tall: [1080, 1920] }, seconds: 4 });
  put("build/en/cues.json", { lines: [], marks: { start: 0.5 } });
  put("build/en/speech.json", { parts: [{ clip: "talk", from: 0, to: 4 }], frames: Array(120).fill([0, [[7, 1]]]) });
  put("build/en/heads.json", [{ x: 360, y: 500, size: 300, top: 300, sides: [0, 0.9] }]);
  put("build/clips/talk/clip.json", { w: 720, h: 1280, fps: 30, count: 9 });
  put("build/clips/talk/00007.jpg", "");
  put("build/cutout/talk/00007.webp", "");
  const scene = (o) => put("picture/film.js", `const F = require("./base"); exports.render = (x, t) => { F.person(x, t, ${o}); };`);
  const check = (...args) => { const r = run(process.execPath, "checks/parts.js", ...args); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  // at this size the recording is 720 px high below the face: with the face at 1100 it ends above the lower edge of the picture
  scene("{ x: 540, y: t < 2 ? 1500 : 1100, size: 230 }");
  assert.match(check("0.25"), /^person +2\.00–4\.00 s the lower edge of the recording is in the picture/m);
  assert.match(check("0.25"), /the right edge of the recording is in the picture/);
  scene("{ x: 540, y: 1100, size: 230, covered: true }");
  assert.equal(check("0.25"), "");
  scene("{ x: 540, y: 800, size: 600 }");
  assert.equal(check("0.25"), "", "large enough to leave the picture on every side");
  assert.deepEqual(JSON.parse(check("--faces", "1", "3")), [[540, 800, 600], [540, 800, 600]]);
  put("picture/film.js", "exports.render = () => {};");
  assert.deepEqual(JSON.parse(check("--faces", "1")), [null]);
});

test("captions show a few words at a time and light up the one that is spoken", () => {
  const require = createRequire(import.meta.url), at = require.resolve("../video/film/picture/lib/type.js"), say = require.resolve("../video/film/picture/lib/say.js"), canvas = "@napi-rs/canvas", drawn = [];
  const Module = require("node:module"), load = Module._load;
  const stub = { font: () => ({}), wrap: (words) => [words], wordsLine: (row) => ({ r: row.map((w, i) => ({ ...w, x: i * 10 })), W: row.length * 10 }), text: (x, s, X, y, f, col) => drawn.push([s, col]), rr() {} };
  Module._load = (name, ...rest) => (name === canvas ? { Path2D: class {} } : name === "./type" ? stub : load(name, ...rest));
  try {
    const K = require(say), x = { save() {}, translate() {}, scale() {}, restore() {}, fill() {} };
    const words = (list, t0) => list.map((w, i) => ({ w, a: t0 + i * 0.4, b: t0 + i * 0.4 + 0.35 }));
    const L = { b: { id: "b", clip: "talk", t: 5, words: words(["and", "that", "is", "how", "the", "rest", "goes."], 5) }, a: { id: "a", voice: "1", t: 1, words: words(["Look", "here,", "please."], 1) }, sign: { id: "sign", t: 1, words: words(["OPEN"], 1) } };
    const show = (t) => { drawn.length = 0; K.captions(x, t, L, { most: 4, col: "white", hl: "yellow" }); return drawn.map(([s, c]) => (c === "yellow" ? `[${s}]` : s)).join(" "); };
    assert.equal(show(0.5), "", "nothing before anybody speaks");
    assert.equal(show(1.1), "[Look] here,");
    assert.equal(show(1.5), "Look [here,]", "a comma ends a group, and a sign on a wall is no caption");
    assert.equal(show(1.9), "[please.]");
    assert.equal(show(3), "", "and nothing long after the last word");
    assert.equal(show(5.1), "[and] that is how", "seven words become four and three, so that none stands alone");
    assert.equal(show(6.7), "[the] rest goes.");
    assert.equal(K.captions.on, false);
  } finally {
    Module._load = load;
    delete require.cache[say];
    delete require.cache[at];
  }
});
