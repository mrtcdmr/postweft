// The ready looks: one scene in eight worlds, every frame a function of its time alone
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const NAMES = readdirSync("video/film/picture/looks").map((f) => f.slice(0, -3)).sort();
const home = ["node_modules", "video/film/node_modules"].find((m) => ["@napi-rs/canvas", "opentype.js", "@expo-google-fonts/fraunces"].every((p) => existsSync(join(m, p))));

function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), "postweft-looks-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync("video/film/picture", join(dir, "picture"), { recursive: true });
  writeFileSync(join(dir, "film.json"), JSON.stringify({ name: "x", title: { tr: "Işığın ipliği" }, languages: ["tr"], shapes: { tall: [540, 960] }, fps: 30, seconds: 4, fonts: { head: "fraunces", text: "fraunces" }, colors: { paper: "#ffffff", ink: "#000000" }, marks: {} }));
  symlinkSync(resolve(home), join(dir, "node_modules"));
  return dir;
}
const js = (dir, code) => {
  const r = spawnSync(process.execPath, ["-e", code], { cwd: dir, encoding: "utf8", env: { ...process.env, FILM_LANG: "tr", FILM_SHAPE: "tall", FILM_OPENING: "" } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").at(-1));
};

test("every look says what it is for, and is described in the guide", () => {
  assert.ok(NAMES.length >= 8);
  const guide = readFileSync("video/film/README.md", "utf8");
  for (const n of NAMES) {
    const s = readFileSync(`video/film/picture/looks/${n}.js`, "utf8");
    for (const k of ["best:", "never:", "fonts:", "colors:"]) assert.ok(s.includes(k), `${n} has ${k}`);
    for (const c of ["ground", "ink", "main", "second", "third", "pale"]) assert.match(s, new RegExp(`${c}: "#[0-9A-F]{6}"`), `${n} has the colour ${c}`);
    assert.doesNotMatch(s, /Math\.random|Date\.now|performance\./, `${n} depends on time alone`);
    assert.match(guide, new RegExp("`" + n + "`.*`" + s.match(/fonts: "([^"]+)"/)[1] + "`"), `${n} and its font are in the guide`);
  }
});

test("a look draws the same frame whatever was drawn before, in every material", { skip: !home && "needs what make.py setup installs" }, (t) => {
  const r = js(folder(t), `
    const { look, names } = require("./picture/lib/look"), { createCanvas } = require("@napi-rs/canvas"), { createHash } = require("crypto");
    const scene = (P, t, zoom = 1) => {
      const c = createCanvas(540, 960), x = c.getContext("2d"), u = Math.min(1, P.beat(t));
      x.translate(270, 480); x.scale(zoom, zoom); x.rotate(zoom < 1 ? 0.2 : 0); x.translate(-270, -480);
      P.ground(x, t);
      P.line(x, [[40, 800], [500, 780]], P.C.ink, 8, u);
      P.put(x, u, 270, 600, (o) => P.piece(x, P.disc(0, 0, 90), P.C.main, o));
      P.put(x, u, 120, 600, (o) => P.piece(x, P.box(0, 0, 90, 130, 8), P.C.second, o), { foot: [-45, 65], i: 1 });
      const w = P.words(x, "Işığın ipliği", 270, 200, 120, { al: "center", maxW: 440, u });
      P.finish(x, t);
      const d = x.getImageData(0, 0, 540, 960).data, px = (a, b) => [...d.slice((b * 540 + a) * 4, (b * 540 + a) * 4 + 4)];
      return { h: createHash("md5").update(d).digest("hex"), corners: [px(1, 1), px(538, 1), px(1, 958), px(538, 958)], size: w.size, rows: w.rows };
    };
    const o = {};
    for (const n of names) {
      const P = look(n), a = scene(P, 0.5), early = scene(P, 0.1), b = scene(P, 2);
      o[n] = { same: scene(P, 0.5).h === a.h, moves: early.h !== a.h && a.h !== b.h, rests: P.finish.length < 2 ? scene(P, 3).h === b.h : true, far: scene(P, 2, 0.4).corners, size: b.size, rows: b.rows };
    }
    const bad = (f) => { try { f(); return ""; } catch (e) { return e.message; } };
    console.log(JSON.stringify({ o, name: bad(() => look("glass")), colour: bad(() => look("paper", { glow: "#fff000" })), own: look("paper", { main: "#123456" }).C.main }));`);
  assert.deepEqual(Object.keys(r.o).sort(), NAMES);
  for (const [n, q] of Object.entries(r.o)) {
    assert.ok(q.same, `${n}: the same second gives the same picture`);
    assert.ok(q.moves, `${n}: things arrive`);
    assert.ok(q.rests, `${n}: what has arrived stays`);
    for (const c of q.far) assert.equal(c[3], 255, `${n}: the ground reaches every corner, also when the camera pulls back`);
    assert.ok(q.size > 30 && q.rows <= 3, `${n}: the words fit`);
  }
  assert.match(r.name, /no look "glass"; there are: black, blueprint/);
  assert.match(r.colour, /no colour "glow"; it has: ground, ink/);
  assert.equal(r.own, "#123456");
});
