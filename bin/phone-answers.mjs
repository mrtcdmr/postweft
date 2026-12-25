#!/usr/bin/env node
// Does what the buttons in the phone messages say: sends a suggested answer, publishes a missed post after all.
// Run it every minute from cron (see examples/crontab.txt). While this job is not running, the messages come without these
// buttons. As long as no button waits, a run does not even go online.
import { config, logger, statePath } from "../lib/config.mjs";
import { sendAnswer } from "../lib/answer.mjs";
import { ask, awake, open, pressed, rememberSent, take } from "../lib/phone.mjs";
import { noAnswer, whyNot } from "../lib/net.mjs";
import { withLock, withQueueItem, saveItem } from "../lib/queue.mjs";
import { toLocal } from "../lib/time.mjs";

const log = logger("phone");
const quoted = (s) => `"${s}"`;

const DO = {
  async answer(t) {
    if (Date.now() > t.until) return ["Too late to answer", `${t.dm ? "Instagram only allows an answer within 24 hours of the last message." : "The suggestion is more than a week old."} Nothing was sent.`, 3, "hourglass"];
    try {
      const sent = await sendAnswer(t, t.text);
      if (sent?.id) rememberSent(sent.id);
    } catch (e) {
      log("ERROR send", t.platform, e.message);
      if (noAnswer(e)) return ["Answer not confirmed", `${whyNot(e)}. Look whether it is there before you write it again:\n\n${t.text}`, 4, "warning"];
      return ["Answer could not be sent", `${e.message.slice(0, 300)}\n\n${t.text}`, 4, "warning"];
    }
    return ["Answer sent", quoted(t.text), 2, "white_check_mark"];
  },
  // The post goes back to the queue, and the next run of the publisher sends it.
  async post(t) {
    return withQueueItem(t.file, (item) => {
      if (!["failed", "missed"].includes(item.status)) return ["Nothing to do", `${t.file} is ${item.status} already.`, 2];
      const { date, time } = toLocal(new Date());
      for (const k of ["error", "tries", "waiting"]) delete item[k];
      // Sent once without an answer: the publisher asks the platform first what became of it.
      Object.assign(item, { at: `${date}T${time}`, status: item.sentAt && item.container ? "prepared" : "pending" });
      saveItem(item);
      return ["It goes out now", `${t.file}: within a few minutes.`, 2, "rocket"];
    });
  },
};

async function run() {
  awake();
  if (!config.notify?.ntfyTopic) return;
  const buttons = open();
  if (!buttons.length) return;
  let codes;
  try { codes = await pressed(buttons); } catch (e) { log("ERROR read", whyNot(e)); return; } // again in a minute
  for (const code of codes) {
    const todo = take(code);
    if (!todo) continue;
    let told;
    try { told = await DO[todo.do](todo); }
    catch (e) { log("ERROR", todo.do, e.message); told = ["That did not work", e.message.slice(0, 300), 4, "warning"]; }
    const [title, message, priority, tag] = told;
    log(todo.do, todo.platform || todo.file, title);
    await ask(title, message, { priority, tag, link: todo.link });
  }
}

try { await withLock(statePath("phone") + ".lock", run); }
catch (e) { if (e.code !== "EBUSY") throw e; }
