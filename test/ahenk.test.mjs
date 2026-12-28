import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { resolveVoiceSettings } from "../lib/video.mjs";

const PYTHON = process.env.PYTHON || "python3";
const has = (cmd, arg) => spawnSync(cmd, [arg], { stdio: "ignore" }).status === 0;

function tone(seconds, rate = 48000, loud = 9000) { // 16-bit WAV
  const pcm = Buffer.alloc(Math.round(seconds * rate) * 2);
  for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(Math.round(loud * Math.sin(i * 0.06)), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF"); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

// A data directory in which the program of the voice is a small script: it notes how it was called and copies a sound
function setup(t, voice = {}, { installed = true } = {}) {
  const home = mkdtempSync(join(tmpdir(), "pw-ahenk-")), video = join(home, "clip"), bin = join(home, "ahenk/venv/bin");
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(video);
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(home, "config.json"), JSON.stringify({ brand: { name: "Demo" }, voice: { provider: "ahenk", ahenkDir: "ahenk", ...voice } }));
  writeFileSync(join(home, "a.wav"), tone(1.5));
  writeFileSync(join(home, "a.json"), JSON.stringify([{ word: "Fiyat", start: 0.1, end: 0.5 }, { word: "%20", start: 0.5, end: 0.9 }, { word: "indi!", start: 0.95, end: 1.4 }]));
  if (installed) writeFileSync(join(bin, "python"), `#!/bin/sh\necho "$@" >> "${home}/calls"\n[ "$4" = "--check" ] && exit 0\ncat > "${home}/said"\ncp "${home}/a.wav" "$3"\ncp "${home}/a.json" "\${3%.wav}.json"\n`);
  if (installed) chmodSync(join(bin, "python"), 0o755);
  const env = { ...process.env, POSTWEFT_HOME: home, PYTHON: join(home, "no-python") };
  const run = (script, lang = "tr") => {
    writeFileSync(join(video, "timeline.mjs"), `export const LANG = "${lang}", DURATION = 3, CAPTION_HOOK = true;\nexport const LINES = [{ at: 0.4, text: "Fiyat %20 indi!" }];\n`);
    return spawnSync(process.execPath, [script, video], { env, encoding: "utf8" });
  };
  return { home, video, run, env };
}

test("ahenk: speaks a line on this computer and gives the captions the time of every word", (t) => {
  const s = setup(t, { style: "calm", speed: 1.1 });
  assert.equal(s.run("video/voice.mjs").status, 0);
  assert.match(readFileSync(join(s.home, "calls"), "utf8"), /ahenk\.py - \S+line\.wav --home \S+ahenk --style calm --speed 1\.1 --seed 0\n$/);
  assert.equal(readFileSync(join(s.home, "said"), "utf8"), "Fiyat %20 indi!", "the text goes in by the standard input");
  assert.deepEqual(readFileSync(join(s.video, "voice/0.wav")), readFileSync(join(s.home, "a.wav")));
  assert.deepEqual(JSON.parse(readFileSync(join(s.video, "voice/0.json"), "utf8")).timings[1], { w: "%20", a: 0.5, b: 0.9 });
  assert.equal(s.run("video/captions.mjs").status, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(s.video, "captions.json"), "utf8")).words.map(({ w, a, b }) => [w, a, b]), [["Fiyat", 0.4, 0.8], ["%20", 0.8, 1.2], ["indi!", 1.25, 1.7]]);
  s.run("video/voice.mjs");
  assert.equal(readFileSync(join(s.home, "calls"), "utf8").trim().split("\n").length, 1, "the same line is not made again");
});

test("ahenk: says what is wrong instead of reading English or asking a program that is not there", (t) => {
  assert.match(setup(t).run("video/voice.mjs", "en").stderr, /Ahenk speaks Turkish only and this video is in "en"/);
  assert.match(setup(t, { style: "happy" }).run("video/voice.mjs").stderr, /voice\.style must be one of neutral, calm/);
  assert.match(setup(t, { speed: 3 }).run("video/voice.mjs").stderr, /voice\.speed must be 0\.5 to 2/);
  assert.match(setup(t, {}, { installed: false }).run("video/voice.mjs").stderr, /Run bash video\/install-ahenk\.sh/);
  const check = (s) => spawnSync(process.execPath, ["bin/setup-check.mjs"], { env: s.env, encoding: "utf8" }).stdout;
  assert.match(check(setup(t)), /ok +voice-over: ahenk/);
  const both = { provider: "edge-tts", voices: { en: "en-US-AndrewNeural", tr: { provider: "ahenk", style: "calm" } } };
  assert.match(check(setup(t, both, { installed: false })), /MISSING +voice-over \(ahenk\)/, "also when only one language uses it");
  assert.equal(resolveVoiceSettings(both, { LANG: "tr" }).provider, "ahenk");
  assert.equal(resolveVoiceSettings({ provider: "ahenk", voices: { tr: "calm" } }, { LANG: "tr" }).style, "calm");
});

const python = (t, code) => {
  if (!has(PYTHON, "--version")) return t.skip("needs Python 3");
  const r = spawnSync(PYTHON, ["-B", "-c", `import json, sys\nsys.path.insert(0, "video")\nimport ahenk\n${code}`], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

test("ahenk: a word is shown as it is written, for as long as it is read", (t) => {
  const out = python(t, `
heard = [("ücret", 0, 0.4), ("bin", 0.5, 0.7), ("iki", 0.7, 0.9), ("yüz", 0.9, 1.1), ("lira", 1.1, 1.5), ("i̇stanbul'da", 1.8, 2.4), ("ılık", 2.5, 2.8)]
print(json.dumps(ahenk.written("Ücret 1.200 TL, – İstanbul'da ILIK", heard)))
print(json.dumps(ahenk.written("%20'si", [("yüzde", 0, 0.5), ("yirmisi", 0.5, 1)])))`);
  if (!out) return;
  const [rows, percent] = out.trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(rows.map((r) => r[0]), ["Ücret", "1.200", "TL,", "–", "İstanbul'da", "ILIK"]);
  assert.deepEqual([rows[0][2], rows[1][1], rows[4][1], rows[5][2]], [0.4, 0.5, 1.8, 2.8]);
  assert.ok(rows.every((r, i) => r[2] >= r[1] && (!i || r[1] >= rows[i - 1][1])), JSON.stringify(rows));
  assert.deepEqual(percent, [["%20'si", 0, 1]]);
});

test("ahenk: the installation takes only the files that it knows", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pw-ahenk-get-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const out = python(t, `
import hashlib
from pathlib import Path
here = Path(${JSON.stringify(dir)})
(here / "from").mkdir()
(here / "from/a.py").write_bytes(b"print(1)")
(here / "from/text.f16.onnx").write_bytes(b"graph")
put = lambda name, sha: (here / "from/ahenk-cep.json").write_text(json.dumps({"files": {"text": {"f16": {"file": name, "sha256": sha}}}}))
ahenk.FILES = {"a.py": hashlib.sha1(b"blob 8\\0print(1)").hexdigest()}
get = lambda to, listed=None: ahenk.get(here / to, f"file://{here}/from/", f"file://{here}/from/", listed or ahenk.git((here / "from/ahenk-cep.json").read_bytes()))
put("text.f16.onnx", hashlib.sha256(b"graph").hexdigest())
get("good")
print(sorted(str(f.relative_to(here / "good")) for f in (here / "good").rglob("*.*")))
for to, name, sha, listed in (("changed", "text.f16.onnx", "0" * 64, None), ("outside", "../../x.onnx", "", None), ("another", "text.f16.onnx", "", ahenk.LIST)):
    put(name, sha)
    try:
        get(to, listed)
    except SystemExit as e:
        print(e)
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
answers, waits, ahenk.time.sleep = [429, 503, 200, 404], [], lambda s: waits.append(s)
class Site(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(answers.pop(0)); self.end_headers(); self.wfile.write(b"voice")
    log_message = lambda *a: None
site = HTTPServer(("127.0.0.1", 0), Site)
threading.Thread(target=site.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{site.server_port}/a"
print(ahenk.download(url, lambda d: d == b"voice"), waits)
try:
    ahenk.download(url, lambda d: True)
except SystemExit as e:
    print(e, waits)`);
  if (!out) return;
  const [good, changed, outside, another, busy, gone] = out.trim().split("\n");
  assert.equal(good, "['code/a.py', 'voice/ahenk-cep.json', 'voice/text.f16.onnx']");
  assert.match(changed, /is not the file it should be/);
  assert.match(outside, /odd file name/);
  assert.match(another, /ahenk-cep\.json is not the file it should be/, "nor another list of files than the one that was tried out");
  assert.equal(busy, "b'voice' [2, 10]", "a busy site is asked again a little later");
  assert.match(gone, /cannot get http\S+: HTTP Error 404: \S+ \S+ \[2, 10\]$/, "but not for a file that is not there");
});

test("compare-voices: every voice in turn, equally loud, with its name", (t) => {
  let browser;
  try { browser = createRequire(import.meta.url)("playwright").chromium.executablePath(); } catch {}
  if (!has("ffmpeg", "-version") || !existsSync(browser || "")) return t.skip("needs ffmpeg, and the browser of Playwright: npx playwright install chromium");
  const s = setup(t), out = join(s.home, "voices.mp4");
  writeFileSync(join(s.home, "quiet.wav"), tone(1.2, 24000, 900));
  const run = (...voices) => spawnSync(process.execPath, [resolve("video/compare-voices.mjs"), "Merhaba <b>!", ...voices, "--out", out], { env: s.env, encoding: "utf8" });
  const r = run("ahenk:calm", `Bizim ses=${join(s.home, "quiet.wav")}`);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /0:00 {2}1\. ahenk · calm\n0:02 {2}2\. Bizim ses\n/);
  const pcm = spawnSync("ffmpeg", ["-v", "error", "-i", out, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], { maxBuffer: 1 << 24 }).stdout;
  const level = (a, b) => 20 * Math.log10(Math.sqrt(Array.from({ length: (b - a) * 8000 }, (_, i) => pcm.readInt16LE(Math.round(a * 8000 + i) * 2) ** 2).reduce((x, y) => x + y) / ((b - a) * 8000)));
  assert.ok(Math.abs(level(1, 1.75) - level(3.75, 4.5)) < 1, `${level(1, 1.75)} and ${level(3.75, 4.5)} dB`);
  assert.match(run("elevenlabs").stderr, /elevenlabs: use ahenk, edge-tts, piper, command, or NAME=file/);
});
