// Store revision-specific media outside the publishing queue so a later render cannot change an approved video.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { config, HOME, TZ } from "./config.mjs";
import { addItem, readQueue, withLock } from "./queue.mjs";
import { fromLocal } from "./time.mjs";
import { ytTitle, ytDescription } from "./youtube.mjs";
import { threadsText } from "./text.mjs";
import { mergeRanges, parseRanges } from "./quick-edit.mjs";

export const mediaTypes = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".m4v": "video/mp4",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

export function reviewDir(name) {
  if (typeof name !== "string" || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(name)) throw new Error("Use a short review name with letters, numbers, hyphens or underscores.");
  return join(HOME, "reviews", name);
}
export function reviews(name) {
  const dir = reviewDir(name);
  return readdirSync(dir).filter(f => f.endsWith(".json")).sort().map(f => JSON.parse(readFileSync(join(dir, f), "utf8")));
}
// ---- films: reviews/NAME/films/<film>.json keeps the current version, what the assistant fixed before showing it, and the notes
const filmDir = name => join(reviewDir(name), "films");
export function films(name) {
  const dir = filmDir(name);
  return existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith(".json")).sort().map(f => JSON.parse(readFileSync(join(dir, f), "utf8"))) : [];
}
const seconds = s => Number(String(s).replace(",", "."));
export const noteTime = at => at == null ? "" : `${at.toFixed(1)} s`;
export const noteSpot = spot => spot && Number.isFinite(spot.x) && Number.isFinite(spot.y)
  ? `(${Math.round(spot.x * 100)}%, ${Math.round(spot.y * 100)}%)`
  : "";

// One line for each thing that was wrong: "- 4.2 s: the stamp is gone after the cut → drawn from the mark on"
export function fixedList(text) {
  const lines = String(text || "").split("\n").filter(l => /^\s*[-*]\s+\S/.test(l)).map(l => l.replace(/^\s*[-*]\s+/, "").trim());
  const open = lines.filter(l => !/\S\s*(→|->|=>)\s*\S/.test(l));
  if (!lines.length) throw new Error("Look at the film yourself first. Write down what you found and what you did about it, one line each, "
    + "in review.md next to the out folder (or --found FILE):\n- 4.2 s: the stamp is gone after the cut → drawn from the mark on");
  if (open.length) throw new Error("Not fixed yet: " + open.join(" | "));
  return lines.map(l => {
    const [, at, problem, fix] = /^(?:(\d+(?:[.,]\d+)?)(?:\s*[–-]\s*\d+(?:[.,]\d+)?)?\s*(?:s|sn|sec)?\s*:\s*)?(.+?)\s*(?:→|->|=>)\s*(.+)$/.exec(l);
    return { at: at == null ? null : seconds(at), problem, fix };
  });
}

const changeFilm = (name, film, change) => {
  if (!/^[a-z0-9][\w.-]{0,99}$/i.test(film)) throw new Error("Unknown film");
  mkdirSync(filmDir(name), { recursive: true, mode: 0o700 });
  const target = join(filmDir(name), film + ".json");
  return withLock(join(filmDir(name), `.${film}.lock`), () => {
    const next = change(existsSync(target) ? JSON.parse(readFileSync(target, "utf8")) : null);
    writeFileSync(target + ".tmp", JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
    renameSync(target + ".tmp", target);
    return next;
  });
};

// Puts a film, or its draft, on the review page. Both are the same film there, and its notes stay with it.
export async function stageFilm(name, { video, cover, title, found, words }) {
  const film = basename(video, extname(video)).replace(/-draft$/, "").replace(/[^\w.-]+/g, "-");
  const fixed = fixedList(found), revision = randomUUID(), folder = join(reviewDir(name), revision);
  const paths = [video, cover].filter(Boolean);
  for (const path of paths) if (!Object.hasOwn(mediaTypes, extname(path).toLowerCase()) || !existsSync(path)) throw new Error(`Cannot show ${path}`);
  const cleanWords = Array.isArray(words)
    ? words
        .filter(w => w && typeof w.w === "string" && Number.isFinite(Number(w.a)) && Number.isFinite(Number(w.b)))
        .map(w => ({ w: w.w.trim(), a: Math.round(Number(w.a) * 1000) / 1000, b: Math.round(Number(w.b) * 1000) / 1000 }))
    : undefined;
  let before;
  const next = await changeFilm(name, film, old => {
    const open = (old?.notes || []).filter(n => !n.done);
    if (open.length) throw new Error("Answer the open notes first: " + inOrder(open).map(n => `${n.id} ${noteTime(n.at)} ${n.text}`).join(" | "));
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const [v, c] = paths.map((path, i) => { const copy = join(folder, i + extname(path).toLowerCase()); copyFileSync(path, copy); return copy; });
    before = old;
    return {
      film, revision, title: title || old?.title || film, draft: /-draft\.\w+$/.test(video),
      date: new Date().toISOString(), video: v, cover: c, fixed, notes: old?.notes || [],
      ...(cleanWords?.length ? { words: cleanWords, cuts: old?.cuts || [] } : old?.words ? { words: old.words, cuts: old.cuts || [] } : {}),
    };
  });
  if (before) rmSync(join(reviewDir(name), before.revision), { recursive: true, force: true });
  return next;
}
export function formatCutSpec(cuts) {
  return (cuts || []).map(c => `${Number(c.start).toFixed(2)}-${Number(c.end).toFixed(2)}`).join(",");
}
export async function saveCuts(name, revision, rawCuts) {
  const draft = films(name).find(f => f.revision === revision);
  if (!draft) refuse("This film has changed. Reload the page to see the current version.", 409);
  const spec = String(rawCuts || "").trim();
  let cuts = [];
  if (spec) {
    try { cuts = mergeRanges(parseRanges(spec), 0.08); }
    catch (e) { refuse(e.message, 400); }
  }
  await changeFilm(name, draft.film, now => ({ ...now, cuts }));
  return { film: draft.film, cuts, cutSpec: formatCutSpec(cuts) };
}
const refuse = (message, status) => { throw Object.assign(new Error(message), { status }); };
export async function addNote(name, revision, at, text, { x, y } = {}) {
  const draft = films(name).find(f => f.revision === revision);
  if (!draft) refuse("This film has changed. Reload the page to see the current version.", 409);
  const time = String(at ?? "").trim() ? seconds(at) : NaN, words = String(text || "").trim();
  if (!(time >= 0 && time < 36000)) refuse("The second is missing.", 400);
  if (!words) refuse("The note is empty.", 400);
  const nx = x != null && String(x).trim() !== "" ? Number(x) : NaN;
  const ny = y != null && String(y).trim() !== "" ? Number(y) : NaN;
  const spot = Number.isFinite(nx) && Number.isFinite(ny) && nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1
    ? { x: Math.round(nx * 1000) / 1000, y: Math.round(ny * 1000) / 1000 }
    : undefined;
  let note;
  await changeFilm(name, draft.film, now => {
    note = {
      id: "n" + (now.notes.length + 1),
      at: Math.round(time * 10) / 10,
      ...(spot ? { spot } : {}),
      text: words.slice(0, 2000),
      revision,
      date: new Date().toISOString(),
    };
    return { ...now, notes: [...now.notes, note] };
  });
  return { film: draft.film, note };
}
export async function answerNote(name, id, done) {
  const draft = films(name).find(f => f.notes.some(n => n.id === id && !n.done)) || films(name).find(f => f.notes.some(n => n.id === id));
  if (!draft) throw new Error("Unknown note " + id);
  if (!done?.trim()) throw new Error("Say what was changed.");
  await changeFilm(name, draft.film, now => ({ ...now, notes: now.notes.map(n => n.id === id ? { ...n, done: done.trim() } : n) }));
}
export const inOrder = notes => [...notes].sort((a, b) => a.at - b.at);

export function assets(item) {
  return [item.video, item.image, ...(item.media || []), item.cover].filter(Boolean);
}
export async function stageReview(name, original) {
  const dir = reviewDir(name);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const item = { ...original };
  if (item.platform === "threads") {
    item.caption = threadsText(item.caption);
    item.topicTag = (config.threads?.topicTag || "").replace(/[.&]/g, "");
  }
  if (item.platform === "instagram" && item.kind === "story") item.caption = "";
  if (item.platform === "youtube") {
    item.title = ytTitle(item.title);
    item.caption = ytDescription(item.caption);
  }
  const revision = randomUUID();
  const folder = join(dir, revision);
  const target = join(dir, item.platform + ".json");
  return withLock(target + ".lock", () => {
    if (existsSync(target)) {
      const previous = JSON.parse(readFileSync(target, "utf8"));
      if (readQueue().some(q => q.reviewRevision === previous.revision && q.status !== "cancelled")) {
        throw new Error("This post was already approved. Check the queue before replacing it.");
      }
    }
    mkdirSync(folder, { mode: 0o700 });
    let index = 0;
    function snapshot(path) {
      const ext = extname(path).toLowerCase();
      if (/^https?:\/\//i.test(path) || !Object.hasOwn(mediaTypes, ext)) throw new Error("Review needs local MP4, MOV, WebM, JPG, PNG or WebP media.");
      const copy = join(folder, String(index++) + ext);
      copyFileSync(path, copy);
      return copy;
    }
    try {
      for (const key of ["video", "image", "cover"]) if (item[key]) item[key] = snapshot(item[key]);
      if (item.media) item.media = item.media.map(snapshot);
      const draft = { revision, timezone: TZ, item };
      const tmp = join(folder, "draft.tmp");
      writeFileSync(tmp, JSON.stringify(draft), { mode: 0o600 });
      renameSync(tmp, target);
      return draft;
    } catch (e) { rmSync(folder, { recursive: true, force: true }); throw e; }
  });
}
export async function approveReview(name, platform, revision) {
  if (!["instagram", "threads", "facebook", "tiktok", "youtube", "x", "bluesky", "linkedin"].includes(platform)) throw new Error("Unknown platform");
  const file = join(reviewDir(name), platform + ".json");
  return withLock(file + ".lock", () => {
    const draft = JSON.parse(readFileSync(file, "utf8"));
    if (revision !== draft.revision) throw new Error("This preview changed. Reload and review the current version.");
    const queued = readQueue().find(q => q.reviewRevision === revision);
    if (queued) {
      if (queued.status === "cancelled") throw new Error("This post was cancelled. Create a new preview to schedule it again.");
      return queued._file;
    }
    if (!config.demo && !config[platform]) throw new Error("Connect this platform before approving the post.");
    if (draft.timezone !== TZ || fromLocal(draft.item.at) <= new Date()) throw new Error("Schedule changed or expired. Create a fresh preview.");
    return addItem({ ...draft.item, reviewRevision: revision });
  });
}
