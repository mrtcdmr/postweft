import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

test("what the user said about a film is kept in their words and read back with their notes", (t) => {
  const home = mkdtempSync(join(tmpdir(), "postweft-taste-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  writeFileSync(join(home, "config.json"), "{}");
  const run = (...args) => spawnSync(process.execPath, ["bin/taste.mjs", ...args], { encoding: "utf8", env: { ...process.env, POSTWEFT_HOME: home } });
  assert.match(run().stdout, /Nothing yet/);
  assert.match(run("add", "letter-tall", "too much\nat once", "--liked").stderr, /What were they looking at/);
  assert.match(run("add", "letter-tall", "too much", "the crowd at 9 s").stderr, /--liked or --disliked/);
  assert.match(run("add", "a", "b", "c", "--liked", "--disliked").stderr, /two reactions are two lines/);
  assert.match(run("forget").stderr, /Unknown step/);
  assert.equal(run("add", "letter-tall", "too much\nat once", "the crowd at 9 s: one thing at a time", "--disliked").status, 0);
  assert.equal(run("add", "letter-tall", "the dog!", "a small figure with a job", "--liked").status, 0);
  const dir = join(home, "reviews/letter/films");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "letter-tall.json"), JSON.stringify({ film: "letter-tall", notes: [
    { id: "n1", at: 4.2, text: "a bit faster", date: "2026-01-01T10:00:00Z", done: "starts 0.3 s earlier" }, { id: "n2", at: 9, text: "who is that?", date: "2026-01-02T10:00:00Z" }] }));
  const out = run().stdout;
  assert.match(out, /letter-tall · did not like: "too much at once" → the crowd at 9 s: one thing at a time/);
  assert.match(out, /letter-tall · liked: "the dog!"/);
  assert.ok(out.indexOf("who is that?") < out.indexOf('4.2 s: "a bit faster" → starts 0.3 s earlier'), "the newest note comes first");
  const kept = readFileSync(join(home, "taste.md"), "utf8");
  assert.equal(kept.match(/^# /gm).length, 1);
  assert.equal(statSync(join(home, "taste.md")).mode & 0o077, 0, "for the user alone");
});
