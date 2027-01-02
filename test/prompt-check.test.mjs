import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { checkPrompt, readClips } from "../lib/prompt-check.mjs";

const GOOD = "Close-up, the camera slowly pushes in. A woman of about sixty opens an envelope at a workbench. She reads, and her hand stops. Warm lamplight from the left, rain on the window. We hear paper and clocks. No music, no text, no logo, nobody speaks.";

test("a clear prompt gets no objection", () => {
  assert.deepEqual(checkPrompt(GOOD, { seconds: 8, shape: "9:16" }), []);
  assert.deepEqual(checkPrompt("Shot 2: " + GOOD, { seconds: 8 }), [], "its own heading does not look back");
  assert.deepEqual(checkPrompt("[00:00-00:08] " + GOOD, { seconds: 8 }), [], "a range of time is a form Google names itself");
  assert.deepEqual(checkPrompt("A red clay cup on wet stone, soft light from the window", { type: "image" }), [], "a picture needs no camera and no sound");
});

test("every contradiction and every gap is named", () => {
  const has = (prompt, what, options = { seconds: 6, shape: "9:16" }) => assert.match(checkPrompt(prompt, options).join("\n"), what, prompt);
  has(GOOD + " The same coat as before.", /"The same coat", "as before"/);
  has(GOOD + " As in scene 2.", /"scene 2"/);
  has(GOOD + " Light at 3200K, wall #ff8800.", /3200K, #ff8800/);
  has(GOOD + " Then the camera pans left.", /goes in and pans: one movement/);
  has(GOOD + " Harsh noon light, soft light.", /hard light and soft light|soft light/);
  has(GOOD + " A caption appears.", /writing in a clip/);
  has(GOOD + " The brand logo glows.", /a logo is never drawn twice/);
  has(GOOD + " Cinematic, stunning.", /nobody can film these words/);
  has(GOOD + " 16:9.", /wants 16:9, but the file will be 9:16/);
  has(GOOD + " For 10 seconds.", /speaks of 10 s, the clip has 6/);
  has(GOOD + " Then she runs, then she falls.", /3 events one after the other in 6 s/);
  has(GOOD + ' She says "' + "word ".repeat(20) + '".', /20 words are spoken in 6 s: about 13/);
  has(GOOD + " Her lips part.", /"lips" in a clip without words/);
  has(GOOD.replace(", nobody speaks", ""), /that nobody speaks/);
  has(GOOD + " Shot on a tripod.", /may stand in the picture/);
  has(GOOD + ' She says "well... come in".', /dots inside a spoken line/);
  has(GOOD + " She says: " + "word ".repeat(20), /20 words are spoken/);
  has("A dog", /where the light comes from; what the camera does; how near we are; what is heard/);
  has("Kadın zarfı açar, kamera yaklaşır", /not in English/);
  has("word ".repeat(230), /230 words/);
});

test("who comes back is described once and written out in every clip", (t) => {
  const source = "@Mira: a woman of sixty, green coat.\n@Dog: a brown dog\n\n## 1 In (8 s)\n@Mira opens the door. @Mira waits.\n\n## 2 Out\nMira leaves with @Tom.\n";
  const { clips, objections } = readClips(source);
  assert.equal(clips[0].prompt, "Mira (a woman of sixty, green coat) opens the door. Mira waits.");
  assert.deepEqual([clips[0].seconds, clips[1].seconds], [8, 0]);
  assert.match(objections.join("\n"), /@Tom is described nowhere[^]*Mira without the @ in "2 Out"[^]*@Dog is described and never seen/);

  const dir = mkdtempSync(join(tmpdir(), "postweft-clips-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "clips.md"), run = (...a) => spawnSync(process.execPath, ["bin/check-prompts.mjs", ...a], { encoding: "utf8" });
  writeFileSync(file, source);
  assert.match(run(file).stdout, /<< @Tom is described nowhere[^]*to settle before the first credit is spent/);
  assert.equal(run(file, "--write").status, 1, "no finished prompts while somebody is unknown");
  writeFileSync(file, `@Mira: a woman of sixty\n## 1 In (8 s)\n${GOOD.replace("A woman of about sixty", "@Mira")}\n`);
  assert.match(run(file).stdout, /1 In \(8 s\): nothing to object to/);
  assert.match(run(file, "--write").stdout, /## 1 In \(8 s\)\n\nClose-up[^]*Mira \(a woman of sixty\) opens/);
  assert.match(run(file, "--made", "9").stderr, /No clip "9"; there are: 1 In/);
  assert.equal(run(file, "--made", "1").status, 0);
  assert.match(run(file).stdout, /keep {9}1 In/);
  const clip = readFileSync(file, "utf8");
  writeFileSync(file, clip.replace("sixty", "seventy") + "\n## 2 Out (8 s)\n" + GOOD);
  assert.match(run(file).stdout, /look again   1 In[^]*- .*sixty[^]*\+ .*seventy[^]*make {9}2 Out/);
  writeFileSync(file, "nothing here");
  assert.match(run(file).stderr, /No clip found/);
});
