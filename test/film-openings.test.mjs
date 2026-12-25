// One film with several openings: only the first seconds are made again. The canvas is a stand-in that knows one colour.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

test("another opening gets its own words and first chunks, and shares the rest of the film", (t) => {
  if (["ffmpeg", "python3"].some((c) => spawnSync(c, [c === "ffmpeg" ? "-version" : "--version"], { stdio: "ignore" }).status !== 0)) return t.skip("needs ffmpeg and Python 3");
  const dir = mkdtempSync(join(tmpdir(), "postweft-film-openings-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), typeof text === "string" ? text : JSON.stringify(text)); };
  cpSync("video/film", dir, { recursive: true });
  put("node_modules/opentype.js/index.js", "");
  put("node_modules/@napi-rs/canvas/index.js", `
    class Context {
      constructor(w, h) { Object.assign(this, { w, h, fillStyle: "#000000" }); }
      createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; }
      getImageData(x, y, w, h) { const n = parseInt(this.fillStyle.slice(1), 16), data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < data.length; i += 4) data.set([n >> 16, (n >> 8) & 255, n & 255, 255], i); return { data }; }
      putImageData() {} setTransform() {} setLineDash() {} fillRect() {} drawImage() {} arc() {} ellipse() {}
    }
    module.exports = { GlobalFonts: {}, Path2D: class {}, loadImage() {}, createCanvas: (w, h) => { const x = new Context(w, h); return { getContext: () => x }; } };`);
  put("film.json", { name: "shop", languages: ["en"], shapes: { tall: [36, 64] }, fps: 10, seconds: 12.5, fonts: {}, colors: {}, marks: { turn: 3 }, openings: { until: "turn", names: ["question", "object"] } });
  put("script/en.json", [{ id: "ask", at: 0, text: "Why?", opening: "question" }, { id: "show", at: 0, text: "This.", opening: "object" }, { id: "all", at: "turn", text: "The film." }]);
  const film = (until) => put("picture/film.js", `const F = require("./base");
    exports.render = (x, t) => { x.fillStyle = t < ${until} ? F.opening({ question: "#ff0000", object: "#0000ff" }) : "#00ff00"; x.fillRect(0, 0, F.W, F.H); };`);
  film(3);
  const run = (cmd, args, extra = {}) => spawnSync(cmd, args, { cwd: dir, encoding: "utf8", env: { ...process.env, ...extra } });
  const make = (...args) => run("python3", ["make.py", ...args]);
  const lines = (folder) => JSON.parse(readFileSync(join(dir, "build", folder, "cues.json"), "utf8")).lines.map((l) => l.id);

  const early = make("picture", "--opening", "object");
  assert.equal(early.status, 1);
  assert.match(early.stderr, /en-tall comes first, en-tall-object takes 001\.mp4, 002\.mp4 from it/);
  const first = make("picture");
  assert.equal(first.status, 0, first.stderr);
  const second = make("picture", "--opening", "object");
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual([first, second].map((r) => r.stdout.match(/\d+-\d+ s:/g).sort()), [["0-5 s:", "10-13 s:", "5-10 s:"], ["0-5 s:"]], "only the first five seconds are drawn again");
  assert.deepEqual([lines("en"), lines("en-object")], [["ask", "all"], ["show", "all"]]);
  const chunk = (folder, n) => readFileSync(join(dir, "build", folder, "chunks", `00${n}.mp4`));
  assert.ok(!chunk("en-tall", 0).equals(chunk("en-tall-object", 0)));
  for (const n of [1, 2]) assert.ok(chunk("en-tall", n).equals(chunk("en-tall-object", n)));
  assert.ok(!existsSync(join(dir, "build/en-tall-question")), "the first opening is the film itself");

  // the check that both are the same film after the opening
  const same = (...times) => ["question", "object"].map((FILM_OPENING) => run(process.execPath, ["checks/same.js", ...times], { FILM_OPENING }).stdout);
  let [a, b] = same("3.1", "8");
  assert.ok(a && a === b);
  film(4);
  [a, b] = same("3.1", "8");
  assert.notEqual(a.split("\n")[0], b.split("\n")[0]);
  assert.equal(a.split("\n")[1], b.split("\n")[1]);

  assert.match(make("picture", "--opening", "number").stderr, /no opening number; it has: question, object/);
  put("picture/film.js", 'const F = require("./base"); exports.render = () => F.opening({ question: 1 });');
  assert.match(make("picture").stderr + make("picture").stdout, /has nothing for "object"/);
});
