// Procedural, license-free 44.1 kHz 16-bit mono WAV sound effects generator for templates and mix.mjs.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const SAMPLE_RATE = 44100;
export const SFX_PRESETS = ["stamp", "telex", "marker", "whoosh", "pop", "shutter", "cut"];

function createRng(seed = 19991220) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return (state / 4294967296) * 2 - 1;
  };
}

function normalizePeak(samples, targetPeak = 0.75) {
  let maxAbs = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const out = new Float32Array(samples.length);
  const scale = maxAbs > 0 ? targetPeak / maxAbs : 1;
  for (let i = 0; i < samples.length; i++) {
    out[i] = Math.max(-1, Math.min(1, samples[i] * scale));
  }
  return out;
}

export function encodeMonoWav(samples, sampleRate = SAMPLE_RATE) {
  const pcm = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    pcm.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

function synthStamp(rnd) {
  const len = Math.round(0.52 * SAMPLE_RATE);
  const out = new Float32Array(len);
  let phase = 0;
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 52 + 158 * Math.exp(-t / 0.028);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const body = Math.sin(phase) * Math.exp(-t / 0.095) * 0.72;
    const n = rnd();
    lp += (n - lp) * 0.35;
    const click = lp * Math.exp(-t / 0.014) * 0.55;
    const spring = Math.sin(2 * Math.PI * 1180 * t) * Math.exp(-t / 0.018) * 0.12;
    out[i] = (body + click + spring) * Math.min(1, t / 0.002);
  }
  return out;
}

function synthTelex(rnd) {
  const len = Math.round(0.72 * SAMPLE_RATE);
  const out = new Float32Array(len);
  const hits = [0.002, 0.095, 0.185, 0.275, 0.365, 0.455, 0.545, 0.635];
  for (const h of hits) {
    const start = Math.round(h * SAMPLE_RATE);
    for (let j = 0; j < Math.round(0.035 * SAMPLE_RATE) && start + j < len; j++) {
      const tj = j / SAMPLE_RATE;
      const env = Math.exp(-tj / 0.006);
      const tone = Math.sin(2 * Math.PI * 2400 * tj) * 0.25 + rnd() * 0.45;
      out[start + j] += tone * env * 0.65;
    }
  }
  return out;
}

function synthMarker(rnd) {
  const len = Math.round(0.35 * SAMPLE_RATE);
  const out = new Float32Array(len);
  let prev = 0;
  let bp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.sin(Math.PI * (t / 0.35)) ** 0.7;
    const n = rnd();
    const hp = n - prev * 0.85;
    prev = n;
    bp += (hp - bp) * 0.22;
    out[i] = bp * env * 0.55;
  }
  return out;
}

function synthWhoosh(rnd) {
  const len = Math.round(0.32 * SAMPLE_RATE);
  const out = new Float32Array(len);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const u = t / 0.32;
    const env = Math.sin(Math.PI * u) ** 1.4;
    const alpha = 0.08 + 0.32 * Math.sin(Math.PI * u);
    lp += (rnd() - lp) * alpha;
    out[i] = lp * env;
  }
  return out;
}

function synthPop() {
  const len = Math.round(0.11 * SAMPLE_RATE);
  const out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 520 - 280 * Math.min(1, t / 0.05);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    out[i] = Math.sin(phase) * Math.exp(-t / 0.024) * Math.min(1, t / 0.002);
  }
  return out;
}

function synthShutter(rnd) {
  const len = Math.round(0.18 * SAMPLE_RATE);
  const out = new Float32Array(len);
  for (const offset of [0.002, 0.068]) {
    const s0 = Math.round(offset * SAMPLE_RATE);
    for (let j = 0; j < Math.round(0.03 * SAMPLE_RATE) && s0 + j < len; j++) {
      const tj = j / SAMPLE_RATE;
      const env = Math.exp(-tj / 0.0045);
      out[s0 + j] += (Math.sin(2 * Math.PI * 1900 * tj) * 0.3 + rnd() * 0.5) * env;
    }
  }
  return out;
}

function synthCut() {
  const len = Math.round(0.16 * SAMPLE_RATE);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t / 0.042) * Math.min(1, t / 0.003);
    out[i] = (Math.sin(2 * Math.PI * 195 * t) * 0.45 + Math.sin(2 * Math.PI * 390 * t) * 0.18) * env;
  }
  return out;
}

const SYNTH = {
  stamp: synthStamp,
  telex: synthTelex,
  marker: synthMarker,
  whoosh: synthWhoosh,
  pop: synthPop,
  shutter: synthShutter,
  cut: synthCut,
};

export function synthesizeSfxSamples(preset, { peak = 0.75, seed = 19991220 } = {}) {
  const name = String(preset || "").trim().toLowerCase();
  const fn = SYNTH[name];
  if (!fn) {
    throw new Error(`Unknown SFX preset "${preset}" (available: ${SFX_PRESETS.join(", ")})`);
  }
  return normalizePeak(fn(createRng(seed)), peak);
}

export function makeSfxWav(preset, opts = {}) {
  return encodeMonoWav(synthesizeSfxSamples(preset, opts), SAMPLE_RATE);
}

export function ensureSfxFile(preset, outDir, opts = {}) {
  const name = String(preset || "").trim().toLowerCase();
  const wav = makeSfxWav(name, opts);
  mkdirSync(outDir, { recursive: true });
  const filePath = join(outDir, `${name}.wav`);
  writeFileSync(filePath, wav);
  return filePath;
}
