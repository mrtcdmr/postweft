// Manage individual posts by the stable ID printed by list. A post can be moved or cancelled until it is sent, also when it
// already waits at the platform ("prepared", up to 45 minutes before its time).
import { readQueue, saveItem, withQueueItem } from "../lib/queue.mjs";
import { TZ } from "../lib/config.mjs";
import { fromLocal, validPostingTime } from "../lib/time.mjs";
import { prepareAnew, removeCopies } from "../lib/media.mjs";
import { noAnswer, whyNot } from "../lib/net.mjs";
import { reschedule, uploadShort } from "../lib/youtube.mjs";

// YouTube publishes a scheduled video by itself, so it has to hear about the change first.
async function tellYoutube(item, time) {
  if (item.session) { // an upload without an answer: has the video arrived?
    const r = await uploadShort(item.video, { session: item.session, onlyAsk: true });
    delete item.session;
    if (r) Object.assign(item, { mediaId: r.id, link: r.link, status: "prepared" });
  }
  if (item.status === "prepared" && !(await reschedule(item.mediaId, time))) item.status = "pending"; // removed by hand
}

const [command, id, at, ...rest] = process.argv.slice(2);
try {
  if (command === "list" && !at && !rest.length) {
    if (id && !validPostingTime(id + "T12:00")) throw new Error("Use YYYY-MM-DD for the local date.");
    const rows = readQueue().filter(row => ["pending", "prepared", "publishing"].includes(row.status || "pending")
      && (!id || row.at.startsWith(id + "T"))).sort((a, b) => a.at.localeCompare(b.at));
    console.log(JSON.stringify({ timezone: TZ, posts: rows.map(row => ({
      id: row._file, platform: row.platform, at: row.at, kind: row.kind, status: row.status || "pending", caption: row.caption,
    })) }, null, 2));
  } else if (id && !rest.length && ((command === "move" && at) || (command === "cancel" && !at))) {
    await withQueueItem(id, async item => {
      const status = item.status || "pending";
      if (status !== "pending" && (status !== "prepared" || item.sentAt || item.platform === "tiktok"))
        throw new Error(`This post can no longer change (status: ${status}).`);
      if (command === "move" && (!validPostingTime(at) || fromLocal(at) <= new Date())) throw new Error(`Choose a future time in ${TZ}: YYYY-MM-DDTHH:MM`);
      if (item.platform === "youtube") await tellYoutube(item, command === "move" ? fromLocal(at).toISOString() : null);
      else if (status === "prepared") prepareAnew(item);
      if (command === "move") item.at = at;
      else { item.status = "cancelled"; removeCopies(item); }
      saveItem(item);
      console.log(item._file, item.status || "pending", item.at, TZ, command === "cancel" && item.mediaId ? "(the video stays private on YouTube)" : "");
    });
  } else throw new Error("Usage: queue.mjs list [YYYY-MM-DD] | move ID YYYY-MM-DDTHH:MM | cancel ID");
} catch (e) { console.error(noAnswer(e) ? `YouTube did not answer (${whyNot(e)}). Nothing was changed; try again.` : e.message); process.exitCode = 1; }
