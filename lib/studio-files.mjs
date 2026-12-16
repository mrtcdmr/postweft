import { constants } from "node:fs";
import { lstat, open, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const overrideFile = "studio-overrides.json";

export class StudioError extends Error {}

export function inside(root, file) {
  const name = relative(root, file);
  return Boolean(name && !isAbsolute(name) && name !== ".." && !name.startsWith(".." + sep));
}

// No symlink components or hard-linked files. Media handlers use only server-selected paths.
export async function checkedPath(root, file) {
  if (!inside(root, file) || await realpath(root) !== root) throw new StudioError("File is outside the workspace.");
  const parts = relative(root, file).split(sep);
  let current = root;
  let info;
  for (const [index, component] of parts.entries()) {
    current = join(current, component);
    info = await lstat(current);
    if (info.isSymbolicLink() || (index < parts.length - 1 && !info.isDirectory())
      || !(info.isDirectory() || (info.isFile() && info.nlink === 1))) {
      throw new StudioError("Workspace files must be regular files or directories without links.");
    }
  }
  return info;
}

export async function openFile(root, file) {
  if (!(await checkedPath(root, file)).isFile()) throw new StudioError("Expected a regular file.");
  return open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
}

export async function readSmall(root, file, max = 256 * 1024) {
  const handle = await openFile(root, file);
  try {
    if ((await handle.stat()).size > max) throw new StudioError("Workspace file is too large.");
    return await handle.readFile("utf8");
  } finally {
    await handle.close();
  }
}

export async function fileDigest(root, file) {
  const handle = await openFile(root, file);
  const hash = createHash("sha256");
  try {
    for await (const chunk of handle.createReadStream({ autoClose: false })) hash.update(chunk);
    return hash.digest("hex");
  } finally {
    await handle.close();
  }
}

export async function treeRevision(root, directory = root) {
  const hash = createHash("sha256");
  async function walk(folder) {
    for (const name of (await readdir(folder)).sort()) {
      const path = join(folder, name);
      const info = await checkedPath(root, path);
      hash.update(JSON.stringify([relative(root, path), info.ino, info.size, info.mtimeMs, info.ctimeMs]));
      if (info.isDirectory()) await walk(path);
    }
  }
  await walk(directory);
  return hash.digest("hex");
}

export async function writeOverrides(dir, value) {
  const file = join(dir, overrideFile);
  await checkedPath(dir, file).catch(error => { if (error.code !== "ENOENT") throw error; });
  const tmp = join(dir, "." + randomUUID() + ".tmp");
  await writeFile(tmp, JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  try {
    await rename(tmp, file);
  } finally {
    await rm(tmp, { force: true });
  }
}

export async function outputPath(dir, path) {
  const parent = dirname(dir);
  return checkedPath(parent, path);
}

const object = (value, keys) => {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) {
    throw new StudioError("Unexpected editor fields.");
  }
};
const copy = (value, max, label) => {
  if (typeof value !== "string" || [...value].length > max || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value)) {
    throw new StudioError(`${label} must contain at most ${max} characters.`);
  }
};
const number = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

export function validateOverrides(kind, value) {
  const video = kind === "starter";
  object(value, video ? ["data", "timing", "musicLevel", "speech", "musicTrack", "backgroundVideo"] : ["data", "closing"]);
  const list = video ? "points" : "tips";
  object(value.data, video ? ["hook", "points", "cta", "handle"] : ["hook", "tips", "cta", "handle", "kicker"]);
  const { data } = value;
  copy(data.hook, 130, "Hook");
  copy(data.cta, 90, "Call to action");
  copy(data.handle, 36, "Handle");
  const items = data[list];
  if (!Array.isArray(items) || (video ? items.length !== 3 : items.length > 8)) {
    throw new StudioError(video ? "Starter needs three points." : "A carousel can have up to eight tips.");
  }
  for (const item of items) {
    object(item, ["title", "note"]);
    copy(item.title, 70, "Title");
    copy(item.note, video ? 110 : 200, "Note");
  }
  if (!video) {
    copy(data.kicker, 40, "Cover label");
    if (typeof value.closing !== "boolean") throw new StudioError("Choose whether to show a closing slide.");
    return value;
  }
  for (const key of ["musicTrack", "backgroundVideo"]) copy(value[key], 256, "Asset");
  object(value.timing, ["duration", "starts", "end"]);
  const { duration, starts, end } = value.timing;
  if (!number(duration, 5, 180) || !number(end, 4, duration - 1.5) || !Array.isArray(starts)
    || starts.length !== 3 || starts.some((start, i) => !number(start, i ? starts[i - 1] + 1 : 2, end - 1))) {
    throw new StudioError("Keep at least two seconds for the hook, one per point and 1.5 for the closing. Total duration must be 5–180 seconds.");
  }
  if (!number(value.musicLevel, 0, 1)) throw new StudioError("Music level must be between 0 and 1.");
  if (!Array.isArray(value.speech) || value.speech.length !== 5) throw new StudioError("Starter needs five narration fields.");
  value.speech.forEach(line => copy(line, 350, "Narration"));
  return value;
}

export function resolveVideoDir(arg) {
  if (typeof arg !== "string" || !arg || arg.startsWith("--")) throw new StudioError("Pass one trusted video directory.");
  return realpath(resolve(arg));
}
