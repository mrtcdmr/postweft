import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

function setup(t) {
  const home = mkdtempSync(join(tmpdir(), "postweft-label-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const put = (file, text = "x") => { mkdirSync(dirname(join(home, file)), { recursive: true }); writeFileSync(join(home, file), text); return join(home, file); };
  put("config.json", JSON.stringify({ timezone: "UTC" }));
  const add = (...args) => {
    const r = spawnSync(process.execPath, ["bin/queue-add.mjs", "--platform", "instagram", "--caption", "Hello", "--at", "2030-01-01T10:00", "--dry", ...args], { env: { ...process.env, POSTWEFT_HOME: home }, encoding: "utf8" });
    return { ...(r.status ? {} : JSON.parse(r.stdout)), status: r.status, note: r.stderr };
  };
  return { home, put, add };
}
const HASH = "0123456789abcdef".repeat(4);

test("a project knows by itself whether an AI voice or picture is in the film", (t) => {
  const s = setup(t), video = s.put("work/film.mp4");
  s.put("work/film/timeline.mjs", "export const LINES = [];"); s.put("work/film/voice/0.wav");
  assert.deepEqual([s.add("--video", video).aiLabel, s.add("--video", video).note], [undefined, ""], "a recording of one's own needs no label");
  s.put("work/film/voice/0.json", "{}");
  const spoken = s.add("--video", video);
  assert.equal(spoken.aiLabel, true);
  assert.match(spoken.note, /AI made: voice/);
  assert.equal(s.add("--video", video, "--ai-label", "no").aiLabel, undefined, "the user has the last word");

  s.put("work/tips/timeline.mjs", "export const TIPS = [];"); s.put(`work/tips/assets/image-${HASH}.png`);
  const slides = s.put("work/tips-slides/01.jpg"); s.put("work/tips-slides/02.jpg");
  assert.equal(s.add("--media", dirname(slides), "--alt-file", s.put("alt.txt", "One\nTwo\n\n")).aiLabel, undefined, "a picture that is not used does not count");
  s.put("work/tips/video.html", `<img src="assets/image-${HASH}.png">`);
  const post = s.add("--media", dirname(slides), "--alt-file", join(s.home, "alt.txt"));
  assert.deepEqual([post.aiLabel, post.alt], [true, ["One", "Two"]]);
  assert.match(post.note, /AI made: pictures/);
});

test("what cannot be known is asked, and wrong input is refused", (t) => {
  const s = setup(t), video = s.put("clip.mp4"), photo = s.put("photo.jpg"), other = s.put("other.jpg");
  assert.match(s.add("--video", video).note, /--ai-label yes/);
  assert.equal(s.add("--video", video, "--ai-label", "yes").aiLabel, true);
  assert.equal(s.add("--video", video, "--ai-label", "no").note, "");
  assert.match(s.add("--video", video, "--ai-label", "maybe").note, /yes or no/);
  assert.match(s.add("--image", photo, "--ai-label", "no").note, /no alt text/);
  assert.deepEqual(s.add("--image", photo, "--ai-label", "no", "--alt", "A cup").alt, ["A cup"]);
  assert.match(s.add("--image", photo, "--alt", "x".repeat(1001)).note, /longer than 1000/);
  assert.match(s.add("--media", `${photo},${other}`, "--alt", "One").note, /2 picture\(s\) but 1 alt text/);
  const reel = s.add("--video", video, "--ai-label", "no", "--alt", "A film");
  assert.deepEqual([reel.alt, reel.status], [undefined, 0]);
  assert.match(reel.note, /has no alt text/);
});
