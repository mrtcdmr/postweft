// Ahenk Cep: an open Turkish voice that speaks on this computer (video/ahenk.py), with the time of every word
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { HOME } from "./data-home.mjs";

const installDir = fileURLToPath(new URL("../work/ahenk/", import.meta.url));
const script = fileURLToPath(new URL("../video/ahenk.py", import.meta.url));
const STYLES = ["neutral", "calm", "cheerful", "empathetic", "sad", "angry", "surprised"];

function options(settings, lang = "") {
  const home = settings.ahenkDir ? resolve(HOME, settings.ahenkDir) : installDir;
  const python = join(home, "venv/bin/python");
  const { style = "neutral", speed = 1, seed = 0 } = settings;
  if (lang && !/^tr(?![a-z])/i.test(lang)) {
    throw new Error(`Ahenk speaks Turkish only and this video is in "${lang}": give that language its own voice in voice.voices`);
  }
  if (!STYLES.includes(style)) throw new Error(`voice.style must be one of ${STYLES.join(", ")} for Ahenk`);
  if (!Number.isFinite(speed) || speed < 0.5 || speed > 2) throw new Error("voice.speed must be 0.5 to 2 for Ahenk");
  if (!Number.isSafeInteger(seed) || seed < 0) throw new Error("voice.seed must be 0, 1, 2 … for Ahenk");
  if (!existsSync(python)) throw new Error("Ahenk is not installed. Run bash video/install-ahenk.sh");
  return { python, home, args: ["--style", style, "--speed", String(speed), "--seed", String(seed)] };
}

export function checkAhenk(settings) {
  const { python, home } = options(settings);
  const { status, stderr } = spawnSync(python, [script, "--home", home, "--check"], { encoding: "utf8", timeout: 30000 });
  if (status !== 0) throw new Error(stderr?.trim().split("\n").at(-1) || "Ahenk could not run. Run bash video/install-ahenk.sh");
}

export function ahenkVoice(settings, text, lang) {
  const { python, home, args } = options(settings, lang);
  const dir = mkdtempSync(join(tmpdir(), "postweft-ahenk-"));
  try {
    const out = join(dir, "line.wav");
    try {
      execFileSync(python, [script, "-", out, "--home", home, ...args], { input: text, stdio: ["pipe", "ignore", "pipe"], timeout: 300000 });
    } catch (e) {
      throw new Error(String(e.stderr || "").trim().split("\n").at(-1) || `Ahenk could not run: ${e.message}`);
    }
    const buf = readFileSync(out);
    if (buf.length <= 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
      throw new Error("Ahenk returned no WAV audio");
    }
    const timings = JSON.parse(readFileSync(join(dir, "line.json"), "utf8")).map(({ word, start, end }) => ({ w: word, a: start, b: end }));
    return { buf, timings };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
