// Single-source multi-platform content repurposer:
// Turns a word-timed transcript (.json/.srt) or Markdown/text article (.md/.txt) into
// platform-limit-verified drafts for Threads, Bluesky, X, LinkedIn, Instagram Carousels, and YouTube Chapters.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { groupSentences, loadWords } from "./quick-edit.mjs";
import { threadsText } from "./text.mjs";

function cleanParagraphs(raw) {
  return String(raw || "")
    .replace(/^---[\s\S]*?---\s*/, "") // strip YAML frontmatter if present
    .replace(/```[\s\S]*?```/g, "")
    .replace(/^#+\s*/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .split(/\r?\n\r?\n+/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function splitSentences(text) {
  return String(text || "")
    .split(/(?<=[.?!…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function splitIntoThread(sentences, { maxLen = 280, stripHashtags = false, maxPosts = 10 } = {}) {
  const clean = sentences.map((s) => (stripHashtags ? threadsText(s) : s.trim())).filter(Boolean);
  if (!clean.length) return [];
  const reserve = 8; // room for " (10/10)"
  const limit = Math.max(40, maxLen - reserve);
  const chunks = [];
  let cur = "";

  for (const s of clean) {
    if (chunks.length >= maxPosts) break;
    if (!cur) {
      cur = [...s].length <= limit ? s : [...s].slice(0, limit - 1).join("").trimEnd() + "…";
    } else if ([...cur].length + 1 + [...s].length <= limit) {
      cur += " " + s;
    } else {
      chunks.push(cur);
      cur = [...s].length <= limit ? s : [...s].slice(0, limit - 1).join("").trimEnd() + "…";
    }
  }
  if (cur && chunks.length < maxPosts) chunks.push(cur);
  if (chunks.length <= 1) return chunks;
  return chunks.map((text, idx) => `${idx + 1}/${chunks.length} ${text}`);
}

export function buildCarouselSlides(sentences, { title = "", maxSlides = 7, lang = "en" } = {}) {
  if (!sentences.length) return [];
  const coverTitle = title || sentences[0].slice(0, 72);
  const slides = [{ slide: 1, role: "cover", title: coverTitle, body: sentences[0] === coverTitle ? "" : sentences[0] }];
  const bodyCount = Math.max(1, maxSlides - 2);
  const rest = sentences.slice(1);
  const step = Math.max(1, Math.ceil(rest.length / bodyCount));

  for (let i = 0; i < rest.length && slides.length < maxSlides - 1; i += step) {
    const group = rest.slice(i, i + step);
    const headline = group[0].length <= 64 ? group[0] : group[0].slice(0, 61).trimEnd() + "…";
    slides.push({
      slide: slides.length + 1,
      role: "point",
      title: headline,
      body: group.slice(1).join(" ") || group[0],
    });
  }
  const cta = lang === "tr" ? "Hangisini önce deneyeceksin? Kaydet ve yorumda yaz." : "Which one will you try first? Save this post and share your take.";
  slides.push({ slide: slides.length + 1, role: "closing", title: lang === "tr" ? "Özet" : "Takeaway", body: cta });
  return slides;
}

function formatChapterTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function buildYoutubeChapters(words, { maxChapters = 6 } = {}) {
  if (!words?.length) return [];
  const sentences = groupSentences(words, { maxPause: 0.7 });
  if (!sentences.length) return [];
  const total = sentences[sentences.length - 1].end;
  const count = Math.min(maxChapters, Math.max(1, Math.min(sentences.length, Math.round(total / 25) || 1)));
  const step = Math.max(1, Math.floor(sentences.length / count));
  const chapters = [];
  for (let i = 0; i < sentences.length && chapters.length < count; i += step) {
    const s = sentences[i];
    const start = chapters.length === 0 ? 0 : s.start;
    const label = s.text.replace(/[.?!…]+$/, "").slice(0, 56).trim();
    chapters.push({ time: formatChapterTime(start), seconds: Math.floor(start), label });
  }
  return chapters;
}

export function buildLinkedinPost(sentences, { title = "", maxLen = 3000 } = {}) {
  if (!sentences.length) return "";
  const head = title ? `${title}\n\n` : "";
  const paras = [];
  for (let i = 0; i < sentences.length; i += 2) {
    paras.push(sentences.slice(i, i + 2).join(" "));
  }
  let full = head + paras.join("\n\n");
  if ([...full].length > maxLen) {
    full = [...full].slice(0, maxLen - 1).join("").trimEnd() + "…";
  }
  return full;
}

export function repurposeContent({ input, lang = "en", title = "", maxSlides = 7, outDir = null } = {}) {
  const file = resolve(input);
  const ext = extname(file).toLowerCase();
  let words = [];
  let sentences = [];

  if (ext === ".json" || ext === ".srt") {
    words = loadWords(file);
    sentences = groupSentences(words).map((s) => s.text);
  } else {
    const paras = cleanParagraphs(readFileSync(file, "utf8"));
    sentences = paras.flatMap(splitSentences);
  }

  const pack = {
    source: file,
    lang,
    title: title || (sentences[0] ? sentences[0].slice(0, 72) : ""),
    threads: splitIntoThread(sentences, { maxLen: 500, stripHashtags: true }),
    bluesky: splitIntoThread(sentences, { maxLen: 300 }),
    x: splitIntoThread(sentences, { maxLen: 280 }),
    linkedin: buildLinkedinPost(sentences, { title, maxLen: 3000 }),
    carousel: buildCarouselSlides(sentences, { title, maxSlides, lang }),
    youtubeChapters: buildYoutubeChapters(words),
  };

  if (outDir) {
    const dir = resolve(outDir);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "pack.json"), JSON.stringify(pack, null, 2) + "\n", "utf8");
    writeFileSync(join(dir, "threads.txt"), pack.threads.join("\n\n---\n\n") + "\n", "utf8");
    writeFileSync(join(dir, "bluesky.txt"), pack.bluesky.join("\n\n---\n\n") + "\n", "utf8");
    writeFileSync(join(dir, "x.txt"), pack.x.join("\n\n---\n\n") + "\n", "utf8");
    writeFileSync(join(dir, "linkedin.txt"), pack.linkedin + "\n", "utf8");
    writeFileSync(join(dir, "carousel.json"), JSON.stringify(pack.carousel, null, 2) + "\n", "utf8");
    if (pack.youtubeChapters.length) {
      writeFileSync(
        join(dir, "youtube-chapters.txt"),
        pack.youtubeChapters.map((c) => `${c.time} ${c.label}`).join("\n") + "\n",
        "utf8"
      );
    }
    pack.outDir = dir;
  }

  return pack;
}
