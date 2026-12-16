import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { paidDigest, runPaid } from "../lib/paid.mjs";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "pw-paid-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const job = (name, generate) => ({
    key: paidDigest(name), summary: `Estimated units for ${name}`, file: join(dir, name), generate,
  });
  return { dir, job };
}

test("paid quote is read-only, approved results are cached, and changed terms require approval", async (t) => {
  const { dir, job } = fixture(t);
  let calls = 0;
  const jobs = [job("assets/spoken.wav", async (save, previous) => {
    assert.equal(typeof save, "function");
    assert.equal(previous, undefined);
    calls++;
    return Buffer.from("mock audio");
  })];
  const input = { dir, jobs };
  const quote = await runPaid(input);
  assert.deepEqual(quote, { id: quote.id, summary: jobs[0].summary, completed: false });
  assert.match(quote.id, /^[a-f0-9]{64}$/);
  assert.deepEqual(readdirSync(dir), []);
  await assert.rejects(runPaid({ ...input, approve: "stale" }), /does not match/);
  await assert.rejects(runPaid({ dir, jobs: [{ ...jobs[0], summary: "Changed estimate" }], approve: quote.id }), /does not match/);
  assert.equal(calls, 0);

  const approved = { ...input, approve: quote.id };
  assert.equal((await runPaid(approved)).completed, true);
  assert.equal(readFileSync(jobs[0].file, "utf8"), "mock audio");
  assert.deepEqual(await runPaid(input), { id: quote.id, summary: "No paid generation needed.", completed: true });
  await runPaid(approved);
  assert.equal(calls, 1);
});

test("an ambiguous request blocks the batch until explicit recovery and hides provider errors", async (t) => {
  const { dir, job } = fixture(t);
  let calls = 0;
  const jobs = [job("one.wav", async () => {
    calls++;
    throw new Error("SIMULATED_PRIVATE_PROVIDER_ERROR");
  }), job("two.wav", async () => {
    calls++;
    return Buffer.from("two");
  })];
  const input = { dir, jobs };
  const quote = await runPaid(input);
  const approved = { ...input, approve: quote.id };
  await assert.rejects(runPaid(approved), { message: /outcome is uncertain/ });
  await assert.rejects(runPaid(approved), { message: /Uncertain paid request/ });
  assert.match((await runPaid(input)).summary, /manual recovery required/);
  assert.equal(calls, 1);
  const registry = join(dir, ".postweft-paid", "jobs");
  const [entry] = readdirSync(registry);
  assert.deepEqual(JSON.parse(readFileSync(join(registry, entry))), { status: "pending" });
});

test("an operation checkpoint is durable and permits retrieval without a new submission", async (t) => {
  const { dir, job } = fixture(t);
  let submissions = 0, polls = 0;
  const jobs = [job("track.wav", async (save, previous) => {
    if (!previous) {
      submissions++;
      save({ operationId: "operations/mock" });
      throw new Error("Polling stopped");
    }
    assert.deepEqual(previous, { operationId: "operations/mock" });
    polls++;
    return Buffer.from("remote result");
  })];
  const input = { dir, jobs };
  const quote = await runPaid(input);
  const approved = { ...input, approve: quote.id };
  await assert.rejects(runPaid(approved), /retrieve the saved operation/);
  assert.match((await runPaid(input)).summary, /resume only/);
  assert.equal((await runPaid(approved)).completed, true);
  assert.equal(submissions, 1);
  assert.equal(polls, 1);
});

test("paid work serializes concurrent approvals and preserves an output added during generation", async (t) => {
  const { dir, job } = fixture(t);
  let start, release, calls = 0;
  const started = new Promise((resolve) => { start = resolve; });
  const waiting = new Promise((resolve) => { release = resolve; });
  const jobs = [job("audio.wav", async () => {
    calls++;
    start();
    await waiting;
    return Buffer.from("generated");
  })];
  const input = { dir, jobs };
  const approved = { ...input, approve: (await runPaid(input)).id };
  const first = runPaid(approved);
  await started;
  await assert.rejects(runPaid(approved), /locked/);
  writeFileSync(jobs[0].file, "recorded by hand");
  const rejected = assert.rejects(first, /changed during generation/);
  release();
  await rejected;
  assert.equal(readFileSync(jobs[0].file, "utf8"), "recorded by hand");
  await assert.rejects(runPaid(approved), /protected/);

  rmSync(jobs[0].file);
  assert.match((await runPaid(input)).summary, /local installation only/);
  await runPaid(approved);
  assert.equal(calls, 1);
  assert.equal(readFileSync(jobs[0].file, "utf8"), "generated");
});

test("a batch preflight rejects manual files and unsafe paths before dispatch", async (t) => {
  const { dir, job } = fixture(t);
  const generate = async () => assert.fail("never dispatch");
  const jobs = [job("new.wav", generate), job("manual.wav", generate)];
  writeFileSync(jobs[1].file, "manual bytes");
  const input = { dir, jobs };
  await assert.rejects(runPaid({ ...input, approve: (await runPaid(input)).id }), /protected/);
  assert.equal(readFileSync(jobs[1].file, "utf8"), "manual bytes");
  mkdirSync(join(dir, "real"));
  symlinkSync(join(dir, "real"), join(dir, "link"), "dir");
  await assert.rejects(runPaid({ dir, jobs: [job("link/not-allowed.wav", generate)] }), /without symlinks/);
  await assert.rejects(runPaid({ dir, jobs: [{ ...jobs[0], file: join(dirname(dir), "outside.wav") }] }), /Invalid paid output path/);
});

test("an output added after batch preflight prevents a later paid request", async (t) => {
  const { dir, job } = fixture(t);
  const second = job("two.wav", async () => assert.fail("never dispatch the second request"));
  const first = job("one.wav", async () => {
    writeFileSync(second.file, "manual audio");
    return Buffer.from("generated audio");
  });
  const input = { dir, jobs: [first, second] };
  const approve = (await runPaid(input)).id;
  await assert.rejects(runPaid({ ...input, approve }), /Existing output is protected/);
  assert.equal(readFileSync(second.file, "utf8"), "manual audio");
});

test("an invalid result blocks retry and a corrupt cache fails closed", async (t) => {
  const { dir, job } = fixture(t);
  const bad = { dir, jobs: [job("bad.wav", async () => Buffer.alloc(0))] };
  const badQuote = await runPaid(bad);
  await assert.rejects(runPaid({ ...bad, approve: badQuote.id }), /outcome is uncertain/);
  await assert.rejects(runPaid({ ...bad, approve: badQuote.id }), /Uncertain paid request/);
  const good = { dir, jobs: [job("good.wav", async () => Buffer.from("original"))] };
  await runPaid({ ...good, approve: (await runPaid(good)).id });
  const registry = join(dir, ".postweft-paid", "jobs");
  const [artifact] = readdirSync(registry).filter((file) => file.endsWith(".bin"));
  writeFileSync(join(registry, artifact), "corrupt");
  await assert.rejects(runPaid(good), /integrity check failed/);
});
