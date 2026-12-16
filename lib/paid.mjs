import { createHash, randomUUID } from "node:crypto";
import {
  closeSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync,
  realpathSync, renameSync, rmdirSync, unlinkSync, writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const paidDigest = (value) => createHash("sha256").update(value).digest("hex");
const stateDir = ".postweft-paid";
const readJson = (file) => {
  const bytes = readPaidFile(file);
  if (bytes === undefined) return undefined;
  try { return JSON.parse(bytes); }
  catch { throw new Error(`Invalid paid state at ${file}`); }
};

function stat(file) {
  try { return lstatSync(file); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
}

export function readPaidFile(file) {
  const info = stat(file);
  if (!info) return undefined;
  if (!info.isFile()) throw new Error("Paid paths must be regular files without symlinks");
  return readFileSync(file);
}

function syncDir(dir) {
  // Windows does not support opening directories for fsync through Node.
  if (process.platform === "win32") return;
  const fd = openSync(dir, "r");
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

// Check every component, including ones that may be created after approval.
export function paidDirectory(root, dir, create = false) {
  const path = relative(root, dir);
  const parts = path ? path.split(sep) : [];
  if (isAbsolute(path) || parts.includes("..")) throw new Error("Paid paths must stay inside the project directory");
  let current = root;
  for (const part of parts) {
    const parent = current;
    current = join(parent, part);
    let info = stat(current);
    if (!info && create) {
      try { mkdirSync(current, { mode: 0o700 }); }
      catch (error) { if (error.code !== "EEXIST") throw error; }
      syncDir(parent);
      info = stat(current);
    }
    if (!info) return;
    if (!info.isDirectory()) throw new Error("Paid directories must be real directories without symlinks");
  }
}

export function writePaidFile(file, value, { create = false } = {}) {
  const temp = join(dirname(file), `.paid-${randomUUID()}.tmp`);
  const fd = openSync(temp, "wx", 0o600);
  try {
    try {
      writeFileSync(fd, value);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    if (create) linkSync(temp, file);
    else renameSync(temp, file);
    syncDir(dirname(file));
  } finally {
    try { unlinkSync(temp); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
}

export async function withPaidLock(lock, work) {
  try { mkdirSync(lock, { mode: 0o700 }); }
  catch (error) {
    if (error.code === "EEXIST") {
      throw new Error(`Paid work is locked at ${lock}. If the process stopped, verify no run is active before removing the empty lock directory.`);
    }
    throw error;
  }
  try { return await work(); } finally { rmdirSync(lock); }
}

const writeJson = (file, value) => writePaidFile(file, JSON.stringify(value));
const fileDigest = (file) => {
  const bytes = readPaidFile(file);
  return bytes === undefined ? null : paidDigest(bytes);
};

function inspect(job) {
  const journal = readJson(job.journal);
  const receipt = readJson(job.receipt);
  const current = fileDigest(job.file);
  const artifact = fileDigest(job.artifact);
  if (journal && !["pending", "ready"].includes(journal.status)) {
    throw new Error(`Invalid paid journal ${job.journal}`);
  }
  if ((artifact !== null && !journal) || (journal?.status === "ready" && artifact !== journal.digest)) {
    throw new Error(`Paid cache integrity check failed for ${job.artifact}. Restore the artifact before resuming.`);
  }
  const owned = current === null || (receipt && [receipt.before, receipt.after].includes(current));
  return { journal, current, artifact, owned, done: artifact !== null && current === artifact };
}

function summarize(jobs, id) {
  let completed = true;
  const entries = [];
  for (const job of jobs) {
    const { journal, artifact, owned, done } = inspect(job);
    if (done) continue;
    completed = false;
    if (!owned) entries.push(`${job.summary} — blocked by an existing output`);
    else if (artifact !== null) entries.push(`${job.summary} — cached, local installation only`);
    else if (journal?.state) entries.push(`${job.summary} — saved remote operation, resume only`);
    else if (journal) entries.push(`${job.summary} — uncertain request, manual recovery required`);
    else entries.push(job.summary);
  }
  return { id, summary: entries.join("\n") || "No paid generation needed.", completed };
}

function saveOperation(file, state) {
  const json = JSON.stringify(state, (key, value) => {
    if (/^(?:api[_-]?key|secret|password|authorization|credentials?|access[_-]?token|refresh[_-]?token|bearer[_-]?token)$/i.test(key)) {
      throw new Error("Keep credentials out of paid operation state");
    }
    return value;
  });
  if (!json || !state || typeof state !== "object" || Array.isArray(state) || !json.startsWith("{")) {
    throw new Error("Paid operation state must be a JSON object");
  }
  writeJson(file, { status: "pending", state: JSON.parse(json) });
}

function checkRunnable(job) {
  const result = inspect(job);
  const { journal, artifact, owned, done } = result;
  if (!done && !owned) throw new Error(`Existing output is protected at ${job.file}.`);
  if (artifact === null && journal && !journal.state) {
    throw new Error(`Uncertain paid request at ${job.journal}. Check provider records before clearing the pending journal. Removing it permits a possible second charge on the next approved run.`);
  }
  return result;
}

async function execute(job) {
  const { journal, current, artifact: savedArtifact, done } = checkRunnable(job);
  let artifact = savedArtifact;
  if (done) return;
  if (artifact === null) {
    if (!journal) writeJson(job.journal, { status: "pending" });
    let bytes;
    let generating = true;
    try {
      bytes = await job.generate((state) => {
        if (!generating) throw new Error("Paid operation already returned");
        saveOperation(job.journal, state);
      }, journal?.state);
      if (!Buffer.isBuffer(bytes) || bytes.length === 0) throw new Error("Expected a nonempty Buffer");
      writePaidFile(job.artifact, bytes, { create: true });
      artifact = paidDigest(bytes);
    } catch {
      const saved = readJson(job.journal)?.state;
      const recovery = saved ? "Resume using the same approval to retrieve the saved operation." :
        "Check the provider for the request outcome before clearing the pending journal.";
      throw new Error(`Paid request outcome is uncertain for ${job.journal}. ${recovery}`);
    } finally {
      generating = false;
    }
  }

  if (journal?.status !== "ready") writeJson(job.journal, { status: "ready", digest: artifact });
  paidDirectory(job.root, dirname(job.file), true);
  if (fileDigest(job.file) !== current) throw new Error("Paid output changed during generation. Cached result retained.");
  writeJson(job.receipt, { before: current, after: artifact });
  writePaidFile(job.file, readPaidFile(job.artifact), { create: current === null });
}

// Persist only the minimum data required to retrieve a provider operation. A
// generator receiving previousState must never submit a replacement request.
// If a process dies while holding the lock, remove the empty lock directory only
// after verifying no run is active. A pending journal without a checkpoint
// requires confirming the remote outcome before manually clearing that journal.
export async function runPaid({ dir, jobs, approve }) {
  const root = realpathSync(dir);
  const base = join(root, stateDir);
  const registry = join(base, "jobs");
  const receipts = join(base, "outputs");
  paidDirectory(root, registry);
  paidDirectory(root, receipts);
  const destinations = new Set();
  const plans = jobs.map(({ key, summary, file, generate }) => {
    if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key) || typeof summary !== "string" ||
        typeof file !== "string" || !isAbsolute(file) || typeof generate !== "function") {
      throw new Error("Invalid paid job");
    }
    file = resolve(file);
    // Accept callers that referenced the project through a symlink, then check its interior.
    const name = relative(resolve(dir), file);
    const [first] = name.split(sep);
    if (!name || isAbsolute(name) || first === ".." || first === stateDir) throw new Error("Invalid paid output path");
    file = resolve(root, name);
    paidDirectory(root, dirname(file));
    if (destinations.has(file)) throw new Error("Duplicate paid output path");
    destinations.add(file);
    const identity = paidDigest(JSON.stringify([name, key]));
    return {
      root, key, summary, file, name, generate,
      journal: join(registry, identity + ".json"),
      artifact: join(registry, identity + ".bin"),
      receipt: join(receipts, paidDigest(name) + ".json"),
    };
  });
  const id = paidDigest(JSON.stringify([root, plans.map(({ name, key, summary }) => [name, key, summary])]));
  if (approve === undefined) return summarize(plans, id);
  if (approve !== id) throw new Error(`Paid approval does not match the quote. Current quote ID is ${id}.`);
  if (plans.length === 0) return summarize(plans, id);

  paidDirectory(root, base, true);
  return withPaidLock(join(base, "lock"), async () => {
    paidDirectory(root, registry, true);
    paidDirectory(root, receipts, true);
    // Check the whole approved batch before spending on any part of it.
    for (const job of plans) checkRunnable(job);
    for (const job of plans) await execute(job);
    return summarize(plans, id);
  });
}
