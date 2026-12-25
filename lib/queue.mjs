// The queue is a folder of JSON files, one per post, so you (or your AI agent) can read and edit it by hand.
// {
//   "platform": "instagram" | "threads" | "facebook" | "youtube" | "tiktok" | "x",
//   "kind": "reel" | "image" | "story" | "text",
//   "at": "2026-12-01T19:00",            local time in config.timezone
//   "caption": "...",
//   "video": "/abs/path/video.mp4",       reel / threads video
//   "image": "/abs/path.jpg" | "https://...",
//   "cover": "/abs/path/cover.jpg",       optional reel cover
//   "alt": ["what the picture shows"],    one text per picture
//   "aiLabel": true,                      an AI voice, photo or video in it could be taken for real
//   "status": "pending" | "prepared" | "publishing" | "published" | "failed" | "missed",
//   "link": "...", "error": "...", "tries": 0
// }
// "prepared": the post waits at the platform. Change it with bin/queue.mjs then, not in the file.
import { readdirSync, readFileSync, writeFileSync, existsSync, renameSync, unlinkSync, openSync, closeSync, linkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { QUEUE } from "./config.mjs";

export function readItem(file) {
  return { ...JSON.parse(readFileSync(join(QUEUE, file), "utf8")), _file: file };
}

export function readQueue() {
  return readdirSync(QUEUE).filter((f) => f.endsWith(".json")).sort().map(readItem);
}

export function saveItem(item) {
  const { _file, ...data } = item;
  const temp = join(QUEUE, `.${_file}.${randomUUID()}.tmp`);
  try {
    writeFileSync(temp, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
    renameSync(temp, join(QUEUE, _file));
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

export function addItem(item) {
  const slug = (item.slug || item.kind || "post").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const stem = `${item.at.replace(/[-:]/g, "").replace("T", "-")}-${item.platform}-${slug}`;
  const { slug: _s, ...data } = item;
  const temp = join(QUEUE, `.${randomUUID()}.tmp`);
  writeFileSync(temp, JSON.stringify({ status: "pending", ...data }, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  try {
    for (let i = 1; ; i++) {
      const file = stem + (i === 1 ? "" : `-${i}`) + ".json";
      try { linkSync(temp, join(QUEUE, file)); return file; }
      catch (e) { if (e.code !== "EEXIST") throw e; }
    }
  } finally { unlinkSync(temp); }
}

// Editors and the publisher hold the same lock until the item's last state change.
export async function withLock(path, action) {
  const busy = () => Object.assign(new Error("Item is busy. Retry after the active operation finishes."), { code: "EBUSY" });
  if (process.platform === "linux") {
    // flock operates on the inherited open file description. The kernel releases it even on SIGKILL.
    const fd = openSync(path, "a", 0o600);
    try {
      const lock = spawnSync("flock", ["-n", "-E", "75", "3"], { stdio: ["ignore", "ignore", "pipe", fd] });
      if (lock.status === 75) throw busy();
      if (lock.status === 0) return await action();
      if (lock.error?.code !== "ENOENT") throw lock.error || new Error("Queue lock failed");
    } finally { closeSync(fd); }
  }
  const exclusive = path + ".exclusive";
  let fd;
  try { fd = openSync(exclusive, "wx", 0o600); }
  catch (e) { if (e.code === "EEXIST") throw busy(); throw e; }
  try { return await action(); }
  finally { closeSync(fd); unlinkSync(exclusive); }
}

export function withQueueItem(file, action) {
  if (!/^[^/\\\0]+\.json$/.test(file) || file.startsWith(".")) throw new Error("Invalid queue ID");
  return withLock(join(QUEUE, `.${file}.lock`), () => action(readItem(file)));
}
