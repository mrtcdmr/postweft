#!/usr/bin/env node
// Inspect and manage PostWeft's shared learning memory (<POSTWEFT_HOME>/state/memory.json):
//   node bin/memory.mjs [summary] [--json]
//   node bin/memory.mjs approve <lesson-id>
//   node bin/memory.mjs reject <lesson-id>
//   node bin/memory.mjs add-lesson "<lesson>" ["<metric>"]
//   node bin/memory.mjs topic-status "<topic>" pending|done|rejected
import {
  addLesson,
  approvedLessons,
  pendingLessons,
  readMemory,
  setLessonStatus,
  setTopicStatus,
  writeMemory,
} from "../lib/memory.mjs";

const rawArgs = process.argv.slice(2);
const asJson = rawArgs.includes("--json");
const args = rawArgs.filter((a) => a !== "--json");
const [cmd, ...rest] = args;

try {
  const mem = readMemory();
  if (!cmd || cmd === "summary") {
    if (asJson) {
      console.log(JSON.stringify(mem, null, 2));
      process.exit(0);
    }
    const pending = pendingLessons(mem);
    const approved = approvedLessons(mem, 50);
    const openTopics = mem.topics.filter((t) => t.status === "pending");
    console.log(`Memory summary · updated: ${mem.updatedAt || "never"}`);
    console.log(`- Hook bank: ${mem.hooks.length}`);
    console.log(`- Content topics: ${mem.topics.length} (pending ${openTopics.length})`);
    console.log(`- Lessons: ${mem.lessons.length} (approved ${approved.length}, pending ${pending.length})`);
    console.log(`- Post analyses: ${mem.analyses.length}`);
    if (pending.length) {
      console.log("\nLessons awaiting approval:");
      for (const d of pending) {
        console.log(`  [${d.id}] (${d.platform}) ${d.lesson}${d.metric ? ` — ${d.metric}` : ""}`);
        if (d.suggestion) console.log(`      Next test: ${d.suggestion}`);
      }
    }
    if (approved.length) {
      console.log("\nApproved lessons:");
      for (const d of approved.slice(-10)) {
        console.log(`  - [${d.id}] ${d.lesson}${d.metric ? ` (${d.metric})` : ""}`);
      }
    }
    if (openTopics.length) {
      console.log("\nPending topics (first 5):");
      for (const t of openTopics.slice(0, 5)) {
        console.log(`  - ${t.topic}${t.theme ? ` [${t.theme}]` : ""}`);
      }
    }
  } else if (cmd === "approve" && rest[0]) {
    const r = setLessonStatus(mem, rest[0], "approved");
    writeMemory(mem);
    console.log(asJson ? JSON.stringify(r, null, 2) : `Lesson approved: [${r.id}] ${r.lesson}`);
  } else if (cmd === "reject" && rest[0]) {
    const r = setLessonStatus(mem, rest[0], "rejected");
    writeMemory(mem);
    console.log(asJson ? JSON.stringify(r, null, 2) : `Lesson rejected: [${r.id}] ${r.lesson}`);
  } else if (cmd === "add-lesson" && rest[0]) {
    const r = addLesson(mem, { lesson: rest[0], metric: rest[1] || "", status: "approved" });
    if (!r) {
      console.log("That lesson is already saved.");
    } else {
      writeMemory(mem);
      console.log(asJson ? JSON.stringify(r, null, 2) : `Approved lesson added: [${r.id}] ${r.lesson}`);
    }
  } else if (cmd === "topic-status" && rest[0] && rest[1]) {
    const r = setTopicStatus(mem, rest[0], rest[1]);
    writeMemory(mem);
    console.log(asJson ? JSON.stringify(r, null, 2) : `Topic updated: ${r.topic} -> ${r.status}`);
  } else {
    throw new Error('Usage: node bin/memory.mjs [summary] [--json] | approve <id> | reject <id> | add-lesson "<lesson>" ["<metric>"] | topic-status "<topic>" pending|done|rejected');
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
