// Local highlight finder: selects the top N self-contained, hook-strong short clips
// from a long recording's word-timed transcript and optionally renders them via quickEdit.
import { mkdirSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { groupSentences, isFiller, loadWords, normalizeWord, quickEdit } from "./quick-edit.mjs";

const HOOK_PATTERNS = {
  tr: [
    /\?$/,
    /\b(neden|nasıl|aslında|dikkat|hata|sır|en önemli|ilk adım|üç|beş|sakın|gerçek şu|kimse|fark)\b/i,
  ],
  en: [
    /\?$/,
    /\b(why|how|actually|mistake|secret|never|stop|here'?s|the truth|three|five|first|biggest|nobody|reason)\b/i,
  ],
};

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

export function scoreWindow(sentences, { lang = "en", idealSeconds = 32 } = {}) {
  const start = sentences[0].start;
  const end = sentences[sentences.length - 1].end;
  const duration = Math.max(0.1, end - start);
  const allWords = sentences.flatMap((s) => s.words);
  const text = sentences.map((s) => s.text).join(" ");
  const opening = sentences[0].text;
  const closing = sentences[sentences.length - 1].text;

  const reasons = [];
  let score = 0;

  // 1. Opening hook strength
  const patterns = HOOK_PATTERNS[lang] || HOOK_PATTERNS.en;
  if (opening.includes("?")) {
    score += 2.2;
    reasons.push("opens with a question");
  }
  if (patterns.some((rx) => rx.test(opening))) {
    score += 1.8;
    reasons.push("strong hook phrasing");
  }
  if (/\d/.test(opening)) {
    score += 1.1;
    reasons.push("concrete number in opening");
  }
  const firstWordCount = sentences[0].words.length;
  if (firstWordCount >= 4 && firstWordCount <= 16) {
    score += 1.0;
    reasons.push("crisp opening sentence");
  }

  // 2. Pace & cleanliness (words/sec and low filler rate)
  const wps = allWords.length / duration;
  if (wps >= 1.8 && wps <= 4.2) {
    score += 1.5;
    reasons.push("steady speaking pace");
  } else if (wps < 1.2) {
    score -= 1.2;
  }
  const fillers = allWords.filter((w) => isFiller(w.w, lang)).length;
  const fillerRate = allWords.length ? fillers / allWords.length : 0;
  score -= fillerRate * 6;
  if (fillerRate < 0.03 && allWords.length >= 12) {
    score += 0.8;
    reasons.push("clean delivery");
  }

  // 3. Content richness (unique non-filler words)
  const unique = new Set(allWords.map((w) => normalizeWord(w.w, lang)).filter((w) => w.length >= 3 && !isFiller(w, lang)));
  const richness = allWords.length ? unique.size / allWords.length : 0;
  score += Math.min(2.0, richness * 3.0);

  // 4. Clean closing punctuation
  if (/[.?!…]["'”’»)]*$/.test(closing)) {
    score += 0.9;
    reasons.push("complete closing thought");
  }

  // 5. Duration closeness to ideal short length
  const dist = Math.abs(duration - idealSeconds) / Math.max(10, idealSeconds);
  score += Math.max(0, 1.5 * (1 - dist));

  return {
    start: round3(start),
    end: round3(end),
    duration: round3(duration),
    score: round3(score),
    sentenceRange: [sentences[0].index, sentences[sentences.length - 1].index],
    hook: opening,
    text,
    reasons,
  };
}

export function findHighlights(
  words,
  { lang = "en", count = 3, minSeconds = 15, maxSeconds = 55, idealSeconds = 32, maxPause = 0.65 } = {}
) {
  const sentences = groupSentences(words, { maxPause });
  if (!sentences.length) return [];

  const candidates = [];
  for (let i = 0; i < sentences.length; i++) {
    for (let j = i; j < sentences.length; j++) {
      const dur = sentences[j].end - sentences[i].start;
      if (dur < minSeconds) continue;
      if (dur > maxSeconds) break;
      candidates.push(scoreWindow(sentences.slice(i, j + 1), { lang, idealSeconds }));
    }
  }
  // Fallback: if recording is shorter than minSeconds, score whole transcript as one clip
  if (!candidates.length) {
    candidates.push(scoreWindow(sentences, { lang, idealSeconds }));
  }

  candidates.sort((a, b) => b.score - a.score || a.start - b.start);

  const picked = [];
  for (const c of candidates) {
    const overlaps = picked.some((p) => Math.min(p.end, c.end) - Math.max(p.start, c.start) > 1.0);
    if (!overlaps) {
      picked.push(c);
      if (picked.length >= count) break;
    }
  }
  return picked
    .sort((a, b) => a.start - b.start)
    .map((c, idx) => ({ rank: idx + 1, ...c }));
}

export function extractHighlights({
  video = null,
  transcript,
  lang = "en",
  count = 3,
  minSeconds = 15,
  maxSeconds = 55,
  render = false,
  outDir = null,
  preset = "reels",
  focus = "auto",
  clean = true,
  captions = "auto",
  noPauses = false,
  noFillers = false,
  encodePreset = "medium",
}) {
  const words = loadWords(resolve(transcript));
  const clips = findHighlights(words, { lang, count, minSeconds, maxSeconds });
  if (!render || !video) {
    return { transcript: resolve(transcript), clips };
  }
  const src = resolve(video);
  const dir = resolve(outDir || join(resolve(src, ".."), basename(src, extname(src)) + "-clips"));
  mkdirSync(dir, { recursive: true });
  const rendered = [];
  for (const c of clips) {
    const out = join(dir, `clip-${String(c.rank).padStart(2, "0")}.mp4`);
    const res = quickEdit({
      input: src,
      out,
      from: Math.max(0, c.start - 0.1),
      to: c.end + 0.15,
      transcript: resolve(transcript),
      lang,
      for: preset,
      focus,
      clean,
      captions,
      noPauses,
      noFillers,
      preset: encodePreset,
      force: true,
    });
    rendered.push({ ...c, output: res.output, report: res.report, outputDuration: res.outputDuration, ok: res.verify.ok });
  }
  return { video: src, transcript: resolve(transcript), outDir: dir, clips: rendered };
}
