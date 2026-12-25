// Phone notifications through ntfy (https://ntfy.sh). Install the ntfy app and subscribe to your topic.
// Pick a long random topic name: anyone who knows it can read your notifications.
// CLI: node lib/notify.mjs "Title" "Message" [priority] [tag]
import { pathToFileURL } from "node:url";
import { config } from "./config.mjs";

// The topic from config.example.json is public: never send to it (anyone could read the messages).
export const EXAMPLE_TOPIC = "pick-a-long-random-name-here";
// Apple APNs rejects push payloads over 4096 bytes (including JSON escaping + APNs envelope).
// Keep each body at most 3000 bytes so iOS notifications never drop silently.
export const MAX_NOTIFY_BYTES = 3000;

const clip = (s, n) => {
  let out = String(s || "");
  while (Buffer.byteLength(out) > n) out = out.slice(0, -10);
  return out;
};

// Split a long message on paragraph (or line) boundaries so each chunk stays within maxBytes.
export function splitMessage(message, maxBytes = 2600) {
  const text = String(message || "").trim();
  if (!text || Buffer.byteLength(text) <= maxBytes) return [text];
  const parts = [];
  let current = "";
  const pushBlock = (block, sep) => {
    const next = current ? current + sep + block : block;
    if (Buffer.byteLength(next) <= maxBytes) { current = next; return; }
    if (current) { parts.push(current); current = ""; }
    if (Buffer.byteLength(block) <= maxBytes) { current = block; return; }
    for (const line of block.split("\n")) {
      const nextLine = current ? current + "\n" + line : line;
      if (Buffer.byteLength(nextLine) <= maxBytes) current = nextLine;
      else {
        if (current) parts.push(current);
        current = clip(line, maxBytes);
      }
    }
  };
  for (const para of text.split("\n\n")) pushBlock(para, "\n\n");
  if (current) parts.push(current);
  return parts;
}

export async function notify(title, message, priority = 3, tag = "", { sequenceId, actions, fetchFn = fetch } = {}) {
  const topic = config.notify?.ntfyTopic;
  if (!topic || topic === EXAMPLE_TOPIC) return false;
  try {
    const payload = {
      topic,
      title: String(title).slice(0, 120),
      message: clip(String(message), MAX_NOTIFY_BYTES),
      priority: Number(priority),
      tags: tag ? [tag] : [],
      ...(sequenceId ? { sequence_id: String(sequenceId) } : {}),
      ...(Array.isArray(actions) && actions.length ? { actions } : {}),
    };
    const r = await fetchFn(config.notify.ntfyServer || "https://ntfy.sh/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    return r.ok;
  } catch {
    return false; // a failed notification must never stop the real work
  }
}

// Reading comments or messages fails now and then. After three runs in a row the phone hears it, once, and once more when
// it works again. "state" is the saved state of the job.
const LONG = 3; // runs
export const unread = (state) => Object.entries(state.down || {}).filter(([, d]) => d.runs >= LONG)
  .map(([what, d]) => `${what} cannot be read since ${d.since.slice(0, 16).replace("T", " ")} UTC, so nobody is answered there`);
export async function reading(state, what, error, { within = "three days", send = notify } = {}) {
  state.down ||= {};
  const now = state.down[what];
  if (!error) {
    if (now?.told) await send(`${what}: works again`, `They could not be read since ${now.since.slice(0, 16).replace("T", " ")} UTC. What came in since then is dealt with now, unless it is older than ${within}.`, 2, "white_check_mark");
    delete state.down[what];
    return;
  }
  const { since = new Date().toISOString(), runs = 0, told = false } = now || {};
  state.down[what] = { since, runs: runs + 1, told };
  if (runs + 1 >= LONG && !told) state.down[what].told = await send(`${what} cannot be read`, `Nobody has been answered since ${since.slice(0, 16).replace("T", " ")} UTC.\n\n${String(error.message || error).slice(0, 300)}\n\nnode bin/setup-check.mjs --online shows whether the sign-in is still valid.`, 4, "warning");
}

// Send a potentially long notification as 1..maxParts APNs-safe chunks (numbered "1/2", "2/2" when split).
export async function notifyChunked(title, message, priority = 3, tag = "", { maxBytes = 2600, maxParts = 4, delayMs = 600, sequenceId, actions, fetchFn = fetch } = {}) {
  const parts = splitMessage(message, maxBytes).slice(0, maxParts);
  let ok = true;
  for (let i = 0; i < parts.length; i++) {
    if (i > 0 && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    const partTitle = parts.length > 1 ? `${String(title).slice(0, 110)} (${i + 1}/${parts.length})` : title;
    const partSeq = sequenceId ? (parts.length > 1 ? `${sequenceId}-${i + 1}` : sequenceId) : undefined;
    const sent = await notify(partTitle, parts[i], priority, tag, {
      sequenceId: partSeq,
      actions: i === parts.length - 1 ? actions : undefined,
      fetchFn,
    });
    if (!sent) ok = false;
  }
  return ok;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [t, m, p, tag] = process.argv.slice(2);
  const topic = config.notify?.ntfyTopic;
  if (!topic || topic === EXAMPLE_TOPIC) {
    console.log("not sent: set notify.ntfyTopic in config.json to your own long random name (the example name is public)");
    process.exit(1);
  }
  console.log((await notify(t, m, p || 3, tag)) ? "sent" : "not sent (check notify.ntfyServer and your connection)");
}
