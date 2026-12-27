// Word-by-word captions from the voice-over. Uses the word times of Edge TTS or Ahenk when faster-whisper is unavailable
// or when timeline.mjs exports CAPTION_SOURCE = "tts". CAPTION_SOURCE = "gemini" uses Gemini Transcribe 1 instead
// (GEMINI_API_KEY; names, brands and numbers in the script plus CAPTION_VOCAB = ["..."] are sent as custom
// vocabulary). It is a paid API call (about $0.003 per minute of audio); results are cached per WAV.
//   node video/captions.mjs <video-dir> [language]     -> <video-dir>/captions.json (capture.mjs draws it)
// Every LINES[i] in timeline.mjs with a "text" and a voice/<i>.wav file is aligned. Only the known script is shown on
// screen: speech recognition is used for timing only, so it can never put invented words in the captions.
// Skipped by default: line 0 (set CAPTION_HOOK = true to include), lines with "file" or "sfx", lines at/after END
// (set CAPTION_CLOSING = true to include), and everything if <video-dir>/no-captions exists.
// Set CAPTION_SPLIT_SENTENCES = true to prevent two sentences from sharing a caption strip.
// Caption position: "top" in captions.json (defaults to a position based on frame height, kept if edited).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { resolveCaptionLang, resolveCaptionStyle, resolveCaptionTop, resolveVideoDimensions } from "../lib/video.mjs";
import { transcribeWords, vocabularyFor, transcribeModel } from "../lib/transcribe.mjs";
import { env } from "../lib/envfile.mjs";

const V = resolve(process.argv[2] || ".");
const out = join(V, "captions.json");
if (existsSync(join(V, "no-captions"))) process.exit(0);
const PY = process.env.PYTHON || "python3", SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "word_times.py");
const legacyCache = join(homedir(), ".cache/social-autopilot-captions");
const CACHE = existsSync(legacyCache) ? legacyCache : join(homedir(), ".cache/postweft-captions");
const M = await import(pathToFileURL(join(V, "timeline.mjs")).href + "?" + Date.now());
const { height } = resolveVideoDimensions(M);
const LANG = resolveCaptionLang(M, process.argv[3], process.env.CAPTION_LANG);
const old = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : {};
const norm = (x) => x.toLocaleLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}]/gu, "");
const words = [];
let useWhisper;

function readTtsTimings(file, text) {
  try {
    const meta = JSON.parse(readFileSync(file, "utf8"));
    if (meta?.text !== text || !Array.isArray(meta.timings)) return [];
    return meta.timings.filter((word) => typeof word?.w === "string" && word.w.trim()
      && Number.isFinite(word.a) && Number.isFinite(word.b) && word.a >= 0 && word.b >= word.a);
  } catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    return [];
  }
}

for (const [i, l] of (M.LINES || []).entries()) {
  if ((i === 0 && !M.CAPTION_HOOK) || !l.text || l.file || l.sfx) continue;
  if (!M.CAPTION_CLOSING && M.END != null && l.at >= M.END) continue;
  const wav = join(V, "voice", i + ".wav");
  const hlSet = new Set((l.hl || []).map(norm));
  const useScriptTiming = M.CAPTION_SOURCE === "script" || (!existsSync(wav) && Number.isFinite(l.until) && l.until > l.at);
  if (useScriptTiming) {
    const known = l.text.split(/\s+/).filter(Boolean);
    if (!known.length) continue;
    const dur = Math.max(0.4, (Number.isFinite(l.until) && l.until > l.at ? l.until - l.at : known.length * 0.34));
    const total = known.reduce((acc, x) => acc + x.length + 1.5, 0);
    let t = l.at;
    let sub = 0;
    known.forEach((x) => {
      const d = dur * (x.length + 1.5) / total;
      const segId = M.CAPTION_SPLIT_SENTENCES ? `${i}.${sub}` : i;
      const entry = { w: x, a: +t.toFixed(2), b: +(t + d).toFixed(2), s: segId };
      if (hlSet.has(norm(x))) entry.hl = true;
      words.push(entry);
      t += d;
      if (M.CAPTION_SPLIT_SENTENCES && /[.?!;…]+$/.test(x.trim())) sub++;
    });
    continue;
  }
  if (!existsSync(wav)) continue;
  useWhisper ??= M.CAPTION_SOURCE !== "tts" && M.CAPTION_SOURCE !== "gemini"
    && spawnSync(PY, ["-c", "import faster_whisper"], { stdio: "ignore" }).status === 0;
  let heard;
  if (M.CAPTION_SOURCE === "gemini") {
    mkdirSync(CACHE, { recursive: true });
    const audio = readFileSync(wav), vocabulary = vocabularyFor([l.text], M.CAPTION_VOCAB);
    const key = createHash("md5").update(transcribeModel).update(audio).update(LANG || "").update(JSON.stringify(vocabulary)).digest("hex");
    const cf = join(CACHE, "gemini-" + key + ".json");
    if (!existsSync(cf)) {
      try {
        writeFileSync(cf, JSON.stringify(await transcribeWords(audio, { apiKey: env.GEMINI_API_KEY, language: LANG, vocabulary })));
      } catch (error) {
        console.error(`captions: line ${i}: ${error.message}; timing spread by word length`);
      }
    }
    heard = existsSync(cf) ? JSON.parse(readFileSync(cf, "utf8")) : [];
  } else if (useWhisper) {
    mkdirSync(CACHE, { recursive: true });
    const key = createHash("md5").update(readFileSync(wav)).update(LANG).digest("hex"), cf = join(CACHE, key + ".json");
    if (!existsSync(cf)) writeFileSync(cf, execFileSync(PY, [SCRIPT, wav, l.text, LANG], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
    heard = JSON.parse(readFileSync(cf, "utf8"));
  } else {
    heard = readTtsTimings(join(V, "voice", i + ".json"), l.text);
    if (!heard.length) continue;
  }
  const known = l.text.split(/\s+/).filter(Boolean), z = known.map(() => null);
  let k = 0;
  for (let n = 0; n < known.length; n++)
    for (let m = k; m < Math.min(heard.length, k + 4); m++)
      if (norm(heard[m].w) === norm(known[n])) { z[n] = [heard[m].a, heard[m].b]; k = m + 1; break; }
  if (!z.some(Boolean)) {
    // nothing matched: spread the words over the speech by length
    const total = known.reduce((t, x) => t + x.length + 1, 0), dur = Math.max(1, (heard.at(-1)?.b ?? known.length * 0.4) - (heard[0]?.a ?? 0));
    let t = heard[0]?.a ?? 0; known.forEach((x, n) => { const d = dur * (x.length + 1) / total; z[n] = [t, t + d]; t += d; });
  } else {
    // unmatched runs share the gap up to the next matched word, by length
    for (let n = 0; n < known.length; n++) {
      if (z[n]) continue;
      let e = n; while (e < known.length && !z[e]) e++;
      const prev = z.slice(0, n).filter(Boolean).at(-1), a = prev ? prev[1] : (e < known.length ? Math.min(z[e][0], 0) : 0);
      const b = e < known.length ? z[e][1] : a + 0.4 * (e - n), group = known.slice(n, Math.min(e + 1, known.length));
      const total = group.reduce((t, x) => t + x.length + 1, 0); let t = a;
      group.forEach((x, q) => { const d = (b - a) * (x.length + 1) / total; z[n + q] = [t, t + d]; t += d; });
      n = e;
    }
  }
  const s = z[0][0]; // build.sh trims leading silence, so the first word starts at l.at
  let sub = 0;
  known.forEach((x, n) => {
    const segId = M.CAPTION_SPLIT_SENTENCES ? `${i}.${sub}` : i;
    const entry = { w: x, a: +(l.at + z[n][0] - s).toFixed(2), b: +(l.at + z[n][1] - s).toFixed(2), s: segId };
    if (hlSet.has(norm(x))) entry.hl = true;
    words.push(entry);
    if (M.CAPTION_SPLIT_SENTENCES && /[.?!;…]+$/.test(x.trim())) sub++;
  });
}
writeFileSync(out, JSON.stringify({
  top: resolveCaptionTop(M, old, height),
  style: old.style ?? resolveCaptionStyle(M),
  end: M.CAPTION_CLOSING ? null : (M.END ?? null),
  words,
}));
console.log("captions:", words.length, "words");
