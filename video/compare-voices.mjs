#!/usr/bin/env node
// One text in several voices, one after another and equally loud, as a video that shows whose turn it is. For choosing a
// voice, or for hearing whether a free one is good enough.
//   node video/compare-voices.mjs "Merhaba! …" [VOICE ...] [--lang tr] [--out work/voices.mp4]
// VOICE is a free one: ahenk, ahenk:calm, edge-tts:tr-TR-AhmetNeural, piper:tr_TR-dfki-medium, "command:my-tts --output {out}".
// Or a recording that is already there, with a name: "ElevenLabs=work/launch/voice/1.wav". Paid voices are not asked here,
// because every paid line needs a quote first: say the same text in the usual way and name the file.
// Without VOICE: the voice of config.json if it is free, and Ahenk for Turkish.
// On the phone: node bin/review.mjs voices --film work/voices.mp4
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { HOME } from "../lib/data-home.mjs";
import { resolveVoiceSettings } from "../lib/video.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), ffmpeg = process.env.FFMPEG || "ffmpeg", RATE = 48000;
const SETTING = { ahenk: "style", "edge-tts": "voice", piper: "model", command: "command" };
const { values, positionals: [text, ...asked] } = parseArgs({
  allowPositionals: true, options: { lang: { type: "string", default: "tr" }, out: { type: "string", default: join(ROOT, "work/voices.mp4") } },
});
if (!text) throw new Error('Usage: node video/compare-voices.mjs "text" [ahenk] [edge-tts:VOICE] [piper:MODEL] [NAME=recording.mp3] [--lang tr]');

function voices() {
  if (asked.length) return asked;
  const file = join(HOME, "config.json");
  const now = resolveVoiceSettings(existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).voice : {}, { LANG: values.lang });
  const own = SETTING[now.provider] && now.provider !== "ahenk" ? [`${now.provider}:${now[SETTING[now.provider]] ?? ""}`] : [];
  if (now.provider && now.provider !== "none" && !SETTING[now.provider]) console.warn(`${now.provider} costs money: add a recording of it as NAME=file`);
  return [...own, ...(values.lang.startsWith("tr") ? ["ahenk"] : [])];
}

function recording(voice, dir) { // -> { name, file }
  const [, name, file] = /^([^=:]+)=(.+)$/.exec(voice) || [];
  if (file || (extname(voice) && existsSync(voice))) return { name: name || basename(voice, extname(voice)), file: resolve(file || voice) };
  const [provider, ...rest] = voice.split(":"), how = rest.join(":");
  if (!SETTING[provider]) throw new Error(`${voice}: use ${Object.keys(SETTING).join(", ")}, or NAME=file for a recording`);
  mkdirSync(dir);
  writeFileSync(join(dir, "timeline.mjs"), `export const LANG = ${JSON.stringify(values.lang)};
export const VOICE = ${JSON.stringify({ provider, ...(how ? { [SETTING[provider]]: how } : {}) })};
export const LINES = [{ at: 0, text: ${JSON.stringify(text)} }];\n`);
  const { status, stderr } = spawnSync(process.execPath, [join(ROOT, "video/voice.mjs"), dir], { encoding: "utf8" });
  if (status !== 0) throw new Error(`${voice}: ${/Error: (.*)/.exec(stderr)?.[1] || stderr.trim()}`);
  return { name: provider === "command" ? "command" : [provider, how].filter(Boolean).join(" · "), file: join(dir, "voice/0.wav") };
}

function samples(file) { // as it is, only louder or softer
  const run = (args) => spawnSync(ffmpeg, ["-hide_banner", "-nostdin", "-i", file, ...args], { maxBuffer: 1 << 28 });
  const heard = run(["-af", "loudnorm=print_format=json", "-f", "null", "-"]).stderr.toString();
  const level = Number(/"input_i" : "(-?[\d.]+)"/.exec(heard)?.[1]), peak = Number(/"input_tp" : "(-?[\d.]+)"/.exec(heard)?.[1]);
  if (!Number.isFinite(level)) throw new Error(`${file}: no sound in it`);
  return { peak: peak - level, pcm: (gain) => run(["-af", `volume=${gain - level}dB`, "-f", "s16le", "-ar", String(RATE), "-ac", "1", "pipe:1"]).stdout };
}

const page = (list, i) => `<body style="margin:0;width:1080px;height:1080px;box-sizing:border-box;padding:90px;background:#f4f2ee;color:#22252b;font:500 40px/1.45 system-ui,sans-serif;display:flex;flex-direction:column;justify-content:space-between">
<div>${list.map(({ name }, k) => `<div style="font-size:52px;padding:16px 28px;border-radius:18px;${k === i ? "background:#22252b;color:#fff" : "opacity:.35"}">${k + 1}. ${esc(name)}</div>`).join("")}</div><div>${esc(text)}</div>`;
const esc = (s) => s.replace(/[&<]/g, (c) => ({ "&": "&amp;", "<": "&lt;" })[c]);

const dir = mkdtempSync(join(tmpdir(), "postweft-voices-"));
let browser;
try {
  const list = voices().map((v, i) => recording(v, join(dir, String(i))));
  if (!list.length) throw new Error("Which voices? See the top of video/compare-voices.mjs");
  const sound = list.map(({ file }) => samples(file));
  const loud = Math.min(-16, ...sound.map((s) => -1 - s.peak)); // all of them as loud as the one with the highest peaks can be
  browser = await chromium.launch();
  const view = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
  const track = [], shown = [];
  let t = 0;
  for (const [i, { name }] of list.entries()) {
    const pcm = sound[i].pcm(loud), seconds = 0.6 + pcm.length / 2 / RATE + 0.8;
    track.push(Buffer.alloc(0.6 * RATE * 2), pcm, Buffer.alloc(0.8 * RATE * 2));
    await view.setContent(page(list, i));
    await view.screenshot({ path: join(dir, `${i}.png`) });
    shown.push(`file '${i}.png'\nduration ${seconds}`);
    console.log(`${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}  ${i + 1}. ${name}`);
    t += seconds;
  }
  writeFileSync(join(dir, "track.pcm"), Buffer.concat(track));
  writeFileSync(join(dir, "list.txt"), [...shown, `file '${list.length - 1}.png'`].join("\n"));
  mkdirSync(dirname(resolve(values.out)), { recursive: true });
  execFileSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-i", join(dir, "list.txt"),
    "-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", join(dir, "track.pcm"), "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-c:a", "aac",
    "-b:a", "192k", "-t", t.toFixed(3), "-movflags", "+faststart", resolve(values.out)], { stdio: ["ignore", "ignore", "inherit"] });
  console.log(`${resolve(values.out)}  (${t.toFixed(1)} s)`);
} finally {
  await browser?.close();
  rmSync(dir, { recursive: true, force: true });
}
