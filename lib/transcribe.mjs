// Word timings for captions from Gemini Transcribe 1 (Interactions API, verbatim mode, word timestamps).
// Used by video/captions.mjs when timeline.mjs exports CAPTION_SOURCE = "gemini". Only the timings are used:
// the words on screen always come from the known script, so recognition errors never reach the video.
import { INTERACTIONS_URL, outputBlocks, postGemini } from "./interactions.mjs";

export const transcribeModel = "gemini-transcribe-1";

// "1.25s", "1.25" or 1.25 -> 1.25
export function seconds(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  if (typeof value !== "string") return NaN;
  const m = value.trim().match(/^(\d+(?:\.\d+)?)s?$/);
  return m ? Number(m[1]) : NaN;
}

// Words worth teaching the recognizer: names, brands and numbers from the script, plus any extra terms.
export function vocabularyFor(texts, extra = []) {
  const terms = new Set();
  for (const term of extra) if (typeof term === "string" && term.trim()) terms.add(term.trim());
  for (const text of texts) {
    for (const raw of String(text).split(/\s+/)) {
      const word = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
      if (word.length > 1 && /[\p{Lu}\p{N}]/u.test(word)) terms.add(word);
    }
  }
  return [...terms].slice(0, 1000);
}

// Parse word_info annotations into [{ w, a, b }] (seconds). start_index/end_index are UTF-8 byte offsets.
export function wordsFromInteraction(interaction) {
  const words = [];
  for (const block of outputBlocks(interaction, "text")) {
    const bytes = Buffer.from(typeof block.text === "string" ? block.text : "", "utf8");
    for (const note of block.annotations ?? []) {
      if (note?.type !== "word_info") continue;
      const a = seconds(note.start_offset), b = seconds(note.end_offset);
      let w = typeof note.text === "string" ? note.text : "";
      if (!w && Number.isInteger(note.start_index) && Number.isInteger(note.end_index)) {
        w = bytes.subarray(note.start_index, note.end_index).toString("utf8");
      }
      w = w.trim();
      if (w && Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= a) words.push({ w, a: +a.toFixed(2), b: +b.toFixed(2) });
    }
  }
  return words;
}

export async function transcribeWords(wav, { apiKey, language, vocabulary = [], fetchImpl = fetch } = {}) {
  if (!Buffer.isBuffer(wav) || !wav.length) throw new Error("WAV audio is required");
  const interaction = await postGemini(INTERACTIONS_URL, {
    model: transcribeModel,
    input: [{ type: "audio", mime_type: "audio/wav", data: wav.toString("base64") }],
    generation_config: {
      transcription_config: {
        mode: { type: "verbatim", timestamp_granularities: ["word"] },
        ...(vocabulary.length ? { custom_vocabulary: vocabulary } : {}),
        ...(language ? { language_codes: [language] } : {}),
      },
    },
    store: false,
  }, { apiKey, fetchImpl, timeout: 180000 });
  const words = wordsFromInteraction(interaction);
  if (!words.length) throw new Error("Gemini transcription returned no word timings");
  return words;
}
