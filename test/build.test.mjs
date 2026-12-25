import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { build } from "../video/build.mjs";

function fixture(t, timeline = "") {
  const root = mkdtempSync(join(tmpdir(), "build test "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "clip's #1 & $demo");
  mkdirSync(join(dir, "frames"), { recursive: true });
  const put = (name, content = "") => writeFileSync(join(dir, name), content);
  put("timeline.mjs", timeline);
  put("video.html");
  const calls = [];
  const env = { FFMPEG: "C:\\Video Tools\\ffmpeg.exe" };
  const run = (...args) => build([dir, ...args], env, (command, argv, options) => {
    assert.ok(!options.shell);
    const name = command === process.execPath ? basename(argv[0]) : command;
    calls.push({ name, argv, env: options.env });
    if (name === "capture.mjs" && argv[2] === "range" && argv[3] === "0.16") put("frames/0002.jpg", "poster");
    if (name === "captions.mjs") return { status: 1 };
    if (name === "check.mjs") return { status: 1 }; // a missing probe, for example
    if (name === "mix.mjs" && env.failMix) return { status: 3 };
    return { status: 0 };
  });
  return { dir, put, calls, env, run };
}

test("range, local music, missing poster, literal paths and sibling Windows probe", async t => {
  const { dir, put, calls, env, run } = fixture(t, "export const FPS = 10, POSTER = 0.16;");
  put("music.mjs");
  await run("--from", "1", "--to", "2.5");
  assert.deepEqual(calls.map(c => c.name), ["music.mjs", "voice.mjs", "capture.mjs", "capture.mjs",
    "mix.mjs", env.FFMPEG, "check.mjs"]);
  assert.deepEqual([calls[6].argv[1], calls[6].env.FFMPEG, calls[6].env.FFPROBE], [dir + ".mp4", env.FFMPEG, "C:\\Video Tools\\ffprobe.exe"]);
  assert.deepEqual(calls[0].argv, [join(dir, "music.mjs"), join(dir, "timeline.mjs")]);
  assert.deepEqual(calls[1].argv.slice(1), [dir]);
  assert.deepEqual(calls[2].argv.slice(1), [dir, "range", "1", "2.5"]);
  assert.deepEqual(calls[3].argv.slice(1), [dir, "range", "0.16", "0.16"]);
  assert.equal(readFileSync(dir + ".jpg", "utf8"), "poster");
  assert.equal(readFileSync(join(dir, "frames/0000.jpg"), "utf8"), "poster");
  assert.ok(calls[5].argv.includes(join(dir, "frames", "%04d.jpg")));
  assert.equal(calls[5].argv.at(-1), dir + ".mp4");
});

test("cached timings bypass Python, caption failure is optional, frame zero is a valid cover", async t => {
  const { dir, put, calls, env, run } = fixture(t);
  mkdirSync(join(dir, "voice"));
  put("voice/0.json", "{");
  put("voice/1.json", '{"timings":[{}]}');
  put("frames/0000.jpg", "zero");
  env.CAPTION_LANG = "tr";
  env.FFPROBE = "custom probe";
  await run("--skip-frames");
  assert.deepEqual(calls.map(c => c.name), ["music.mjs", "voice.mjs", "captions.mjs", "mix.mjs", env.FFMPEG, "check.mjs"]);
  assert.equal(calls.at(-1).env.FFPROBE, env.FFPROBE);
  assert.equal(calls[2].argv.at(-1), "tr");
  assert.equal(readFileSync(dir + ".jpg", "utf8"), "zero");
});

test("B-roll requires a full first capture and then allows open-ended ranges", async t => {
  const { dir, put, calls, env, run } = fixture(t, 'export const BACKGROUND_VIDEO = "bg clip.mp4";');
  put("bg clip.mp4");
  await run("--from", "0");
  assert.deepEqual(calls[2].argv.slice(1), [dir, "all"]);
  assert.deepEqual(calls[4].argv.slice(1), [dir, env.FFMPEG]);
  assert.equal(calls[4].name, "composite.mjs");
  put("frames/0000.png");
  calls.length = 0;
  await run("--from", "1");
  assert.deepEqual(calls[2].argv.slice(1), [dir, "range", "1"]);
});

test("rejects invalid inputs before starting any tools", async t => {
  const { put, calls, run } = fixture(t);
  await assert.rejects(build([]), /Usage/);
  await assert.rejects(run("--force"), /unknown option/);
  await assert.rejects(run("--from"), /seconds/);
  put("video.html", "bad \u{1f600}");
  await assert.rejects(run(), /Emoji/);
  assert.equal(calls.length, 0);
});

test("Whisper fallback uses PYTHON and a failed mix stops encoding", async t => {
  const { dir, put, calls, env, run } = fixture(t);
  mkdirSync(join(dir, "voice"));
  put("frames/0000.jpg");
  env.PYTHON = "Python Tools/python.exe";
  env.failMix = true;
  await assert.rejects(run(), /failed \(3\)/);
  assert.deepEqual(calls.map(c => c.name), ["music.mjs", "voice.mjs", env.PYTHON, "captions.mjs", "capture.mjs", "mix.mjs"]);
});
