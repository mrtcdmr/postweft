#!/usr/bin/env node
// Daily summary to your phone: what was published in the last 24 hours, what is coming in the next 24, what failed,
// plus optional reminders for expiring Threads tokens and pending performance lessons.
// Splits automatically under Apple APNs' 4 KB push limit.
//   node bin/summary.mjs [--print]
import { loadState } from "../lib/config.mjs";
import { readQueue } from "../lib/queue.mjs";
import { fromLocal } from "../lib/time.mjs";
import { notifyChunked, unread } from "../lib/notify.mjs";
import { pendingLessons, readMemory } from "../lib/memory.mjs";

const now = Date.now(), day = 86400e3, q = readQueue();
const t = (x) => fromLocal(x.at).getTime();
const line = (x) => `${x.at.slice(5).replace("T", " ")} ${x.platform} ${x.kind}${x.trial ? ` (trial:${x.trial})` : ""}${x.link ? " " + x.link : ""}`;
const done = q.filter((x) => x.status === "published" && t(x) > now - day);
const next = q.filter((x) => ["pending", "prepared"].includes(x.status || "pending") && t(x) >= now && t(x) < now + day);
const bad = q.filter((x) => x.status === "publishing" || (["failed", "missed"].includes(x.status) && t(x) > now - day));
const left = q.filter((x) => ["pending", "prepared"].includes(x.status || "pending") && t(x) >= now).length;

const reminders = ["comments", "dms"].flatMap((job) => unread(loadState(job, {})));
const tokenState = loadState("tokens", {});
if (tokenState.threads?.expiresAt) {
  const days = Math.floor((Date.parse(tokenState.threads.expiresAt) - now) / day);
  if (Number.isFinite(days) && days <= 10) {
    reminders.push(`Threads token expires in ${days} day(s): check bin/refresh-tokens.mjs`);
  }
}
const pending = pendingLessons(readMemory());
if (pending.length) {
  reminders.push(`${pending.length} performance lesson(s) awaiting review (run: node bin/memory.mjs)`);
}

const msg = [
  `Published (24h): ${done.length}`, ...done.map(line), "",
  `Next 24h: ${next.length}`, ...next.map(line), "",
  ...(bad.length ? [`Problems: ${bad.length}`, ...bad.map((x) => `${line(x)} (${x.status}${x.status === "publishing" ? ": verify on X before retrying" : x.error ? ": " + x.error.slice(0, 80) : ""})`), ""] : []),
  ...(reminders.length ? ["Reminders:", ...reminders.map((r) => `- ${r}`), ""] : []),
  `Still queued: ${left}`,
].join("\n");

if (process.argv.includes("--print")) console.log(msg);
else console.log((await notifyChunked("Daily social summary", msg, bad.length ? 3 : 2)) ? "sent" : msg);
