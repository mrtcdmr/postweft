// Buttons in the phone messages: "Send" for a suggested answer, "Publish now" for a missed post. What a button does is
// kept here under a random code that works once. The button posts only this code to a second private ntfy topic, where
// bin/phone-answers.mjs (cron, every minute) picks it up. So nothing on the internet has to reach this machine, and no
// text comes from outside: whoever finds the topic can send nothing but codes that do not exist.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config, STATE } from "./config.mjs";
import { notify } from "./notify.mjs";

const DIR = join(STATE, "phone"), TOPIC = join(DIR, "topic"), SENT = join(DIR, "sent.json"), CODE = /^[\w-]{22}$/;
const url = () => `${(config.notify?.ntfyServer || "https://ntfy.sh/").replace(/\/$/, "")}/${readFileSync(TOPIC, "utf8")}`;
const file = (code) => join(DIR, code + ".json");
const DAY = 86400e3;

// bin/phone-answers.mjs calls this in every run. The second topic is made up once and never shown.
export function awake() {
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  if (!existsSync(TOPIC)) writeFileSync(TOPIC, randomBytes(24).toString("base64url"), { mode: 0o600 });
  utimesSync(TOPIC, new Date(), new Date());
}

// A button that nobody listens to is worse than none, so they are only offered while that job is running.
export const listening = () => { try { return Date.now() - statSync(TOPIC).mtimeMs < 10 * 60e3; } catch { return false; } };

// Sends a message, with a button that does `todo` until the time `until` and one that opens `link`.
export async function ask(title, message, { label, todo, until, link, priority = 3, tag = "" } = {}) {
  const actions = [];
  const code = todo && listening() ? randomBytes(16).toString("base64url") : null;
  if (code) {
    writeFileSync(file(code), JSON.stringify({ ...todo, until }), { flag: "wx", mode: 0o600 });
    actions.push({ action: "http", label, url: url(), method: "POST", body: code, clear: true });
  }
  if (link) actions.push({ action: "view", label: "Open", url: link });
  const sent = await notify(title, message, priority, tag, { actions });
  if (!sent && code) rmSync(file(code), { force: true });
  return sent;
}

// The buttons nobody has pressed yet. They are forgotten a day after their time, so that a late press still gets an answer.
export function open() {
  const list = [];
  for (const f of readdirSync(DIR)) {
    if (!CODE.test(f.slice(0, -5)) || !f.endsWith(".json")) continue;
    const { until } = JSON.parse(readFileSync(join(DIR, f), "utf8"));
    if (Date.now() > until + DAY) rmSync(join(DIR, f), { force: true });
    else list.push({ code: f.slice(0, -5), since: statSync(join(DIR, f)).mtimeMs });
  }
  return list;
}

// The codes that have arrived since the oldest open button. A code works once, so reading a message twice does no harm.
export async function pressed(buttons) {
  const since = Math.floor(Math.min(...buttons.map((b) => b.since)) / 1000) - 60;
  const r = await fetch(`${url()}/json?poll=1&since=${since}`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`ntfy: HTTP ${r.status}`);
  const messages = (await r.text()).split("\n").filter(Boolean).map((line) => JSON.parse(line)).filter((m) => m.event === "message");
  return [...new Set(messages.map((m) => m.message))].filter((code) => buttons.some((b) => b.code === code));
}

// What the button does, or null when it has been done already. The code is used up before anything is sent.
export function take(code) {
  const taken = file(code) + ".taken";
  try { renameSync(file(code), taken); } catch { return null; }
  const todo = JSON.parse(readFileSync(taken, "utf8"));
  rmSync(taken);
  return todo;
}

// The ids of the answers that were sent with a button, and when. Without them bin/reply-comments.mjs would take such an answer
// for one that was written by hand, and that settles the questions of the others in the thread as well.
export const sentAnswers = () => { try { return JSON.parse(readFileSync(SENT, "utf8")); } catch { return {}; } };
export function rememberSent(id) {
  const all = { ...sentAnswers(), [id]: Date.now() };
  writeFileSync(SENT + ".new", JSON.stringify(Object.fromEntries(Object.entries(all).filter(([, t]) => Date.now() - t < 7 * DAY))), { mode: 0o600 });
  renameSync(SENT + ".new", SENT);
}
