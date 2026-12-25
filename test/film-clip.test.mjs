// Real videos inside a film: ffmpeg takes them apart once, and every frame of the film finds its picture by the time alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

test("a part of a real video becomes pictures that the film can show at any time", (t) => {
  if (["ffmpeg", "ffprobe", "python3"].some((c) => spawnSync(c, [c === "python3" ? "--version" : "-version"], { stdio: "ignore" }).status !== 0)) return t.skip("needs ffmpeg, ffprobe and Python 3");
  const dir = mkdtempSync(join(tmpdir(), "postweft-clip-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), typeof text === "string" ? text : JSON.stringify(text)); };
  cpSync("video/film", dir, { recursive: true });
  put("node_modules/opentype.js/index.js", "");
  // an Image here only remembers its bytes, so that the test can see which picture was drawn, and from where to where
  put("node_modules/@napi-rs/canvas/index.js", `
    class Context {
      createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; }
      drawImage(i, ...q) { (global.drawn ||= []).push([i.src, ...q]); }
      putImageData() {} setTransform() {} setLineDash() {} save() {} restore() {} beginPath() {} roundRect(...q) { global.corner = q; } clip() {} arc() {} ellipse() {}
    }
    module.exports = { GlobalFonts: {}, Path2D: class {}, Image: class {}, loadImage() {}, createCanvas: () => { const x = new Context(); return { getContext: () => x }; } };`);
  // Red for a second, then blue: a recording of a tall phone, 30 pictures a second, tagged as HD video is. The small white
  // square moves on with every picture, so that no two are the same.
  mkdirSync(join(dir, "assets"), { recursive: true });
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=400x800:r=30:d=1", "-f", "lavfi", "-i", "color=blue:s=400x800:r=30:d=1", "-f", "lavfi", "-i", "sine=440:d=2",
    "-filter_complex", "[0][1]concat=n=2[b];color=white:s=8x8:r=30:d=2[w];[b][w]overlay=x=n*6:y=4:format=rgb,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]", "-map", "[v]", "-map", "2", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", join(dir, "assets/demo.mp4")]);
  const film = (clips) => put("film.json", { name: "shop", languages: ["en"], shapes: { tall: [1080, 1920] }, fps: 60, seconds: 6, fonts: {}, colors: {}, marks: { proof: 2 }, clips });
  film({ demo: { file: "demo.mp4", from: 0.5, to: 1.7, width: 200 } });
  put("build/en/cues.json", { lines: [], marks: { proof: 2 } });
  const take = () => spawnSync("python3", ["clips.py"], { cwd: dir, encoding: "utf8" });
  const box = join(dir, "build/clips/demo"), pictures = () => readdirSync(box).filter((f) => f.endsWith(".jpg"));

  const first = take();
  assert.equal(first.status, 0, first.stderr);
  const info = JSON.parse(readFileSync(join(box, "clip.json"), "utf8"));
  assert.deepEqual([info.fps, info.count, info.w, info.h], [30, 36, 200, 400]);
  assert.equal(pictures().length, 36);
  const colour = (n) => [...execFileSync("ffmpeg", ["-v", "error", "-i", join(box, `${String(n).padStart(5, "0")}.jpg`), "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])];
  for (const [n, want] of [[0, [255, 0, 0]], [14, [255, 0, 0]], [15, [0, 0, 255]], [35, [0, 0, 255]]])
    assert.ok(colour(n).every((v, i) => Math.abs(v - want[i]) < 8), `picture ${n} is ${colour(n)}, not ${want}`);
  const before = statSync(join(box, "00000.jpg")).mtimeMs;
  assert.equal(take().stdout, "", "what is there already is not made again");
  assert.equal(statSync(join(box, "00000.jpg")).mtimeMs, before);

  const show = (code) => {
    const r = spawnSync(process.execPath, ["-e", `const F = require("./picture/base"), x = F.createCanvas(1, 1).getContext("2d"), fs = require("fs");
      const names = new Map(fs.readdirSync("build/clips/demo").filter((f) => f.endsWith(".jpg")).map((f) => [f, fs.readFileSync("build/clips/demo/" + f)]));
      const last = () => { const [src, ...q] = drawn.at(-1); return [+[...names].find(([, b]) => b.equals(src))[0].slice(0, 5), ...q]; };
      ${code}`], { cwd: dir, encoding: "utf8" });
    return r.status ? r.stderr : JSON.parse(r.stdout);
  };
  // the number of the picture for a time since the clip began: 30 a second, the last one stays, loop starts again
  assert.deepEqual(show(`const n = (u, o) => (F.clip(x, "demo", u, 0, 0, 200, 400, o), last()[0]);
    console.log(JSON.stringify([n(-1), n(0), n(0.5), n(1.19), n(9), n(1.3, { loop: true }), n(0.25, { speed: 2 })]));`), [0, 0, 15, 35, 35, 3, 15]);
  // it fills the frame it gets, or stands in it whole; r rounds the corners
  assert.deepEqual(show(`F.clip(x, "demo", 0, 10, 20, 300, 300, { r: 24 }); const a = last().slice(1);
    F.clip(x, "demo", 0, 10, 20, 300, 300, { fit: "contain" }); console.log(JSON.stringify([a, corner, last().slice(1)]));`),
    [[0, 100, 200, 200, 10, 20, 300, 300], [10, 20, 300, 300, 24], [0, 0, 200, 400, 85, 20, 150, 300]]);
  assert.match(show(`F.clip(x, "demmo", 0, 0, 0, 1, 1)`), /film\.json has no clip "demmo"; it has: demo/);

  film({ demo: { file: "demo.mp4", from: 0.5, to: 1, width: 200 } });
  take();
  assert.equal(pictures().length, 15, "another part of the video replaces the pictures");
  film({ demo: { file: "holiday.mp4" } });
  assert.match(take().stderr, /assets\/holiday\.mp4 is missing/);
  film({ demo: { file: "demo.mp4", from: 5 } });
  assert.match(take().stderr, /demo\.mp4 is only 2\.0 s long/);
});
