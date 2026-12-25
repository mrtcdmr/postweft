// The skeleton of the film studio and the check that looks for lost parts. The canvas is a stand-in, so nothing is installed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

const rig = createRequire(import.meta.url)("../video/film/picture/lib/rig.js");
const body = {
  back: { x: 4, y: -10, len: 90, r: -Math.PI / 2 }, head: { on: "back", len: 40 },
  arm: { on: "back", at: 0.8, len: 52, r: 2.4 }, hand: { on: "arm", len: 46, r: -0.5 }, finger: { on: "hand", len: 9, r: 0.2 },
};
const length = (j) => Math.hypot(j.x - j.x0, j.y - j.y0);

test("limbs keep their length wherever a hand is led, and say how far they fall short", () => {
  const hero = rig.skeleton("hero", { bones: body });
  for (let i = 0; i < 400; i++) {
    const goal = [Math.sin(i * 1.7) * i, Math.cos(i * 2.3) * i - 80], J = hero.pose({ back: Math.sin(i) * 0.3 }, { hand: { to: goal, bend: i % 2 ? 1 : -1 } });
    for (const [n, b] of Object.entries(body)) assert.ok(Math.abs(length(J[n]) - b.len) < 1e-9, `${n} stays ${b.len} long`);
    assert.ok(Math.abs(Math.hypot(J.arm.x0 - J.back.x0, J.arm.y0 - J.back.y0) - 72) < 1e-9, "the shoulder stays on the back");
    const far = Math.hypot(goal[0] - J.arm.x0, goal[1] - J.arm.y0), short = Math.hypot(J.hand.x - goal[0], J.hand.y - goal[1]);
    assert.ok(Math.abs(short - J.hand.miss) < 1e-4, "miss is the distance that is left");
    if (far < 98 && far > 6) assert.ok(short < 1e-4, "what is within reach is reached");
    if (far > 98) assert.ok(Math.abs(short - (far - 98)) < 1e-4, "what is too far away is not");
  }
  assert.throws(() => { "use strict"; hero.bones.arm.len = 300; }, TypeError);
  assert.throws(() => hero.pose({}, { paw: [0, 0] }), /no bone "paw"; it has: back/);
  const nod = rig.skeleton("lamp", { bones: { arm: { len: 50 } } }).pose({}, { arm: [0, 80] }).arm;
  assert.ok(Math.abs(nod.x) < 1e-9 && Math.abs(nod.y - 50) < 1e-9 && Math.abs(nod.miss - 30) < 1e-9, "a single bone points to its goal");
  const tail = rig.chain(0, 0, 130, (s) => 2 * Math.sin(5 * s));
  assert.ok(Math.abs(tail.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - tail[i].x, p.y - tail[i].y), 0) - 130) < 1e-9);
});

test("points of the picture and of the character translate into each other, also mirrored, tilted and squashed", () => {
  const hero = rig.skeleton("hero", { bones: body });
  for (const at of [{ x: 540, y: 1300 }, { x: 200, y: 900, k: 2.4, r: 0.3, flip: true, squash: 0.2 }]) {
    const [a, b] = hero.local(at, hero.world(at, [12, -70]));
    assert.ok(Math.abs(a - 12) < 1e-9 && Math.abs(b + 70) < 1e-9);
  }
  const [w, h] = hero.world({ x: 0, y: 0, squash: 9 }, [1, 1]);
  assert.ok(Math.abs(w * h - 1) < 1e-9 && h <= 1.25, "a squash keeps the area and has a limit");
});

test("the check names every part that a character loses on screen, with the seconds", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "postweft-parts-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
  cpSync("video/film/picture", join(dir, "picture"), { recursive: true });
  cpSync("video/film/checks/parts.js", join(dir, "checks/parts.js"));
  put("node_modules/opentype.js/index.js", "");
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
      putImageData() {} setLineDash() {} clearRect() {} beginPath() {} arc() {} ellipse() {} fill() {} stroke() {} fillRect() {} drawImage() {}
    }
    module.exports = { GlobalFonts: {}, Path2D: class {}, loadImage() {}, createCanvas: () => { const x = new Context(); return { getContext: () => x }; } };`);
  put("film.json", JSON.stringify({ languages: ["en"], shapes: { tall: [1080, 1920] }, fps: 60, seconds: 10, fonts: {}, colors: {} }));
  put("build/en/cues.json", JSON.stringify({ lines: [], marks: { turn: 3 } }));
  const film = (scene) => put("picture/film.js", `
    const F = require("./base");
    const hero = F.skeleton("hero", { bones: { back: { len: 90, r: -1.57 } }, parts: { body: 0, mouth: 0, foot: 0, stamp: "turn", hat: [0, 1] } });
    exports.render = (x, t) => { ${scene} };`);
  const run = () => spawnSync(process.execPath, ["checks/parts.js", "0.25"], { cwd: dir, encoding: "utf8" });
  const check = () => { const r = run(); assert.equal(r.status, 0, r.stderr); return r.stdout.trim().split("\n"); };

  // Seconds 5-7 are a shot whose writer forgot the stamp. At 8-9 the mouth is called but draws nothing. Before second 2 the
  // hero waits outside of the picture without feet, at 9-10 it stands with its back to us and says so, at 4 the film looks back.
  film(`const dot = () => x.fill(), at = { x: t < 2 ? -900 : 540, y: 900, k: 2, hide: t >= 9 ? ["mouth"] : [] };
    if (t === 4) F.past(1);
    hero.draw(x, t, at, (part) => { part("body", dot); part("mouth", () => { if (t < 8) dot(); }); part("hat", dot); });
    if (t >= 2) hero.draw(x, t, at, (part) => { part("foot", dot); if (t < 5 || t >= 7) part("stamp", dot); });`);
  assert.deepEqual(check(), [
    'parts        5.00–7.00 s hero has no "stamp"  << it is on the list, but not drawn',
    'parts        8.00–9.00 s hero has no "mouth"  << it is on the list, but not drawn',
  ]);
  film(`hero.draw(x, t, { x: 540, y: 900 }, (part) => { for (const n of ["body", "mouth", "foot", "stamp", "hat"]) part(n, () => x.fill()); });`);
  assert.deepEqual(check(), ["parts        hero: complete whenever in the picture"]);
  film(`hero.draw(x, t, { x: 540, y: 900 }, (part) => {
    for (const n of ["body", "mouth", "foot", "hat"]) part(n, () => x.fill());
    part("stamp", (u) => { x.globalAlpha = u; x.fill(); });
  });`);
  assert.deepEqual(check(), ["parts        hero: complete whenever in the picture"], "a part that fades in is there from its first frame");
  film(`hero.draw(x, t, { x: 540, y: 900 }, (part) => part("mouht", () => x.fill()));`);
  assert.match(run().stderr, /hero has no part "mouht"; it has: body, mouth/);
  put("picture/film.js", "exports.render = () => {};");
  assert.deepEqual(check(), [""], "a film without a character has nothing to report");
});
