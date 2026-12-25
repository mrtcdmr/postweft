#!/usr/bin/env node
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { config, loadState, statePath } from "../lib/config.mjs";
import { toLocal } from "../lib/time.mjs";
import { withLock } from "../lib/queue.mjs";
import { applyReview, capture, evidence, newState, reviewGroup } from "../lib/adaptive.mjs";
import { research } from "../lib/adaptive-research.mjs";
import { collect } from "../lib/adaptive-feed.mjs";
import { openingTable } from "../lib/openings.mjs";

const [command = "report", arg] = process.argv.slice(2);
const mode = config.adaptive?.mode ?? "manual";
if (!["manual","guided","autonomous"].includes(mode)) throw Error("Unknown adaptive mode");
const file = statePath("adaptive");
function save(state) {
  const tmp = file + "." + process.pid;
  writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, file);
}

await withLock(file + ".lock", async () => {
  const state = loadState("adaptive", newState());
  const problems = [];
  const now = Date.now();
  if (command === "collect" || command === "import") {
    const posts = command === "import" ? JSON.parse(readFileSync(arg, "utf8")) : await collect(state, now, problems);
    if (!Array.isArray(posts)) throw Error("Expected an array of current observations");
    for (const p of posts) capture(state, p, Date.now(), toLocal);
    state.lastRun = { date: new Date().toISOString(), problems };
    save(state);
  } else if (command === "review") {
    if (mode !== "manual") {
      const jobs = new Map();
      for (const s of state.samples) {
        if (s.test || ![2880,10080].includes(s.step) || now - Date.parse(s.measured) > 7 * 86400000) continue; // bin/analyze-posts.mjs judges opening tests
        if (!state.reviews.some(r => r.group === s.group && r.step === s.step && r.posts.includes(s.key)))
          jobs.set(s.group + "/" + s.step, s);
      }
      for (const { group, step } of jobs.values()) {
        const data = evidence(state, group, step, now);
        try {
          const answer = research({ group, step, ...data, active: state.active[group] });
          reviewGroup(state, group, step, now, answer, mode);
          save(state);
        } catch {
          problems.push(group + " " + step + ": research or evidence incomplete. Retrying next review.");
        }
      }
      state.lastReview = { date: new Date().toISOString(), problems };
      save(state);
    }
  } else if (command === "approve") {
    if (mode !== "guided") throw Error("Approval requires guided mode");
    const r = state.reviews.find(x => x.id === arg);
    if (!r) throw Error("Unknown review");
    applyReview(state, r, now);
    save(state);
  } else if (command !== "report") throw Error("Use collect, import FILE, review, approve ID or report");

  const groups = [...new Set(state.samples.map(s => s.group))];
  const timing = Object.fromEntries(groups.map(g => [g, evidence(state, g, 2880, now).times]));
  console.log(JSON.stringify({ mode, lastRun: state.lastRun, lastReview: state.lastReview,
    active: mode === "manual" ? {} : state.active, timing, openings: openingTable(state.samples), recent: state.samples.slice(-12),
    decisions: state.reviews.slice(-10) }, null, 2));
  if (problems.length) process.exitCode = 1;
});
