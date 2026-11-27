// Store revision-specific media outside the publishing queue so a later render cannot change an approved video.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { config, HOME, TZ } from "./config.mjs";
import { addItem, readQueue, withLock } from "./queue.mjs";
import { fromLocal } from "./time.mjs";
import { ytTitle, ytDescription } from "./youtube.mjs";
import { threadsText } from "./text.mjs";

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
  if (!["instagram", "threads", "tiktok", "youtube", "x"].includes(platform)) throw new Error("Unknown platform");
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
