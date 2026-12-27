// Voice-over: turns every LINES[i].text in timeline.mjs into <video-dir>/voice/<i>.wav with the text-to-speech service
// you choose. build.sh runs it automatically; you can also run it alone to listen first:
//   node video/voice.mjs <video-dir> [--force] [--quote | --approve ID]
// Include --force in both the quote and approval to regenerate paid audio.
//
// Settings: "voice" in config.json (data directory), overridden per language by "voice.voices" + `export const LANG = "tr"`
// in timeline.mjs, and per video by `export const VOICE = {...}` in timeline.mjs.
//   { "provider": "elevenlabs", "voiceId": "...", "model": "eleven_multilingual_v2", "speed": 1.0 }
//   { "provider": "openai", "voice": "alloy", "model": "gpt-4o-mini-tts", "instructions": "warm, upbeat", "speed": 1.0 }
//   { "provider": "gemini", "voice": "Kore", "model": "gemini-3.8-flash-tts", "instructions": "warm, upbeat" }  (voice may be a designed voice_... ID)
//   { "provider": "piper", "model": "en_US-lessac-medium", "speed": 1.0 }
//   { "provider": "ahenk", "style": "neutral", "speed": 1.0 }  (Turkish only, on this computer: video/install-ahenk.sh)
//   { "provider": "edge-tts", "voice": "en-US-AndrewNeural", "voices": { "en": "en-US-AndrewNeural", "tr": "tr-TR-AhmetNeural" }, "speed": 1.0 }
//   { "provider": "command", "command": "my-tts --output {out}" }  (text on stdin)
//   { "provider": "none" }  -> no voice (or simply no "voice" setting); you can still drop your own recordings in voice/
// Keys go in the .env file of the data directory (or the environment): ELEVENLABS_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY.
// voice/<i>.json tracks changes to the text and voice settings, plus subtitle timings for Edge TTS and Ahenk.
// Existing Edge TTS audio can be refreshed to add timings. A .wav without .json is a manual recording.
import { readFileSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { paidDigest, paidDirectory, readPaidFile, runPaid, withPaidLock, writePaidFile } from "../lib/paid.mjs";
import { HOME } from "../lib/data-home.mjs";
import { piperVoice } from "../lib/piper.mjs";
import { ahenkVoice } from "../lib/ahenk.mjs";
import { INTERACTIONS_URL, isWav, outputMedia, postGemini } from "../lib/interactions.mjs";
import { resolveVoiceSettings, edgeTtsPcm, trimmedWavSeconds } from "../lib/video.mjs";

const args = process.argv.slice(2);
let dir, force = false, quote = false, approve;
for (const arg of args) {
  if (approve === null) {
    if (!/^[a-f0-9]{64}$/.test(arg)) throw new Error("--approve requires a quote ID");
    approve = arg;
  } else if (arg === "--approve" && approve === undefined) approve = null;
  else if (arg === "--force") force = true;
  else if (arg === "--quote") quote = true;
  else if (!arg.startsWith("-") && !dir) dir = arg;
  else throw new Error("Usage: node video/voice.mjs DIR [--force] [--quote | --approve ID]");
}
if (approve === null || (quote && approve)) throw new Error("Use --quote or --approve ID");
const V = realpathSync(resolve(dir || "."));
function readConfig(file) {
  if (!existsSync(file)) return {};
  try { return JSON.parse(readFileSync(file, "utf8")); }
  catch { throw new Error("Could not read voice configuration JSON"); }
}
const env = { ...Object.fromEntries((existsSync(join(HOME, ".env")) ? readFileSync(join(HOME, ".env"), "utf8") : "").split("\n")
  .filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()])), ...process.env };
const M = await import(pathToFileURL(join(V, "timeline.mjs")).href + "?" + Date.now());
const S = resolveVoiceSettings(readConfig(join(HOME, "config.json")).voice || {}, M);


// 16-bit mono PCM -> WAV file
function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
// length of a WAV in seconds (reads the header)
function seconds(buf) {
  const rate = buf.readUInt32LE(24), bytes = buf.readUInt32LE(28);
  let i = 12;
  while (i < buf.length - 8) { const id = buf.toString("ascii", i, i + 4), n = buf.readUInt32LE(i + 4); if (id === "data") return Math.min(n, buf.length - i - 8) / bytes; i += 8 + n; }
  return buf.length / (rate * 2);
}
const need = (k) => { if (!env[k]) throw new Error(`${k} missing (put it in ${join(HOME, ".env")})`); return env[k]; };
const paidKeys = new Map([
  ["elevenlabs", "ELEVENLABS_API_KEY"], ["openai", "OPENAI_API_KEY"], ["gemini", "GEMINI_API_KEY"],
]);

function pcmWav(pcm) {
  if (!pcm.length || pcm.length % 2) throw new Error("Invalid 16-bit PCM");
  return wav(pcm, 24000);
}

function checkedWav(bytes) {
  if (bytes.length < 44 || bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.toString("ascii", 8, 12) !== "WAVE") throw new Error("Invalid WAV header");
  const declared = bytes.readUInt32LE(4);
  const end = declared === 0xffffffff ? bytes.length : declared + 8;
  if (end !== bytes.length) throw new Error("Truncated or malformed WAV");
  let alignment = 0, audio = false;
  for (let offset = 12; offset + 8 <= end;) {
    const kind = bytes.toString("ascii", offset, offset + 4);
    const start = offset + 8;
    const length = bytes.readUInt32LE(offset + 4);
    const size = kind === "data" && length === 0xffffffff ? end - start : length;
    offset = start + size + (size % 2);
    if (offset > end) throw new Error("Truncated WAV chunk");
    if (kind === "fmt " && size >= 16) {
      const channels = bytes.readUInt16LE(start + 2);
      const rate = bytes.readUInt32LE(start + 4);
      alignment = bytes.readUInt16LE(start + 12);
      if (bytes.readUInt16LE(start) !== 1 || !channels || !rate ||
          bytes.readUInt16LE(start + 14) !== 16 || alignment !== channels * 2 ||
          bytes.readUInt32LE(start + 8) !== rate * alignment) throw new Error("Invalid PCM format");
    }
    if (kind === "data") {
      if (!alignment || !size || size % alignment) throw new Error("Invalid WAV audio");
      audio = true;
    }
  }
  if (!audio) throw new Error("WAV contains no audio");
  return bytes;
}

const PROVIDERS = {
  async elevenlabs(text) {
    if (!S.voiceId) throw new Error('voice.voiceId is required for ElevenLabs');
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(S.voiceId)}?output_format=pcm_24000`, {
      method: "POST", redirect: "error",
      headers: { "xi-api-key": need("ELEVENLABS_API_KEY"), "content-type": "application/json" },
      body: JSON.stringify({ text, model_id: S.model || "eleven_multilingual_v2", ...(S.language ? { language_code: S.language } : {}),
        ...(S.speed || S.stability != null ? { voice_settings: { ...(S.speed ? { speed: S.speed } : {}), ...(S.stability != null ? { stability: S.stability } : {}) } } : {}) }),
    });
    const type = r.headers.get("content-type");
    if (!r.ok || (type && !/^(?:audio\/(?:pcm|x-pcm|l16)|(?:application|binary)\/octet-stream)(?:;|$)/i.test(type))) {
      throw new Error("ElevenLabs returned no PCM audio");
    }
    return { buf: pcmWav(Buffer.from(await r.arrayBuffer())) };
  },
  async openai(text) {
    const r = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST", redirect: "error",
      headers: { authorization: "Bearer " + need("OPENAI_API_KEY"), "content-type": "application/json" },
      body: JSON.stringify({ model: S.model || "gpt-4o-mini-tts", voice: S.voice || "alloy", input: text, response_format: "wav",
        ...(S.instructions ? { instructions: S.instructions } : {}), ...(S.speed ? { speed: S.speed } : {}) }),
    });
    if (!r.ok) throw new Error("OpenAI returned no WAV audio");
    return { buf: Buffer.from(await r.arrayBuffer()) };
  },
  async gemini(text) {
    // Gemini 3.8 TTS on the Interactions API. "voice" is a prebuilt voice name (Kore, Puck...) or a designed voice ID
    // (voice_...). "instructions" becomes the delivery style; the text itself is read verbatim.
    const interaction = await postGemini(INTERACTIONS_URL, {
      model: S.model || "gemini-3.8-flash-tts",
      input: [{ type: "user_input", content: [{ type: "text", text,
        ...(S.instructions ? { annotations: [{ type: "speech_metadata", style: S.instructions }] } : {}) }] }],
      generation_config: { speech_config: [{ voice: S.voice || "Kore" }] },
      response_format: { type: "audio", mime_type: "audio/wav" },
      store: false,
    }, { apiKey: need("GEMINI_API_KEY"), timeout: 180000 }).catch(() => { throw new Error("Gemini returned no WAV audio"); });
    let audio;
    try { audio = outputMedia(interaction, "audio").bytes; } catch { throw new Error("Gemini returned no WAV audio"); }
    if (!isWav(audio)) throw new Error("Gemini returned no WAV audio");
    return { buf: audio };
  },
  piper(text) {
    return { buf: piperVoice(S, text) };
  },
  ahenk(text) {
    return ahenkVoice(S, text, M.LANG || M.CAPTION_LANG);
  },
  async "edge-tts"(text) {
    const { pcm, rateHz, timings } = await edgeTtsPcm(S, text, { withTimings: true });
    return { buf: wav(pcm, rateHz), timings };
  },
  async command(text, out) {
    if (!S.command) throw new Error('voice.command is empty');
    execSync(S.command.replaceAll("{out}", `'${out.replace(/'/g, `'\\''`)}'`), { input: text, stdio: ["pipe", "ignore", "inherit"] });
    return {}; // the command wrote the file itself
  },
};
const voiceDir = join(V, "voice");
const forceFile = join(voiceDir, ".paid-force.json");
const settings = JSON.stringify(S);
const disabled = !S.provider || S.provider === "none" || existsSync(join(V, "no-voice"));
const make = Object.hasOwn(PROVIDERS, S.provider) ? PROVIDERS[S.provider] : undefined;
let made = 0, problems = 0;

function checkLength(i, line, bytes) {
  made++;
  const len = trimmedWavSeconds(bytes) || seconds(bytes);
  const slot = line.until != null ? line.until - line.at : null;
  if (slot != null && len > slot + 0.15) {
    problems++;
    console.warn(`line ${i} is ${len.toFixed(1)} s but has ${slot.toFixed(1)} s: shorten the text, raise "speed", or move "until"`);
  }
}

function voiceLines() {
  paidDirectory(V, voiceDir);
  const rows = [];
  for (const [i, line] of (M.LINES || []).entries()) {
    if (!line.text || line.file || line.sfx) continue;
    const out = join(voiceDir, i + ".wav"), meta = join(voiceDir, i + ".json");
    const key = createHash("md5").update(line.text + "\n" + settings).digest("hex");
    const bytes = readPaidFile(out), metadata = readPaidFile(meta);
    let cached;
    if (metadata) {
      try { cached = JSON.parse(metadata); }
      catch { throw new Error(`Invalid voice metadata for line ${i}`); }
    }
    const digest = bytes && paidDigest(bytes);
    if (bytes && (!cached?.key || (cached.digest && cached.digest !== digest && cached.priorDigest !== digest))) {
      continue; // manual recording or a manual replacement of generated audio
    }
    rows.push({ i, line, out, meta, key, cached, digest, metadata: metadata && paidDigest(metadata) });
  }
  return rows;
}

async function freeVoice() {
  for (const row of voiceLines()) {
    const { i, line, out, meta, key, cached, digest } = row;
    const refreshTimings = !force && digest && cached?.key === key &&
      S.provider === "edge-tts" && !Array.isArray(cached.timings);
    if (!force && digest && cached?.key === key && !refreshTimings) continue;
    let result;
    try { result = await make(line.text, out); }
    catch (error) {
      if (!refreshTimings) throw new Error(`voice: line ${i} could not be made with ${S.provider}: ${error.message}`);
      console.warn(`voice: kept existing audio for line ${i} because Edge TTS could not refresh its timings`);
      continue;
    }
    if (result.buf) {
      if (!unchanged(out, digest) || !unchanged(meta, row.metadata)) {
        throw new Error(`Voice line ${i} changed during generation`);
      }
      writePaidFile(out, result.buf, { create: !digest });
    }
    writePaidFile(meta, JSON.stringify({ key, text: line.text, timings: result.timings }));
    checkLength(i, line, result.buf || readFileSync(out));
  }
}

function estimate(i, text) {
  const chars = [...text].length;
  let units;
  if (S.provider === "elevenlabs") {
    units = `${chars} input characters, about ${chars} credits at 1 credit/character (model and plan rates vary)`;
  } else if (S.provider === "openai" && ["tts-1", "tts-1-hd"].includes(S.model)) {
    units = `${chars} input characters (character-based billing)`;
  } else {
    const input = S.instructions ? `${S.instructions} ${text}` : text;
    const inputTokens = Math.ceil([...input].length / 4);
    const audioSeconds = Math.ceil(text.trim().split(/\s+/).length / (2.5 * (S.provider === "openai" ? S.speed || 1 : 1)));
    units = `about ${inputTokens} input text tokens and ${audioSeconds * 25} output audio tokens (4 characters/text token, 150 words/minute at 1×, 25 audio tokens/second)`;
  }
  const provider = { elevenlabs: "ElevenLabs", openai: "OpenAI", gemini: "Gemini" }[S.provider];
  return `${provider} voice line ${i}: ${units}`;
}

function unchanged(file, expected) {
  const bytes = readPaidFile(file);
  return (bytes && paidDigest(bytes)) === expected;
}

function installVoice(row) {
  const { i, line, out, meta, key, digest, metadata, job } = row;
  const bytes = checkedWav(readPaidFile(job.file));
  const next = paidDigest(bytes);
  if (!unchanged(out, digest) || !unchanged(meta, metadata)) {
    throw new Error(`Voice line ${i} changed during generation. Cached audio retained.`);
  }
  if (digest === next && row.cached?.paidKey === job.key && !Object.hasOwn(row.cached, "priorDigest")) return;
  const record = { key, text: line.text, digest: next, paidKey: job.key };
  if (digest !== next) {
    // An interrupted install can recognize the old WAV or the new WAV as ours.
    writePaidFile(meta, JSON.stringify({ ...record, priorDigest: digest ?? null }), { create: !metadata });
    if (!unchanged(out, digest)) throw new Error(`Voice line ${i} changed during installation. Cached audio retained.`);
    writePaidFile(out, bytes, { create: !digest });
  }
  writePaidFile(meta, JSON.stringify(record));
  checkLength(i, line, bytes);
}

async function paidVoice() {
  const rows = voiceLines();
  const forceBytes = force ? readPaidFile(forceFile) : undefined;
  const revision = forceBytes ? JSON.parse(forceBytes) : 0;
  if (!Number.isSafeInteger(revision) || revision < 0 || revision === Number.MAX_SAFE_INTEGER) {
    throw new Error("Invalid paid voice force revision");
  }
  const jobs = [];
  for (const row of rows) {
    const { i, line, key, cached, digest } = row;
    const requestedKey = paidDigest(JSON.stringify(["postweft-voice-v1", i, line.text, settings, force ? revision : null]));
    const incompleteInstall = !force && cached?.key === key && Object.hasOwn(cached, "priorDigest");
    // A default build can also finish an interrupted local install from --force.
    const jobKey = incompleteInstall ? cached.paidKey : requestedKey;
    if (typeof jobKey !== "string" || !/^[a-f0-9]{64}$/.test(jobKey)) {
      throw new Error(`Invalid paid cache key for voice line ${i}`);
    }
    if (!force && digest && cached?.key === key && cached.paidKey !== jobKey &&
        !Object.hasOwn(cached, "priorDigest")) continue; // legacy or force-generated cache
    row.job = {
      key: jobKey,
      file: join(voiceDir, ".paid-cache", jobKey + ".wav"),
      summary: estimate(i, line.text),
      generate: async () => checkedWav((await make(line.text)).buf),
    };
    jobs.push(row.job);
  }
  const options = { dir: V, jobs };
  const cost = await runPaid(options);
  if (quote) return console.log(JSON.stringify(cost));
  if (approve !== undefined && approve !== cost.id) {
    throw new Error(`Paid approval does not match the voice quote. Current quote ID is ${cost.id}.\n${cost.summary}`);
  }
  if (!cost.completed) {
    if (approve === undefined) {
      throw new Error(`Paid voice requires approval. Quote ID: ${cost.id}\n${cost.summary}`);
    }
    // Check configuration before any request is recorded as pending.
    if (S.provider === "elevenlabs" && !S.voiceId) throw new Error("voice.voiceId is required for ElevenLabs");
    need(paidKeys.get(S.provider));
    await runPaid({ ...options, approve });
  }
  for (const row of rows) if (row.job) installVoice(row);
  if (force && jobs.length) writePaidFile(forceFile, JSON.stringify(revision + 1));
}

async function main() {
  if (!disabled && !make) throw new Error("Unknown voice provider");
  const paid = !disabled && paidKeys.has(S.provider);
  if (quote && paid) return paidVoice();
  if (!paid) {
    const cost = { id: paidDigest(JSON.stringify([V, "free-voice", S, force, disabled])), summary: "No paid generation needed.", completed: true };
    if (quote) return console.log(JSON.stringify(cost));
    if (approve !== undefined && approve !== cost.id) throw new Error("Paid approval does not match the voice quote.");
    if (disabled) {
      if (approve) console.log(JSON.stringify(cost));
      return;
    }
  }

  paidDirectory(V, voiceDir);
  // Even default paid builds plan before creating a lock or an output directory.
  if (paid && approve === undefined && !existsSync(voiceDir)) {
    return paidVoice();
  }
  paidDirectory(V, voiceDir, true);
  await withPaidLock(join(voiceDir, ".voice-lock"), paid ? paidVoice : freeVoice);
  if (approve) {
    console.log(JSON.stringify({ id: approve, completed: true, summary: `Voice: ${made} line(s) generated with ${S.provider}${problems ? `, ${problems} too long` : ""}` }));
    return;
  }
  console.log(`voice: ${made} line(s) generated with ${S.provider}${problems ? `, ${problems} too long` : ""}`);
}

try { await main(); }
catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
