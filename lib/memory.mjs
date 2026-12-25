// Shared learning memory store (<POSTWEFT_HOME>/state/memory.json):
// Keeps hook bank, content topics map, human-approved/pending performance lessons, mature post analyses and opening tests.
// Pure functions take a file path so tests run isolated without touching user settings.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { HOME } from "./data-home.mjs";

export const MEMORY_FILE = join(HOME, "state/memory.json");
const LIMITS = { hooks: 300, topics: 400, lessons: 100, analyses: 250, tests: 50 };

export const normKey = (s) => String(s || "").toLocaleLowerCase().replace(/\s+/g, " ").trim();

export function median(values) {
  const nums = (Array.isArray(values) ? values : []).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  const n = nums.length;
  if (!n) return 0;
  return n % 2 ? nums[(n - 1) / 2] : (nums[n / 2 - 1] + nums[n / 2]) / 2;
}

function emptyMemory() {
  return { hooks: [], topics: [], lessons: [], analyses: [], tests: [], updatedAt: null };
}

export function readMemory(file = MEMORY_FILE) {
  const base = emptyMemory();
  if (!existsSync(file)) return base;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    return {
      hooks: Array.isArray(raw?.hooks) ? raw.hooks : [],
      topics: Array.isArray(raw?.topics) ? raw.topics : [],
      lessons: Array.isArray(raw?.lessons) ? raw.lessons : [],
      analyses: Array.isArray(raw?.analyses) ? raw.analyses : [],
      tests: Array.isArray(raw?.tests) ? raw.tests : [],
      updatedAt: raw?.updatedAt ?? null,
    };
  } catch {
    return base;
  }
}

export function writeMemory(mem, file = MEMORY_FILE) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const approved = (mem.lessons || []).filter((d) => d.status === "approved");
  const otherLessons = (mem.lessons || []).filter((d) => d.status !== "approved");
  const keptLessons = [...approved, ...otherLessons].slice(-LIMITS.lessons);
  const out = {
    hooks: (mem.hooks || []).slice(-LIMITS.hooks),
    topics: (mem.topics || []).slice(-LIMITS.topics),
    lessons: keptLessons,
    analyses: (mem.analyses || []).slice(-LIMITS.analyses),
    tests: (mem.tests || []).slice(-LIMITS.tests),
    updatedAt: new Date().toISOString(),
  };
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, JSON.stringify(out, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, file);
  return out;
}

export function addHooks(mem, entries) {
  const now = new Date().toISOString();
  const seen = new Set((mem.hooks || []).map((k) => `${normKey(k.firstLine)}|${normKey(k.account)}`));
  const added = [];
  for (const item of Array.isArray(entries) ? entries : []) {
    if (!normKey(item?.firstLine)) continue;
    const key = `${normKey(item.firstLine)}|${normKey(item.account)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rec = { ...item, firstLine: String(item.firstLine).trim(), addedAt: item.addedAt || now };
    mem.hooks.push(rec);
    added.push(rec);
  }
  return added;
}

export function addTopics(mem, entries) {
  const now = new Date().toISOString();
  const seen = new Set((mem.topics || []).map((k) => normKey(k.topic)));
  const added = [];
  for (const item of Array.isArray(entries) ? entries : []) {
    if (!normKey(item?.topic)) continue;
    const key = normKey(item.topic);
    if (seen.has(key)) continue;
    seen.add(key);
    const rec = { ...item, topic: String(item.topic).trim(), status: item.status || "pending", addedAt: item.addedAt || now };
    mem.topics.push(rec);
    added.push(rec);
  }
  return added;
}

export function setTopicStatus(mem, topic, status) {
  if (!["pending", "done", "rejected"].includes(status)) {
    throw new Error(`Invalid topic status "${status}" (use pending | done | rejected)`);
  }
  const target = normKey(topic);
  const rec = (mem.topics || []).find((k) => normKey(k.topic) === target);
  if (!rec) throw new Error(`Topic not found: ${topic}`);
  rec.status = status;
  rec.updatedAt = new Date().toISOString();
  return rec;
}

export function addLesson(mem, { platform = "general", kind = "", lesson, suggestion = "", metric = "", sourceId = "", status = "pending" } = {}) {
  const clean = normKey(lesson);
  if (!clean) throw new Error("Lesson text cannot be empty.");
  if (!["pending", "approved", "rejected"].includes(status)) {
    throw new Error(`Invalid lesson status "${status}" (use pending | approved | rejected)`);
  }
  if ((mem.lessons || []).some((d) => normKey(d.lesson) === clean)) return null;
  const ids = new Set((mem.lessons || []).map((d) => d.id));
  let id = "";
  do {
    id = `l-${randomBytes(3).toString("hex")}`;
  } while (ids.has(id));
  const rec = {
    id,
    platform,
    ...(kind ? { kind } : {}),
    lesson: String(lesson).trim(),
    ...(suggestion ? { suggestion: String(suggestion).trim() } : {}),
    ...(metric ? { metric: String(metric).trim() } : {}),
    ...(sourceId ? { sourceId } : {}),
    status,
    addedAt: new Date().toISOString(),
  };
  mem.lessons.push(rec);
  return rec;
}

export function setLessonStatus(mem, id, status) {
  if (!["approved", "rejected"].includes(status)) {
    throw new Error(`Invalid lesson status "${status}" (use approved | rejected)`);
  }
  const rec = (mem.lessons || []).find((d) => d.id === id);
  if (!rec) throw new Error(`Lesson not found: ${id}`);
  rec.status = status;
  rec.updatedAt = new Date().toISOString();
  return rec;
}

export function recordAnalysis(mem, entry) {
  if (!entry?.platform || !entry?.id) throw new Error("Analysis entry requires platform and id.");
  const key = `${entry.platform}:${entry.id}`;
  const idx = (mem.analyses || []).findIndex((x) => `${x.platform}:${x.id}` === key);
  const rec = { ...entry, updatedAt: new Date().toISOString() };
  if (idx >= 0) mem.analyses[idx] = rec;
  else mem.analyses.push(rec);
  return rec;
}

export function approvedLessons(mem, limit = 15) {
  return (mem?.lessons || []).filter((d) => d.status === "approved").slice(-limit);
}

export function pendingLessons(mem) {
  return (mem?.lessons || []).filter((d) => d.status === "pending");
}
