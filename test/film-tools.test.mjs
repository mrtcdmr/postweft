// The tools a film can add: ready-made transitions, things with depth, falling things, Lottie animations, a recorded orchestra,
// and its live preview. Only the browser is real here; canvas, physics engine and recordings are small stand-ins, so nothing
// is installed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

const require = createRequire(import.meta.url);
const CANVAS = `
  class Context {
    constructor(c) { this.canvas = c; this.globalAlpha = 1; this.x = this.y = 0; this.stack = []; }
    save() { this.stack.push([this.x, this.y]); } restore() { [this.x, this.y] = this.stack.pop(); }
    translate(x, y) { this.x += x; this.y += y; } setTransform() { this.x = this.y = 0; } setLineDash() {} clearRect() {}
    getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: this.x, f: this.y }; }
    getImageData(x, y, w, h) { return { data: this.canvas.px.slice() }; }
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; } putImageData(i) { this.canvas.px.set(i.data.subarray(0, this.canvas.px.length)); }
    put(X, Y, w, h, color) { const c = this.canvas; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [a, b] = [X + x + this.x, Y + y + this.y]; if (a >= 0 && b >= 0 && a < c.width && b < c.height) c.px.set(color(x, y), (b * c.width + a) * 4); } }
    fillRect(x, y, w, h) { const v = parseInt(this.fillStyle.slice(1), 16); this.put(x, y, w, h, () => [v >> 16, (v >> 8) & 255, v & 255, 255]); }
    drawImage(c, x, y) { this.put(x, y, c.width, c.height, (a, b) => c.px.subarray((b * c.width + a) * 4, (b * c.width + a) * 4 + 4)); }
  }
  class Canvas { constructor(w, h) { Object.assign(this, { width: w, height: h, px: new Uint8ClampedArray(w * h * 4) }); this.x = new Context(this); } getContext() { return this.x; } toBuffer(type) { return Buffer.from([type.length, ...this.px.subarray(0, 3)]); } }
  class LottieAnimation {
    static loadFromData(d) { const a = new LottieAnimation(); Object.assign(a, { data: JSON.parse(d), frames: 60, duration: 2, width: 200, height: 100 }); (global.lotties ||= []).push(a); return a; }
    seekFrame(f) { this.at = f; } render(x, to) { (global.shown ||= []).push([this.at, to.width, to.height]); }
  }
  module.exports = { GlobalFonts: {}, Path2D: class {}, loadImage() {}, createCanvas: (w, h) => new Canvas(w, h), LottieAnimation, ImageData: class { constructor(data) { this.data = data; } } };`;
// falls straight down, lands on the ground, comes back with half the speed
const ENGINE = `
  const chain = (o) => new Proxy(o, { get: (_, k) => (k in o ? o[k] : (...v) => { o.set[k] = v; return chain(o); }) });
  class World {
    constructor(g) { this.g = g.y; this.all = []; this.ground = 1e9; } free() {}
    createRigidBody(d) { const [s, fixed] = [d.set, d.fixed], b = { fixed, on: true, x: s.setTranslation[0], y: s.setTranslation[1], v: s.setLinvel?.[1] || 0, h: 0,
      translation: () => ({ x: b.x, y: b.y }), linvel: () => ({ x: 0, y: b.v }), angvel: () => 0, rotation: () => 0, setLinvel: (q) => (b.v = q.y), setEnabled: (q) => (b.on = q), isEnabled: () => b.on }; this.all.push(b); return b; }
    createCollider(c, b) { if (b.fixed) this.ground = b.y - c.h; else b.h = c.h; }
    step() { for (const b of this.all) if (!b.fixed && b.on) { b.v += this.g * this.timestep; b.y += b.v * this.timestep; if (b.y + b.h > this.ground && b.v > 0) { b.y = this.ground - b.h; b.v = b.v < 1 ? 0 : -b.v / 2; } } }
  }
  module.exports = { init: async () => {}, World, RigidBodyDesc: { fixed: () => chain({ set: {}, fixed: true }), dynamic: () => chain({ set: {}, fixed: false }) }, ColliderDesc: { ball: (h) => chain({ set: {}, h }), cuboid: (w, h) => chain({ set: {}, h }) } };`;

function kit(t, files = {}, film = {}) {
  const dir = mkdtempSync(join(tmpdir(), "postweft-tools-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), typeof text === "string" ? text : JSON.stringify(text)); };
  for (const d of ["picture", "sound", "config.py"]) cpSync(join("video/film", d), join(dir, d), { recursive: true });
  put("node_modules/opentype.js/index.js", "");
  put("node_modules/@napi-rs/canvas/index.js", CANVAS);
  put("node_modules/@dimforge/rapier2d-deterministic-compat/index.js", ENGINE);
  put("film.json", { name: "try", languages: ["en"], shapes: { tall: [108, 192], wide: [192, 108] }, fps: 60, seconds: 6, fonts: {}, colors: { paper: "#ffffff" }, marks: { drop: 1 }, ...film });
  put("build/en/cues.json", { lines: [], marks: { drop: 1 } });
  for (const [f, text] of Object.entries(files)) put(f, text);
  return { dir, put, js: (code, env = {}) => { const r = spawnSync(process.execPath, ["-e", code], { cwd: dir, encoding: "utf8", env: { ...process.env, ...env } }); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout.trim().split("\n").at(-1)); } };
}
const failing = (code) => `(() => { try { ${code}; return ""; } catch (e) { return e.message; } })()`;

test("a transition turns one picture into the other in the browser, without loss, the right way up, the same in every process", async (t) => {
  let browser = process.env.FILM_BROWSER || "";
  try { browser ||= require("playwright").chromium.executablePath(); } catch {}
  if (!existsSync(browser)) return t.skip("needs the browser of Playwright: npx playwright install chromium");
  const { dir } = kit(t, {
    "picture/transitions/Wipe.glsl": "uniform float edge; // = 0.0\nuniform vec4 tint; // = vec4(0.0, 0.0, 0.0, 0.0)\nvec4 transition(vec2 uv) { return uv.x < progress + edge ? getToColor(uv) + tint : getFromColor(uv); }",
    "picture/transitions/Broken.glsl": "vec4 transition(vec2 uv) { return nothing; }",
    "run.js": `
      const F = require("./picture/base"), a = F.createCanvas(108, 192), b = F.createCanvas(108, 192), c = F.createCanvas(108, 192), x = c.getContext("2d"), at = (X, Y) => [...c.px.subarray((Y * 108 + X) * 4, (Y * 108 + X) * 4 + 3)].join();
      const y = a.getContext("2d"), z = b.getContext("2d"); y.fillStyle = "#c81e3c"; y.fillRect(0, 0, 108, 96); y.fillStyle = "#1ec83d"; y.fillRect(0, 96, 108, 96); z.fillStyle = "#07090b"; z.fillRect(0, 0, 108, 192);
      const out = {};
      F.transition(x, "Wipe", a, b, 0.5); out.half = [at(10, 10), at(100, 10), at(100, 180), at(53, 100), at(54, 100)];
      F.transition(x, "Wipe", a, b, 0.5, { edge: -0.25, tint: "#ff0000" }); out.set = [at(10, 10), at(40, 10)];
      F.transition(x, "Wipe", a, b, 0); out.first = at(10, 10); F.transition(x, "Wipe", a, b, 1); out.last = at(100, 180);
      out.wrong = [${failing('F.transition(x, "Broken", a, b, 0.5)')}, ${failing('F.transition(x, "Wipe", a, b, 0.5, { edges: 1 })')}, ${failing('F.transition(x, "Whipe", a, b, 0.5)')}];
      F.transition(x, "Wipe", a, b, 0.5); out.after = at(100, 10);
      console.log(JSON.stringify(out));`,
  });
  mkdirSync(join(dir, "node_modules"), { recursive: true });
  for (const p of ["playwright", "playwright-core"]) symlinkSync(join(dirname(require.resolve("playwright/package.json")), "..", p), join(dir, "node_modules", p), "dir");
  const run = () => new Promise((ok) => { const p = spawn(process.execPath, ["run.js"], { cwd: dir }); let out = "", err = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d)); p.on("close", (code) => ok({ code, out, err })); });
  const [one, two] = await Promise.all([run(), run()]);
  assert.equal(one.code, 0, one.err);
  assert.equal(one.out, two.out);
  const r = JSON.parse(one.out);
  assert.deepEqual(r.half, ["7,9,11", "200,30,60", "30,200,61", "7,9,11", "30,200,61"], "left the new picture, right the old one, its top on top");
  assert.deepEqual(r.set, ["255,9,11", "200,30,60"], "settings arrive, colours too");
  assert.deepEqual([r.first, r.last], ["200,30,60", "7,9,11"]);
  assert.match(r.wrong[0], /the transition Broken does not compile: .*nothing/s);
  assert.match(r.wrong[1], /Wipe has no "edges"; it has: edge, tint/);
  assert.match(r.wrong[2], /no Whipe\.glsl; for the ready ones run: python3 make\.py add transitions/);
  assert.equal(r.after, "200,30,60", "a mistake does not stop what comes after it");
});

test("a scene can come in through a transition, which ends on the picture that then goes on", (t) => {
  const { js } = kit(t, { "picture/transitions/Cut.glsl": "vec4 transition(vec2 uv) { return getToColor(uv); }" });
  const r = js(`
    const F = require("./picture/base"), c = F.createCanvas(108, 192), x = c.getContext("2d"), at = () => [...c.px.subarray(0, 3)].join(), out = [], said = [];
    console.error = (m) => said.push(m); F.gpu.off = true;
    const paint = (col, w) => (y, t, u) => { y.fillStyle = col; y.fillRect(0, 0, w, 9); if (col === "#0000ff") out.push(+u.toFixed(3)); };
    const scenes = [{ from: 0, to: 2.6, draw: paint("#ff0000", 108) }, { from: 2, to: 4, draw: paint("#0000ff", 50), through: "Cut", over: 0.5 }, { from: 4, to: 6, draw: paint("#00ff00", 9), through: "Cut", over: 0.5 }];
    const seen = [1, 2.1, 2.4, 2.5, 3].map((t) => { x.fillStyle = "#ffffff"; x.fillRect(0, 0, 108, 192); F.play(x, t, scenes); return [at(), F.play.changing, [...c.px.subarray(80 * 4, 80 * 4 + 3)].join()]; });
    console.log(JSON.stringify({ seen, out, said }));`);
  assert.deepEqual(r.seen, [["255,0,0", false, "255,0,0"], ["255,0,0", true, "255,0,0"], ["0,0,255", true, "255,0,0"], ["0,0,255", false, "255,0,0"], ["0,0,255", false, "255,255,255"]]);
  assert.deepEqual(r.out, [0.05, 0.2, 0.25, 0.5], "a scene counts its own time from its beginning");
  assert.equal(r.said.length, 1);
  assert.match(r.said[0], /the scene at 4\.00 s comes in through Cut, but the one before it is over by then: let it run until 4\.50 s/);
});

test("what falls is looked up by time, and every hit reaches the sound: second, strength, place", (t) => {
  const { dir, js, put } = kit(t, { "picture/film.js": `
    const F = require("./base");
    const drop = { still: [{ x: 50, y: 1150, w: 900, h: 100 }], gravity: 2000, seconds: 3 }, x = F.SHAPE === "wide" ? 100 : 27;
    const ball = F.physics("ball", { ...drop, from: "drop", move: [{ x, y: 100, r: 50, id: "big" }, { x: 700, y: 100, r: 50, after: 0.5 }] });
    const back = F.physics("back", { ...drop, from: 0, back: true, move: [{ x: 9, y: 100, r: 50 }] });
    module.exports = { ball, back, render() {} };` });
  const r = js(`
    const F = require("./picture/base"), { ball, back } = require("./picture/film");
    const early = ${failing("ball(1)")};
    F.load().then(() => console.log(JSON.stringify({ early, a: ball(0.2), b: ball(1.25), c: ball(1.75), d: ball(1.754)[0].y, end: ball(99)[0].y, hits: ball.hits, back: [back(0)[0].y, back(3)[0].y, back(2.5)[0].y],
      wrong: [${failing('F.physics("ball", {})')}] })));`);
  assert.match(r.early, /physics "ball": set it up at the top of the scene file/);
  assert.deepEqual(r.a.map((b) => [b.y, b.id, b.r, b.i]), [[100, "big", 50, 0]], "nothing moves before its time, and what comes later is not there yet");
  assert.ok(Math.abs(r.b[0].y - 162.5) < 5, "a quarter of a second of falling");
  assert.deepEqual([r.b.length, r.c.length], [1, 2]);
  assert.ok(r.d > r.c[0].y && r.d - r.c[0].y < 1500 * 0.0084, "between two steps it is in between");
  assert.ok(Math.abs(r.end - 1050) < 1, "in the end it lies on the ground");
  assert.ok(Math.abs(r.hits[0].t - 1.975) < 0.02 && r.hits[0].force === 1 && r.hits[0].id === "big", "falls 950 pixels in 0.975 s");
  assert.ok(r.hits.some((h) => h.i === 1 && Math.abs(h.t - 2.475) < 0.02), "the second one half a second later");
  assert.ok(r.hits.filter((h) => h.i === 0).every((h, i, a) => !i || h.force < a[i - 1].force), "each bounce is softer");
  assert.ok(Math.abs(r.back[0] - 1050) < 1 && Math.abs(r.back[1] - 100) < 1 && Math.abs(r.back[2] - 350) < 6, "backwards: complete at the end");
  assert.match(r.wrong[0], /physics: "ball" is there twice/);

  const hits = (...a) => { const q = spawnSync(process.execPath, ["picture/hits.js", ...a.slice(1)], { cwd: dir, encoding: "utf8", env: { ...process.env, FILM_SHAPE: a[0] } }); assert.equal(q.status, 0, q.stderr); return q.stdout; };
  assert.match(hits("tall"), /ball: \d+ hits from 1\.9\d+ to/);
  const file = JSON.parse(readFileSync(join(dir, "build/en/hits.json"), "utf8"));
  assert.deepEqual([file.ball[0].pan, file.ball.find((h) => h.i === 1).pan], [-0.5, 1]);
  assert.equal(hits("wide", "--check"), "", "the same moments, only somewhere else in the picture");
  put("build/en/hits.json", { ...file, ball: file.ball.map((h) => ({ ...h, t: h.t + 0.2 })) });
  assert.match(hits("wide", "--check"), /<< ball: here something lands at 1\.9\d, 2\.4\d.* s, in the sound it does not/);
  put("build/en/hits.json", file);
  const python = [process.env.PYTHON, ".venv/bin/python", "video/film/.venv/bin/python", "python3"].find((p) => p && spawnSync(p, ["-c", "import numpy, scipy"]).status === 0);
  if (!python) return;
  const py = spawnSync(existsSync(python) ? join(process.cwd(), python) : python, ["-B", "-c", "from dsp import *\nh = hits('ball')\nprint(round(h[0].t, 1), round(h[0].db, 1), h[0].pan, h[0].id, h[1].db < -1)\nhits('stone')"], { cwd: join(dir, "sound"), encoding: "utf8", env: { ...process.env, FILM_LANG: "en" } });
  assert.match(py.stdout, /^2\.0 0\.0 -0\.5 big (True|False)/, py.stderr);
  assert.match(py.stderr, /no scene has an F\.physics or F\.bounce with the name 'stone'; there are: ball, back/);
});

test("a ball that lands on the beat: it is there in time, and what it hits stands the way that sends it on", (t) => {
  const { dir, js, put } = kit(t, { "picture/film.js": `
    const F = require("./base");
    const ball = F.bounce("ball", [[0.5, 20, 10], ["drop", 60, 90, "string"], ["drop+0.5", 10, 130, "bar"], [2, 80, 150]], { r: 10, gravity: 800 });
    module.exports = { ball, render() {} };` });
  const r = js(`
    const F = require("./picture/base"), { ball } = require("./picture/film"), e = 1e-4;
    const speed = (t) => { const [a, b] = [ball(t - e), ball(t + e)]; return [(b.x - a.x) / 2 / e, (b.y - a.y) / 2 / e]; };
    const kick = ball.stands.slice(0, 2).map((s) => { const [a, b] = [speed(s.t - 2 * e), speed(s.t + 2 * e)]; return [b[0] - a[0], b[1] - a[1]]; });
    F.load().then(() => console.log(JSON.stringify({ kick, stands: ball.stands, there: [0.5, 1, 1.5, 2, 9].map((t) => { const b = ball(t); return [b.x, b.y, b.n]; }), before: ball(0.2),
      fall: speed(1.4)[1] - speed(1.1)[1], since: ball(1.75).since, end: ball(9).turn - ball(2).turn,
      wrong: [${failing('F.bounce("ball", [[0, 1, 1], [1, 2, 2]])')}, ${failing('F.bounce("late", [[1, 0, 0], [1, 5, 5]])')}, ${failing('F.bounce("one", [[1, 0, 0]])')}] })));`);
  assert.deepEqual(r.there.map((p) => p.map((v) => Math.round(v * 100) / 100)), [[20, 10, 0], [60, 90, 1], [10, 130, 2], [80, 150, 3], [80, 150, 3]], "exactly there when the beat falls, and it stays where it ends");
  assert.ok(Math.abs(r.fall - 240) < 1, "in between it falls as everything falls: 0.3 s of 800");
  assert.ok(Math.abs(r.since - 0.25) < 1e-9 && r.end === 0);
  r.stands.slice(0, 2).forEach((s, i) => {
    const [x, y] = r.kick[i], l = Math.hypot(x, y);
    assert.ok(Math.abs(Math.cos(s.turn) * x + Math.sin(s.turn) * y) < l * 0.01, "the push comes straight out of what it hits");
    assert.ok(y < 0 && Math.abs(Math.hypot(s.x - r.there[i + 1][0], s.y - r.there[i + 1][1]) - 10) < 1e-6 && s.y > r.there[i + 1][1], "which is one radius away, under the ball");
  });
  assert.deepEqual(r.stands.map((s) => [s.n, s.t, s.id || ""]), [[1, 1, "string"], [2, 1.5, "bar"], [3, 2, ""]]);
  assert.equal(Math.max(...r.stands.map((s) => s.force)), 1);
  assert.match(r.wrong.join("\n"), /"ball" is there twice[^]*"late": point 1 \(1 s\) is not later[^]*"one" needs at least two points/);

  const q = spawnSync(process.execPath, ["picture/hits.js"], { cwd: dir, encoding: "utf8", env: { ...process.env, FILM_SHAPE: "tall" } });
  assert.match(q.stdout, /ball: 3 hits from 1 to 2 s/, q.stderr);
  const [a, b] = JSON.parse(readFileSync(join(dir, "build/en/hits.json"), "utf8")).ball;
  assert.deepEqual([a.t, a.id, a.i, b.t, b.id, b.i], [1, "string", 1, 1.5, "bar", 2]);
  assert.ok(a.y > 90 && a.y <= 100 && a.x > 50 && a.x < 70, "the score hears where it was");
});

test("a Lottie animation keeps its tempo, takes the colours of the film and says which ones it has", (t) => {
  const still = (k) => ({ a: 0, k });
  const { js } = kit(t, { "assets/done.lottie": "PK", "assets/note.json": { hello: 1 }, "assets/done.json": { layers: [{ ty: 1, sc: "#102030" }, { shapes: [{ ty: "gr", it: [
    { ty: "fl", c: still([1, 0, 0, 1]) }, { ty: "st", c: { a: 1, k: [{ t: 0, s: [1, 0, 0, 1] }, { t: 9, s: [0, 0, 1, 1] }] } }, { ty: "gf", g: { p: 2, k: still([0, 1, 0, 0, 1, 0, 1, 0]) } }] }] }] } });
  const r = js(`
    const F = require("./picture/base"), x = F.createCanvas(108, 192).getContext("2d"), play = (s, o) => { global.shown = []; F.lottie(x, "done.json", s, 50, 50, 40, o); return shown[0]; };
    const shownAt = [play(-0.1), play(0), play(0.5), play(9), play(0.5, { speed: 2 }), play(0.5, { over: 0.5 }), play(2.5, { loop: true }), play(2.5, { gone: true })];
    play(0, { colors: { "#ff0000": "#336699" } });
    const d = lotties.at(-1).data;
    console.log(JSON.stringify({ shownAt, n: lotties.length, d: [d.layers[0].sc, ...d.layers[1].shapes[0].it.map((q) => q.c?.k || q.g.k.k)],
      wrong: [${failing('F.lottie(x, "done.json", 0, 0, 0, 9, { colors: { "#123456": "#000000" } })')}, ${failing('F.lottie(x, "done.lottie", 0, 0, 0, 9)')}, ${failing('F.lottie(x, "note.json", 0, 0, 0, 9)')}, ${failing('F.lottie(x, "gone.json", 0, 0, 0, 9)')}] }));`);
  assert.deepEqual(r.shownAt, [null, [0, 80, 40], [15, 80, 40], [59.99, 80, 40], [30, 80, 40], [59.99, 80, 40], [15, 80, 40], null]);
  assert.equal(r.n, 2, "a file is read once for each set of colours");
  assert.deepEqual(r.d, ["#102030", [0.2, 0.4, 0.6, 1], [{ t: 0, s: [0.2, 0.4, 0.6, 1] }, { t: 9, s: [0, 0, 1, 1] }], [0, 0.2, 0.4, 0.6, 1, 0, 1, 0]]);
  assert.match(r.wrong[0], /done\.json has no colour #123456; it has: #102030, #ff0000, #0000ff, #00ff00/);
  assert.match(r.wrong[1], /download the animation as "Lottie JSON"/);
  assert.match(r.wrong[2], /is not a Lottie animation/);
  assert.match(r.wrong[3], /gone\.json is not in assets/);
});

test("a ground may be laid from several sheets; one that ends inside the picture is reported", (t) => {
  // the pattern of a sheet is lively, as paper is: only the next sheet of the same picture tells that the ground goes on
  const scene = (more) => `
    const F = require("./base"), sheet = F.createCanvas(F.W, F.H), y = sheet.getContext("2d");
    for (let j = 0; j < F.H; j += 2) for (const [k, c] of [[0, "#202020"], [1, "#e0e0e0"]]) { y.fillStyle = c; y.fillRect(0, j + k, F.W, 1); }
    module.exports = { render(x) { x.fillStyle = "#808080"; x.fillRect(0, 0, F.W, F.H); for (const v of ${more}) { x.save(); x.translate(0, v); x.drawImage(sheet, 0, 0); x.restore(); } } };`;
  const { dir, put } = kit(t, { "picture/film.js": scene("[-10]") });
  cpSync("video/film/checks", join(dir, "checks"), { recursive: true });
  put("node_modules/@napi-rs/canvas/index.js", `${CANVAS}\nObject.assign(Object.getPrototypeOf(new Canvas(1, 1).getContext()), { fill() {}, fillText() {}, strokeText() {}, getImageData() { const c = this.canvas; return { data: c.px }; } });`);
  const look = () => { const r = spawnSync(process.execPath, ["checks/text.js", "3"], { cwd: dir, encoding: "utf8", env: { ...process.env, FILM_SHAPE: "tall" } }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  assert.match(look(), /ground .*<< ends inside the picture \(bottom\)/);
  put("picture/film.js", scene("[-10, 182]"));
  assert.match(look(), /ground +reaches past the frame everywhere/);
});

test("a line that is gone before it can be read is named; spoken ones, short ones and letters that fly about are not", (t) => {
  const word = (l) => l.split(" ").map((w) => ({ w, a: 0, b: 1 }));
  const { dir, put } = kit(t, { "picture/film.js": `
    const F = require("./base");
    const say = (x, s, y, a, b, t) => { if (t >= a && t < b) { x.font = "8px Any"; x.fillStyle = "#000000"; x.fillText(s, 10, y); } };
    module.exports = { render(x, t) {
      x.fillStyle = "#ffffff"; x.fillRect(0, 0, F.W, F.H);
      say(x, "gone far too soon", 40, 0, 1, t); say(x, "Two words", 60, 0, 0.5, t);
      say(x, "here long enough", 80, 1, 4, t); say(x, "the voice says this", 100, 4, 5, t);
      for (let i = 0; i < 5; i++) say(x, "abcde"[i], 20 + 31 * i * (1 + t % 1), 2, 2.6, t); // letters in the air
    } };` });
  cpSync("video/film/checks", join(dir, "checks"), { recursive: true });
  put("node_modules/@napi-rs/canvas/index.js", `${CANVAS}\nObject.assign(Object.getPrototypeOf(new Canvas(1, 1).getContext()), { fill() {}, fillText() {}, strokeText() {}, measureText: (s) => ({ width: s.length * 4 }), getImageData() { const c = this.canvas; return { data: c.px }; } });`);
  const look = (lines) => { put("build/en/cues.json", { lines, marks: { drop: 1 } }); const r = spawnSync(process.execPath, ["checks/text.js", "0.25"], { cwd: dir, encoding: "utf8", env: { ...process.env, FILM_SHAPE: "tall" } }); assert.equal(r.status, 0, r.stderr); return r.stdout.split("\n").filter((l) => l.startsWith("reading")); };
  const spoken = { id: "a", t: 4, end: 5, until: 5, voice: "1", words: word("The voice says this.") };
  const found = look([spoken]);
  assert.equal(found.length, 1, found.join("\n"));
  assert.match(found[0], /0\.00–1\.00 s "gone far too soon" +<< there for 1\.0 s, a first reader needs about 1\.8 s/);
  assert.match(look([{ ...spoken, voice: undefined }]).join("\n"), /"the voice says this"/, "without a voice it has to be read");
});

test("mistakes with depth are named, and make.py knows what it can add", (t) => {
  const { js } = kit(t, { "picture/models/shoe.js": "export default () => {};" });
  const r = js(`
    const F = require("./picture/base"), x = F.createCanvas(108, 192).getContext("2d"); F.gpu.off = true; x.fillStyle = "#00ff00";
    F.three(x, [{ model: "shoe", x: 20, y: 30 }, { model: "phone", h: 90 }]);
    console.log(JSON.stringify({ there: [30 * 108 + 20, 96 * 108 + 54].map((i) => x.canvas.px[i * 4 + 1]), wrong: [${failing('F.three(x, { model: "fone", h: 9 })')}, ${failing('F.three(x, { model: "phone" })')}] }));`);
  assert.deepEqual(r.there, [255, 255], "a check that only counts sees that something is there");
  assert.match(r.wrong[0], /no model "fone"; there are: phone, box, card, letters, logo, file, ball, bar, finger, shoe, string/);
  assert.match(r.wrong[1], /the phone needs its height/);
  const add = spawnSync("python3", ["-B", "video/film/make.py", "add", "wings"], { encoding: "utf8" });
  if (!add.error) assert.match(add.stderr, /there is no wings: add takes transitions, three, physics/);
});

test("a recorded orchestra plays the notes it is asked for, in time, and takes only the recordings it knows", (t) => {
  const python = [process.env.PYTHON, ".venv/bin/python", "video/film/.venv/bin/python", "python3"].find((p) => p && spawnSync(p, ["-c", "import numpy, scipy"]).status === 0);
  if (!python) return t.skip("needs Python with numpy and scipy (set PYTHON)");
  const { dir } = kit(t);
  // in place of the recordings: tones of the listed pitch, two seconds long, that begin where the list says; swells grow until there
  const code = `
import hashlib, json
import orchestra as o
from orchestra import *
def stand_in(key):
    folder, recordings = o.SETS[key]
    for name, cents, force, start, sha in recordings:
        n, a = 44100 * 2, int(start * 44.1)
        x = np.sin(2 * np.pi * 440 * 2 ** (((cents or 6900) / 100 - 69) / 12) * np.arange(n + a) / 44100) * 0.4
        x = x * np.interp(np.arange(n + a), [0, a, n + a], [0, 1, 0]) if "swell" in key else x * (np.arange(n + a) >= a)
        p = o.CACHE / folder / name
        p.parent.mkdir(parents=True, exist_ok=True)
        wavfile.write(p, 44100, np.stack([x, x], 1).astype(np.float32))
for key in ("violins long", "cellos short", "cymbal swell"):
    stand_in(key)
def tones(x):  # the tones in it, in semitones
    s = np.abs(np.fft.rfft(x[0] * np.hanning(x.shape[1]), 1 << 20))
    f = np.arange(len(s)) * SR / (1 << 20)
    top, _ = signal.find_peaks(s, s.max() * 0.3, distance=400)
    return [round(float(69 + 12 * np.log2(f[i] / 440)), 2) for i in top]
def told(f):
    try:
        f()
    except SystemExit as e:
        return str(e)
long, stroke = play("violins", "D4", 5), play("cellos short", ["D3", "A3"], seed=2)
calls = lambda k: play("cellos short", "D3", seed=k)
swell = hit("cymbal swell", 2.5)
folder, recordings = o.SETS["snare"]
name, *_, sha = recordings[0]
(o.CACHE / "there" / folder).mkdir(parents=True)
(o.CACHE / "there" / folder / name).write_bytes(b"something else")
o.FROM = (o.CACHE / "there").as_uri() + "/"
refused = told(lambda: o.fetch(f"{folder}/{name}", sha))
known = hashlib.sha1(b"blob 14" + bytes(1) + b"something else").hexdigest()[:12]
print(json.dumps(dict(long=[tones(long), long.shape, float(level(long, 0.1)[SR : 4 * SR].min() / level(long, 0.1)[SR : 4 * SR].max())], stroke=tones(stroke),
    starts=float(np.argmax(level(stroke, 0.004) > 0.05) / SR), same=bool(np.array_equal(calls(3), calls(3))), swell=float(np.argmax(level(swell, 0.05)) / SR),
    wrong=[told(lambda: play("violins", "C2")), told(lambda: play("kazoo", "C4")), refused], left=(o.CACHE / folder / name).exists(), kept=o.fetch(f"{folder}/{name}", known).read_text())))
`;
  const r = spawnSync(python, ["-B", "-c", code], { cwd: join(dir, "sound"), encoding: "utf8", env: { ...process.env, FILM_LANG: "en", FILM_ORCHESTRA: join(dir, "recordings") } });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout.trim().split("\n").at(-1));
  const near = (list, want) => assert.ok(list.length === want.length && list.every((v, i) => Math.abs(v - want[i]) < 0.05), `${list} is not ${want}`);
  near(got.long[0], [62]);
  assert.ok(got.long[1][1] === Math.round(5.18 * 48000) && got.long[2] > 0.6, `a two-second recording is held for five: ${got.long}`);
  near(got.stroke, [50, 57]);
  assert.ok(got.starts < 0.02 && Math.abs(got.swell - 2.5) < 0.05, `${got.starts} ${got.swell}`);
  assert.equal(got.same, true, "the same seed takes the same recording");
  assert.match(got.wrong[0], /violins long cannot play C2; it reaches from D#3 to F#6/);
  assert.match(got.wrong[1], /there is no "kazoo"; there are: violins long/);
  assert.match(got.wrong[2], /is not the recording it should be/);
  assert.deepEqual([got.left, got.kept], [false, "something else"], "a wrong file is not kept, the right one is");
});

test("the preview draws the film, follows what is saved, shows what is wrong, and only answers who knows its address", async (t) => {
  const scene = (color) => `const F = require("../base"); module.exports = (x, t) => { if (t > 5.5) throw new Error("no such thing"); x.fillStyle = "${color}"; x.fillRect(0, 0, F.W, F.H); };`;
  const { dir, put } = kit(t, { "picture/scenes/a.js": scene("#0a141e"), "picture/film.js": 'module.exports = { render: (x, t) => require("./scenes/a")(x, t) };', "timing.py": "", "build/en/mix.wav": "0123456789" });
  const what = { versions: [["en-tall", "tall"], ["en-wide", "wide"]].map(([name, shape]) => ({ name, work: "en", env: { FILM_LANG: "en", FILM_SHAPE: shape } })), host: "127.0.0.1", port: 0, python: "true", jobs: 2 };
  const server = spawn(process.execPath, ["picture/preview/server.js", JSON.stringify(what)], { cwd: dir }), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  t.after(() => server.kill());
  let said = "", state = null;
  for (const o of ["stdout", "stderr"]) server[o].on("data", (d) => { said += d; });
  const until = async (is, what) => { for (let i = 0; i < 150; i++, await wait(100)) { const v = is(); if (v) return v; } assert.fail(`${what}: ${said} ${JSON.stringify(state)}`); };
  const url = await until(() => /http:\/\/127\.0\.0\.1\S+/.exec(said)?.[0], "it starts");
  const get = async (path, o) => { const r = await fetch(new URL(path, url), o); return { status: r.status, type: r.headers.get("content-type"), body: Buffer.from(await r.arrayBuffer()) }; };
  const stop = new AbortController(), events = await fetch(url + "events", { signal: stop.signal });
  t.after(() => stop.abort());
  (async () => { let text = ""; for await (const part of events.body.pipeThrough(new TextDecoderStream())) { text += part; for (let k; (k = text.indexOf("\n\n")) >= 0; text = text.slice(k + 2)) { const [, name, data] = /^event: (\w+)\ndata: (.*)$/.exec(text.slice(0, k)); if (name === "state") state = JSON.parse(data); } } })().catch(() => {});
  await until(() => state?.film, "the film is loaded");
  assert.deepEqual([state.name, state.names, state.film.rate, state.film.marks, state.film.clear.top], ["en-tall", ["en-tall", "en-wide"], 20, { drop: 1 }, 0.1]);
  assert.deepEqual(await get("f/0/30"), { status: 200, type: "image/jpeg", body: Buffer.from([10, 10, 20, 30]) });
  assert.equal((await get("full/1.5")).type, "image/png");
  assert.deepEqual((await get(`sound/${state.sound.made}`, { headers: { range: "bytes=2-4" } })), { status: 206, type: "audio/wav", body: Buffer.from("234") });
  assert.deepEqual([(await get("")).type, (await get("../")).status, (await get("/film.json")).status, (await get("film.json")).status], ["text/html; charset=utf-8", 404, 404, 404], "nothing else is served");
  await until(() => /^5\.\d+ s: Error: no such thing/.test(state.error), "a scene that fails says when");
  put("picture/scenes/a.js", "const broken = ;");
  await until(() => state.gen === 1 && /a\.js:1[^]*SyntaxError/.test(state.error), "a broken file is shown");
  assert.doesNotMatch(state.error, /node:internal/);
  put("picture/scenes/a.js", scene("#28323c").replace("5.5", "9"));
  await until(() => state.gen === 2 && state.film && !state.error, "a repaired file is drawn");
  assert.deepEqual((await get("f/2/3")).body, Buffer.from([10, 40, 50, 60]));
  assert.equal((await get("version", { method: "POST", body: "en-wide" })).status, 204);
  await until(() => state.name === "en-wide" && state.film?.W === 192, "the other version is shown");
});
