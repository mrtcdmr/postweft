// Manage individual posts by the stable ID printed by list.
import { readQueue, saveItem, withQueueItem } from "../lib/queue.mjs";
import { TZ } from "../lib/config.mjs";
import { fromLocal, validPostingTime } from "../lib/time.mjs";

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
    await withQueueItem(id, item => {
      if ((item.status || "pending") !== "pending") throw new Error(`Only pending posts can change (status: ${item.status}).`);
      if (command === "move") {
        if (!validPostingTime(at) || fromLocal(at) <= new Date()) throw new Error(`Choose a future time in ${TZ}: YYYY-MM-DDTHH:MM`);
        item.at = at;
      } else item.status = "cancelled";
      saveItem(item);
      console.log(item._file, item.status || "pending", item.at, TZ);
    });
  } else throw new Error("Usage: queue.mjs list [YYYY-MM-DD] | move ID YYYY-MM-DDTHH:MM | cancel ID");
} catch (e) { console.error(e.message); process.exitCode = 1; }
