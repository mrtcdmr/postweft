// The tools of the director: light, depth, folding paper, hands, the film on paper, the film as it feels, and its first viewers
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const python = [process.env.PYTHON, "video/film/.venv/bin/python", "python3"].find((p) => p && spawnSync(p, ["-c", "import numpy, PIL"]).status === 0);
const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what ?? ""} ${a} should be ${b} (±${d})`);

// a film folder without anything installed; canvas is only there for what is looked at when a file is loaded
function folder(t, film = {}, plan = null) {
  const dir = mkdtempSync(join(tmpdir(), "postweft-directing-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const d of ["picture", "checks", "config.py", "make.py"]) cpSync(join("video/film", d), join(dir, d), { recursive: true });
  const all = { name: "secret-name", languages: ["en"], shapes: { tall: [1080, 1920] }, fps: 60, seconds: 12, fonts: {}, colors: { paper: "#ffffff" }, marks: { turn: 6 }, ...film };
  writeFileSync(join(dir, "film.json"), JSON.stringify(all));
  if (plan) writeFileSync(join(dir, "plan.json"), JSON.stringify(plan));
  const stub = join(dir, "node_modules/@napi-rs/canvas");
  cpSync("package.json", join(stub, "nothing.json"));
  writeFileSync(join(stub, "index.js"), "module.exports = { createCanvas: (width, height) => ({ width, height, getContext: () => ({}) }), Path2D: class {}, GlobalFonts: {}, loadImage() {} };");
  return dir;
}
const js = (dir, code) => {
  const r = spawnSync(process.execPath, ["-e", code], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").at(-1));
};
const py = (dir, ...a) => spawnSync(resolve(python).endsWith("python") && existsSync(python) ? resolve(python) : python, ["-B", ...a], { cwd: dir, encoding: "utf8" });

test("the hour of a film changes between its marks and names an hour it does not know", (t) => {
  const r = js(folder(t), `
    const { mood, HOURS } = require("./picture/lib/light.js"), at = (v) => (v === "turn" ? 6 : v), m = mood(at), list = [[0, "night"], ["turn", "morning"]];
    let wrong = ""; try { m(1, [[0, "breakfast"]]); } catch (e) { wrong = e.message; }
    console.log(JSON.stringify({ first: m(-1, list), start: m(0, list), mid: m(3, list), end: m(9, list), night: HOURS.night, morning: HOURS.morning, wrong }));`);
  assert.equal(r.start.power, r.night.power);
  assert.equal(r.first.power, r.night.power, "before the first hour it is already that hour");
  assert.equal(r.end.power, r.morning.power);
  const [lo, hi] = [r.night.power, r.morning.power].sort((a, b) => a - b);
  assert.ok(r.mid.power > lo && r.mid.power < hi, "in between it is in between");
  assert.match(r.wrong, /breakfast/);
  assert.match(r.wrong, /night.*morning/, "the message lists the hours there are");
});

test("the camera flies through its stations without shooting past them, and planes know how near they are", (t) => {
  const r = js(folder(t), `
    const { fly, seen, D } = require("./picture/lib/depth.js"), f = fly((v) => v), way = [{ at: 0, z: -1000 }, { at: 1, z: 0 }, { at: 2, z: 0 }, { at: 3, z: 900 }];
    const z = Array.from({ length: 31 }, (_, i) => f(i / 10, way).z), bad = (l) => { try { f(0, l); return ""; } catch (e) { return e.message; } };
    console.log(JSON.stringify({ z, own: seen(0, { x: 0, y: 0, z: -D }), far: seen(D, { x: 0, y: 0, z: -D }), behind: seen(0, { x: 0, y: 0, z: 10 }), sky: seen(Infinity, { z: 0 }), key: bad([{ at: 0, zoom: 2 }]), order: bad([{ at: 2, z: 0 }, { at: 1, z: 5 }]) }));`);
  near(r.z[0], -1000, 1e-6);
  near(r.z[10], 0, 1e-6);
  near(r.z[30], 900, 1e-6);
  for (let i = 1; i < r.z.length; i++) assert.ok(r.z[i] >= r.z[i - 1] - 1e-6, `never backwards (at ${i / 10} s)`);
  for (let i = 10; i <= 20; i++) near(r.z[i], 0, 1e-6, "stands between two equal stations");
  near(r.own.k, 1, 1e-6, "its own size at the usual distance");
  near(r.far.k, 0.5, 1e-6, "twice as far, half as large");
  assert.ok(!r.behind, "what lies behind the camera is not drawn");
  assert.equal(r.sky.k, 1);
  assert.match(r.key, /zoom/);
  assert.ok(r.order, "stations out of order are an error");
});

test("paper keeps its length however it is folded, and hands know their poses", (t) => {
  const r = js(folder(t), `
    const { bend, fold } = require("./picture/lib/fold.js"), { POSES, hand } = require("./picture/lib/hand.js");
    const long = (o) => { const p = bend(300, o, 60); return p.slice(1).reduce((s, q, i) => s + Math.hypot(q.p - p[i].p, q.z - p[i].z), 0); };
    const bad = (f) => { try { f(); return ""; } catch (e) { return e.message; } };
    const up = bend(300, { a: 90 }, 60).at(-1), flat = bend(300, { a: 0 }, 60).at(-1);
    console.log(JSON.stringify({ long: [{}, { a: 70 }, { a: 40, curl: 120 }, { a: 10, folds: [[0.5, 150]] }].map(long), up, flat, poses: Object.keys(POSES), hinge: bad(() => fold({}, {}, { x: 0, y: 0, w: 9, h: 9, hinge: "middle" })), pose: bad(() => hand({}, { x: 0, y: 0, pose: "wave" })) }));`);
  for (const l of r.long) near(l, 300, 0.5, "length");
  near(Math.abs(r.up.p), 0, 1e-6, "at 90 degrees it stands");
  near(Math.abs(r.up.z), 300, 1e-6);
  near(r.flat.p, 300, 1e-6);
  assert.match(r.hinge, /top, bottom, left or right/);
  assert.match(r.pose, /no pose "wave"; it has: .*pinch/);
  assert.ok(r.poses.length >= 7);
});

const SHOTS = [
  { at: 0, see: "A hand pushes a letter through the slot", by: "the hand", size: "medium", camera: "still", light: "night", force: 3, feel: "curiosity", sound: "paper" },
  { at: 3, see: "The letter lies in the dark, the hand is gone", by: "nothing moves", size: "macro", camera: "still", light: "night", force: 1, feel: "waiting", link: "but", keeps: "the letter" },
  { at: "turn", see: "A dog tears it open, the street falls out", by: "the dog", size: "wide", camera: "dives in", light: "morning", force: 5, feel: "wonder", link: "so", keeps: "the letter, in its teeth" },
  { at: 9, see: "One lamp of that street still burns on the mat", by: "the flame, in the draught", size: "close", camera: "still", light: "dusk", force: 2, feel: "it was real", link: "but", keeps: "a lamp of that street" },
];
const PLAN = { film: "A letter brings the street into the house.", question: "What is in it?", moment: "turn", risk: "The street must fit through a slot.", way: "one shot", own: "Only this post office still has a slot for letters.", proof: "turn", motion: "Paper: falls slowly, lies at once.", shots: SHOTS };

test("a plan that is a film gets no objection, a plan that is a list of effects gets them all", (t) => {
  if (!python) return t.skip("needs Python with numpy and Pillow (set PYTHON)");
  const good = folder(t, {}, PLAN);
  const a = py(good, "checks/plan.py", "plan.png");
  assert.equal(a.status, 0, a.stderr);
  assert.doesNotMatch(a.stdout, /<</);
  assert.ok(readFileSync(join(good, "plan.png")).length > 5000, "the storyboard is drawn");

  const dull = [0, 2, 4, "turn", 11].map((at, i) => ({ at, see: ["The logo appears", "Icons fade in", "Yazı belirir", "The card glows", "The logo"][i], by: i ? undefined : "easing", size: "medium", camera: i === 2 ? "zooms and pans" : "still", light: "night", force: 3, words: "one two three four five six seven" }));
  const b = py(folder(t, {}, { moment: "turn", shots: dull }), "checks/plan.py", "plan.png").stdout;
  for (const what of [/"film" is missing/, /"risk" is missing/, /"way" is missing.*case, one shot, joke/, /"own" is missing/, /"proof" is missing/, /"motion" is missing/, /shot 2, 3, 4, 5: what goes on from the shot before it/, /shot 1, 2, 3, 4, 5: nobody feels anything/, /neither "but" nor "so"/, /shot 1, 2, 3, 4, 5: who or what moves it/, /1 \(appears\), 2 \(fade in\), 3 \(belirir\), 4 \(glows\)/, /shots 1 and 2 are both medium/, /fewer than three distances/, /one light for the whole film/, /shot 3: one movement of the camera/, /more than one shot has force 3/, /no breath before the moment/, /the light does not notice the moment/, /35 words in 12 s/, /last shot is over/])
    assert.match(b, what);
  const wrong = structuredClone(PLAN);
  wrong.shots[1].size = "huge";
  assert.match(py(folder(t, {}, wrong), "checks/plan.py", "plan.png").stderr, /size of shot 2 is one of macro, close/);
  assert.match(py(folder(t), "checks/plan.py", "plan.png").stderr, /there is no plan\.json yet/);
});

test("the brief asks its questions, names what nobody could draw, and lets the one in the guide pass", (t) => {
  if (!python) return t.skip("needs Python with numpy and Pillow (set PYTHON)");
  const dir = folder(t, { title: { en: "Night bus" } }), file = join(dir, "brief.md"), run = () => py(dir, "checks/brief.py");
  assert.match(run().stdout, /has its questions now/);
  const empty = readFileSync(file, "utf8"), heads = [...empty.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  assert.match(empty, /^# Night bus/);
  assert.equal(heads.length, 9);
  assert.equal(run().stdout.match(/nothing is written here yet/g).length, 9, "its own questions are no answers");
  assert.equal(readFileSync(file, "utf8"), empty, "what is there is never written over");

  const quote = readFileSync("skill/postweft/references/directing-examples.md", "utf8").split("\n").filter((l) => l.startsWith("> **"));
  const good = quote.map((l) => l.match(/^> \*\*(.+?)\.\*\* (.+)$/).slice(1));
  assert.deepEqual(good.map(([h]) => h), heads, "the example answers the same questions in the same order");
  const write = (change = {}) => writeFileSync(file, "# x\n\n" + good.map(([h, b]) => `## ${h}\n\n${change[h] ?? b}\n`).join("\n"));
  write();
  const fine = run();
  assert.equal(fine.status, 0, fine.stderr);
  assert.doesNotMatch(fine.stdout, /<</);
  assert.match(fine.stdout, /wait for a yes/);

  write({ "The blow": "A stunning reveal.", "The wait": "Tension builds.", "What follows": "Maybe the camera goes up.", "The secret": "None, because the viewers know it all." });
  const bad = run().stdout;
  assert.match(bad, /The blow: "stunning" is praise/);
  assert.match(bad, /The wait: in seconds/);
  assert.match(bad, /What follows: "Maybe" is not decided/);
  assert.doesNotMatch(bad, /The secret:|wait for a yes/);
  writeFileSync(file, "# x\n\n## One\n\ntwo\n");
  assert.match(run().stderr, /1 sections instead of 9/);
});

test("a camera that always goes in and a film in which everything is strong are named", (t) => {
  if (!python) return t.skip("needs Python with numpy and Pillow (set PYTHON)");
  const run = (plan) => py(folder(t, {}, plan), "checks/plan.py", "plan.png");
  const loud = [0, 1, 4, "turn", 11].map((at, i) => ({ ...SHOTS[i % 4], at, camera: i < 4 ? "slow push in" : "still", force: i < 3 ? 4 : 5 }));
  const out = run({ ...PLAN, shots: loud }).stdout;
  assert.match(out, /the camera goes in 4 times in 5 shots/);
  assert.match(out, /5 of 5 shots want to be strong/);
  assert.match(run({ ...PLAN, way: "epic" }).stderr, /"way" is one of case, one shot, joke/);
});

test("the deal puts other cards on the table every time, until all have been there", (t) => {
  if (!python) return t.skip("needs Python with numpy and Pillow (set PYTHON)");
  const dir = folder(t), ways = [];
  for (let i = 0; i < 3; i++) {
    const r = py(dir, "checks/deal.py");
    assert.equal(r.status, 0, r.stderr);
    const now = [...r.stdout.matchAll(/way of telling +([a-z ]+):/g)].map((m) => m[1]);
    assert.equal(now.length, 3);
    ways.push(...now);
  }
  assert.equal(new Set(ways).size, 9, "nine ways of telling in three deals, none of them twice");
});

test("a plan in which every shot is equally long is a metronome", (t) => {
  if (!python) return t.skip("needs Python with numpy and Pillow (set PYTHON)");
  const even = [0, 2, 4, "turn", 8].map((at, i) => ({ ...SHOTS[i % 4], at }));
  assert.match(py(folder(t, {}, { ...PLAN, shots: even }), "checks/plan.py", "plan.png").stdout, /every shot takes about 2\.0 s/);
  assert.match(py(folder(t, {}, { ...PLAN, proof: 20 }), "checks/plan.py", "plan.png").stdout, /proof lies outside the film/);
});

// two films of six seconds, made by ffmpeg. The poster: one dark ground, a card that jumps in, then only the camera moves on it.
// The other one: another place after the turn, and something that never stops living in it
const ffmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
function clip(file, dull) {
  const tone = dull ? "0.2*sin(2*PI*300*t)" : "0.5*sin(2*PI*300*t)*gt(t\\,3)+0.02*sin(2*PI*200*t)*lt(t\\,2.6)";
  const dark = "color=0x101828:s=216x384:r=20:d=6", card = "testsrc2=s=140x180:r=20:d=6,trim=end_frame=1,loop=-1:1,setpts=N/20/TB";
  const graph = dull
    ? `${dark}[a];${card}[b];[a][b]overlay=38:100:enable='gte(t,2)':shortest=1,scale=w='216*(1+t/90)':h=-2:eval=frame,crop=216:384`
    : `testsrc2=s=216x384:r=20:d=3,eq=brightness=-0.3[a];color=0xF0C090:s=216x384:r=20:d=3[g];testsrc2=s=150x220:r=20:d=3,negate[m];[g][m]overlay='30+30*sin(9*t)':'80+60*cos(7*t)':shortest=1,trim=0:1.7[v1];color=0xF0C090:s=216x384:r=20:d=1.3[v2];[a]format=yuv420p[a1];[v1]format=yuv420p[b1];[v2]drawbox=60:140:96:96:black:fill,format=yuv420p[c1];[a1][b1][c1]concat=n=3`;
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-filter_complex", graph, "-f", "lavfi", "-i", `aevalsrc='${tone}':s=8000:d=6`, "-t", "6", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", file], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}

test("a jump that no shot of the plan announced is named, a planned cut is not", (t) => {
  if (!python || !ffmpeg) return t.skip("needs ffmpeg and Python with numpy and Pillow (set PYTHON)");
  const plan = (shots) => ({ ...PLAN, shots }), dir = folder(t, { seconds: 6, marks: { turn: 2 } }, plan([{ at: 0 }, { at: "turn" }]));
  // a cut at 2 s, and a square that is somewhere else from 4 s on
  const graph = "color=0x202020:s=216x384:r=30:d=2[a];color=0xE0D0B0:s=216x384:r=30:d=4,drawbox=10:20:150:150:black:fill:enable='lt(t,2)',drawbox=50:210:150:150:black:fill:enable='gte(t,2)'[b];[a][b]concat=n=2";
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-filter_complex", graph, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", join(dir, "a.mp4")], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const cuts = () => py(dir, "checks/cuts.py", "a.mp4", "cuts.png").stdout;
  assert.match(cuts(), /cuts +2: 2\.0 4\.0\n +<< 4\.00 s: no shot of plan\.json begins here/);
  writeFileSync(join(dir, "plan.json"), JSON.stringify(plan([{ at: 0 }, { at: "turn", cuts: ["turn+2"] }])));
  assert.doesNotMatch(cuts(), /<</, "a cut inside a shot can be announced too");
  rmSync(join(dir, "plan.json"));
  assert.doesNotMatch(cuts(), /<</, "without a plan nobody can know");
});

test("every blow is shown near: the place where something happens, not where the camera moves", (t) => {
  if (!python || !ffmpeg) return t.skip("needs ffmpeg and Python with numpy and Pillow (set PYTHON)");
  const dir = folder(t, { seconds: 4, marks: { press: 1, cut: 3 }, sync: ["press", "cut"] });
  // a button at the bottom right turns red at 1 s; everything is new at 3 s
  const graph = "color=0xE0D0B0:s=432x768:r=30:d=3,drawbox=40:60:200:90:0x404040:fill,drawbox=270:570:120:70:0x2050C0:fill:enable='lt(t,1)',drawbox=270:570:120:70:0xE02020:fill:enable='gte(t,1)'[a];color=0x101010:s=432x768:r=30:d=1[b];[a][b]concat=n=2";
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-filter_complex", graph, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", join(dir, "a.mp4")], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const r = py(dir, "checks/blows.py", "a.mp4", "blows.png");
  assert.equal(r.status, 0, r.stderr);
  const red = "import sys; from PIL import Image; import numpy as np; im = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(int); w = im.shape[1] - 4 * 264; f = lambda i: im[30:260, w + 4 + i * 264 : w + 264 + i * 264]; print(im.shape[0], *[int(100 * ((f(i)[..., 0] > 200) & (f(i)[..., 1] < 80)).mean()) for i in range(4)])";
  const [high, ...share] = spawnSync(python, ["-c", red, join(dir, "blows.png")], { encoding: "utf8" }).stdout.trim().split(" ").map(Number);
  assert.equal(high, 260, "one row: a mark that is a cut is on the sheet of the cuts");
  assert.ok(share[0] === 0 && share[1] === 0 && share[2] > 10 && share[3] > 10, `red before, at and after the blow: ${share}`);
  writeFileSync(join(dir, "film.json"), JSON.stringify({ ...JSON.parse(readFileSync(join(dir, "film.json"), "utf8")), sync: [] }));
  assert.equal(py(dir, "checks/blows.py", "a.mp4", "blows.png").status, 0);
  assert.ok(!existsSync(join(dir, "blows.png")), "an old sheet does not stay");
});

test("places say where to look at a blow, and then even a cut is shown", (t) => {
  if (!python || !ffmpeg) return t.skip("needs ffmpeg and Python with numpy and Pillow (set PYTHON)");
  const film = { seconds: 2, marks: { tap: 1 }, sync: ["tap"] }, dir = folder(t, film);
  // a large sign appears at the top; the small touch is at the bottom left, in a clip half as large as the film
  const graph = "color=0xE0D0B0:s=540x960:r=30:d=2,drawbox=300:60:200:200:0x2050C0:fill:enable='gte(t,1)',drawbox=90:790:40:40:0xE02020:fill:enable='gte(t,1)'";
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-filter_complex", graph, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", join(dir, "a.mp4")], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const count = "import sys; from PIL import Image; import numpy as np; im = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(int); w = im.shape[1] - 4 * 264; p = im[:, w + 4 + 528 : w + 264 + 528]; print(im.shape[0], *[int(1000 * ((q[30:, :, 0] > 200) & (q[30:, :, 1] < 80)).mean()) for q in (p[:260], p[-260:])])";
  const look = (places) => {
    writeFileSync(join(dir, "film.json"), JSON.stringify({ ...JSON.parse(readFileSync(join(dir, "film.json"), "utf8")), places }));
    const r = py(dir, "checks/blows.py", "a.mp4", "blows.png");
    assert.equal(r.status, 0, r.stderr);
    return [r.stdout, ...spawnSync(python, ["-c", count, join(dir, "blows.png")], { encoding: "utf8" }).stdout.trim().split(" ").map(Number)];
  };
  assert.deepEqual(look({}).slice(1), [260, 0, 0], "without help it looks at the sign");
  assert.ok(look({ tap: [220, 1620] })[2] > 10, "the touch, in pixels of the film");
  assert.ok(look({ tap: { tall: [220, 1620], wide: [1, 1] } })[2] > 10, "one place for each shape");
  const [said, high, sign, touch] = look({ tap: [[800, 320], [220, 1620]], tab: [1, 1] });
  assert.ok(high === 528 && sign === 0 && touch > 10, `two rows: ${high} ${sign} ${touch}`);
  assert.match(said, /places: tab is not in "sync"/);
});

test("in a draft a button that goes down is no cut, another place is one", (t) => {
  if (!python || !ffmpeg) return t.skip("needs ffmpeg and Python with numpy and Pillow (set PYTHON)");
  const dir = folder(t, { seconds: 3, marks: {} });
  const graph = "color=0xE0D0B0:s=270x480:r=10:d=2,drawbox=40:200:190:60:0x202020:fill:enable='lt(t,1)',drawbox=40:225:190:60:0x202020:fill:enable='gte(t,1)'[a];color=0x203060:s=270x480:r=10:d=1[b];[a][b]concat=n=2";
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-filter_complex", graph, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", join(dir, "a.mp4")], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const cuts = () => py(dir, "checks/cuts.py", "a.mp4", "cuts.png").stdout;
  assert.match(cuts(), /cuts +1: 2\.0/);
  writeFileSync(join(dir, "plan.json"), JSON.stringify({ ...PLAN, shots: [{ at: 0 }, { at: 1 }, { at: 2 }] }));
  assert.match(cuts(), /cuts +2: 1\.0 2\.0/, "unless the plan says that a shot begins there");
});

test("the check sees what a director sees: one light, a poster instead of a moment, no breath", (t) => {
  if (!python || !ffmpeg) return t.skip("needs ffmpeg and Python with numpy and Pillow (set PYTHON)");
  const dir = folder(t, { seconds: 6, marks: { turn: 2 } });
  clip(join(dir, "dull.mp4"), true);
  const dull = py(dir, "checks/direct.py", "dull.mp4", "dull.png");
  assert.equal(dull.status, 0, dull.stderr);
  for (const what of [/first picture .*<< begin in the middle/, /ground and light .*100 %.*<</, /after the moment .*<< .*poster/, /breath before it .*<< no contrast/]) assert.match(dull.stdout, what);
  assert.ok(existsSync(join(dir, "dull.png")));

  const alive = folder(t, { seconds: 6, marks: { turn: 3 } });
  clip(join(alive, "alive.mp4"), false);
  const good = py(alive, "checks/direct.py", "alive.mp4", "alive.png");
  assert.equal(good.status, 0, good.stderr);
  assert.doesNotMatch(good.stdout, /<</, good.stdout);
  const unnamed = folder(t, { seconds: 6, marks: {} });
  cpSync(join(alive, "alive.mp4"), join(unnamed, "a.mp4"));
  assert.match(py(unnamed, "checks/direct.py", "a.mp4", "a.png").stdout, /moment +not named/);
});

test("the first viewers get pictures and questions, and nothing that gives the idea away", (t) => {
  if (!python || !ffmpeg) return t.skip("needs ffmpeg and Python with numpy and Pillow (set PYTHON)");
  const dir = folder(t, { seconds: 6 }, PLAN);
  clip(join(dir, "secret-name.mp4"), false);
  const box = mkdtempSync(join(dir, "box-"));
  const r = py(dir, "checks/viewers.py", "secret-name.mp4", box);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readdirSync(box), ["pictures-01.png", "pictures-02.png", "questions.md"]);
  const text = readFileSync(join(box, "questions.md"), "utf8");
  assert.match(text, /^7\. /m);
  for (const secret of ["secret-name", "letter", "street", "turn"]) assert.ok(!text.includes(secret), secret);
});

test("the example is a whole film: its plan holds, and it draws with the real tools", (t) => {
  const dir = folder(t);
  cpSync("video/film/example", dir, { recursive: true });
  const film = JSON.parse(readFileSync(join(dir, "film.json"), "utf8")), plan = JSON.parse(readFileSync(join(dir, "plan.json"), "utf8"));
  assert.ok(film.marks[plan.moment], "the moment is a mark of the film");
  for (const f of ["light", "hand", "fold", "depth", "fly", "mood"]) assert.match(readFileSync(join(dir, "picture/scenes/morning.js"), "utf8"), new RegExp(`F\\.${f}\\(`));
  if (python) assert.equal(py(dir, "checks/plan.py", "plan.png").status, 0);
  const home = ["node_modules", "video/film/node_modules"].find((m) => ["@napi-rs/canvas", "opentype.js", "@expo-google-fonts/fraunces"].every((p) => existsSync(join(m, p))));
  if (!home || !python) return; // drawing it needs what "make.py setup" installs
  for (const f of ["timing.py", "speech.py", "clips.py", "color.py"]) cpSync(join("video/film", f), join(dir, f));
  const time = spawnSync(python, ["-B", "timing.py"], { cwd: dir, encoding: "utf8", env: { ...process.env, FILM_SHAPE: "tall" } });
  assert.equal(time.status, 0, time.stderr);
  rmSync(join(dir, "node_modules"), { recursive: true });
  symlinkSync(resolve(home), join(dir, "node_modules"));
  const r = spawnSync(process.execPath, ["picture/still.js", "a.png", "0.4", "5", "11", "--width=108"], { cwd: dir, encoding: "utf8", env: { ...process.env, FILM_SHAPE: "tall" } });
  assert.equal(r.status, 0, r.stderr);
});

test("the film of the orchestra: its ball lands on the beat, and there is a note for every hit", (t) => {
  const from = "video/film/example-orchestra/", world = readFileSync(from + "picture/scenes/world.js", "utf8"), music = readFileSync(from + "sound/music.py", "utf8");
  const hits = [...world.slice(world.indexOf("const HITS"), world.indexOf("const HOP")).matchAll(/\[([\d.]+), (\d+), (\d+), "(\w+)"\]/g)].map(([, s, x, y, what]) => ({ s: +s, x: +x, y: +y, what }));
  assert.ok(hits.length > 10);
  for (const h of hits) assert.equal((h.s * 4) % 1, 0, `${h.s} s is on the beat`);
  assert.equal(music.match(/TUNE = "([^"]+)"/)[1].split(" ").length, hits.length - 1, "a note for every hit but the last string, which is silence");
  const dir = folder(t), r = js(dir, `
    const { bounce } = require("./picture/lib/physics.js"), H = ${JSON.stringify(hits)}, ball = bounce("ball", [[0.25, 300, 700], ...H.map((h) => [h.s, h.x, h.y, h.what])], { r: 34, gravity: 5200 });
    console.log(JSON.stringify(H.map((h, i) => ({ miss: Math.hypot(ball(h.s).x - h.x, ball(h.s).y - h.y), side: Math.hypot(ball.stands[i].x - h.x, ball.stands[i].y - h.y) }))));`);
  for (const h of r) { near(h.miss, 0, 0.01, "the ball is there in time"); near(h.side, 34, 0.01, "what it strikes touches its skin"); }
  for (const m of ["ball", "string", "bar", "finger"]) assert.ok(existsSync(`video/film/picture/models/${m}.js`));
  cpSync(from, dir, { recursive: true });
  if (!python) return;
  const plan = py(dir, "checks/plan.py", "plan.png");
  assert.equal(plan.status, 0, plan.stderr);
  assert.doesNotMatch(plan.stdout, /<</, plan.stdout);
});
