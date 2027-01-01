#!/usr/bin/env node
// Publishes due posts from the queue. Run it every 5 minutes from cron (see examples/crontab.txt).
// Videos are uploaded and processed 45 minutes early, images 10 minutes early, then published on time.
// A post more than 3 hours late is marked "missed" instead of being published late. Three failures -> "failed".
// When a platform does not answer at all, that is no failure of the post: it is tried again until it is 3 hours late.
// A post goes out once. The answer to a request can get lost although the post is out, so before anything is sent again
// the platform is asked what became of the first request.
// Facebook: the files go up early and stay invisible. A Reel appears a few minutes after its time, when Facebook has processed it.
// YouTube: the Short is uploaded 45 minutes early as private with a publish time, and YouTube publishes it on time.
// TikTok: at the planned time the video is sent to the TikTok app's inbox as a draft and you get a phone notification
// with the caption; you finish and post it in the app (direct posting needs an audited TikTok app).
import { config, logger } from "../lib/config.mjs";
import { readQueue, saveItem, withQueueItem } from "../lib/queue.mjs";
import { fromLocal } from "../lib/time.mjs";
import { prepareAnew, publicUrl, removeCopies } from "../lib/media.mjs";
import { containerState, createContainer, labelPost, newestPosts, processed, publishContainer } from "../lib/meta.mjs";
import { noAnswer, whyNot } from "../lib/net.mjs";
import { threadsText } from "../lib/text.mjs";
import { notify } from "../lib/notify.mjs";
import { ask } from "../lib/phone.mjs";
import { uploadShort, yt } from "../lib/youtube.mjs";
import { uploadToInbox, inboxStatus } from "../lib/tiktok.mjs";
import { X_API, xAccessToken } from "../lib/x.mjs";
import { xTextProblem } from "../lib/x-text.mjs";
import { publishBluesky } from "../lib/bluesky.mjs";
import { publishLinkedin } from "../lib/linkedin.mjs";

const log = logger("publish");
const now = Date.now(), MIN = 60e3;
const LABEL = { instagram: "Instagram", threads: "Threads", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok", x: "X", bluesky: "Bluesky", linkedin: "LinkedIn" };
if (config.demo === true) { console.log("Account-free demo queue. Publishing is disabled."); process.exit(0); }

const captionOf = (item) => (item.platform === "threads" ? threadsText(item.caption || "") : item.caption || "");

function published(item, { id, link } = {}) {
  removeCopies(item);
  for (const k of ["error", "tries", "waiting", "sentAt", "ready", "accepted", "session"]) delete item[k];
  Object.assign(item, { status: "published", link: link || item.link, mediaId: id || item.mediaId, publishedAt: new Date().toISOString() });
  saveItem(item);
  log("published", item.platform + (item.trial ? ` trial:${item.trial}` : ""), item.link || item.mediaId || "(link unknown)");
}

// ---- Instagram, Threads and Facebook: the platform gets and processes the media (the container), then the container is published.

async function createStep(item) {
  removeCopies(item); // of an attempt that failed
  const open = item.platform === "facebook" ? (url) => ({ url }) : publicUrl; // Facebook takes the file itself
  const [video, image, ...media] = [item.video, item.image, ...(item.media || [])].map((f) => (f ? open(f) : null));
  const cover = item.cover && item.platform === "instagram" ? publicUrl(item.cover) : null;
  item.uploaded = [video, image, cover, ...media].map((m) => m?.name).filter(Boolean);
  item.container = await createContainer(item.platform, item.kind, {
    caption: captionOf(item), videoUrl: video?.url, imageUrl: image?.url, coverUrl: cover?.url, topicTag: item.topicTag ?? config.threads?.topicTag,
    items: media.map((m) => m.url), trial: item.trial, alt: item.alt, aiLabel: item.aiLabel,
  });
  item.status = "prepared"; delete item.ready; saveItem(item);
}

// The request to publish was sent, but no answer came. Is the post out? Returns it, or null when it is not.
async function whatBecameOf(item) {
  const text = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const others = new Set(readQueue().map((x) => x.mediaId));
  const out = (await newestPosts(item.platform, item.kind)).find((p) => p.at >= Date.parse(item.sentAt) - MIN && !others.has(p.id)
    && (item.kind === "story" || text(p.text) === text(captionOf(item))));
  if (out) return out;
  const { code, id, link } = await containerState(item.platform, item.container).catch((e) => { if (noAnswer(e)) throw e; return { code: "UNKNOWN" }; });
  if (code === "PUBLISHED") return { id, link }; // out, but not in the list (a Trial Reel, for example)
  delete item.sentAt;
  if (code === "IN_PROGRESS") delete item.ready;
  else if (code !== "FINISHED") prepareAnew(item);
  return null;
}

// Facebook has accepted a Reel and publishes it by itself. Has it?
async function reelStep(item, due) {
  const { code, detail, id, link } = await processed(item.platform, item.container, 5); // about a minute; the next run asks again
  if (code === "PUBLISHED") return published(item, { id, link });
  if (code === "ERROR" || code === "EXPIRED") { prepareAnew(item); throw new Error(`processing failed: ${detail}`); }
  if (Date.now() > due + 60 * MIN) throw Object.assign(new Error(`Facebook has not published it: the Reel is still being processed. ${link}`), { final: true });
  log("not public yet", item._file);
}

async function containerStep(item, due) {
  if (item.accepted) return reelStep(item, due);
  if (item.sentAt) {
    const out = await whatBecameOf(item);
    if (out) return published(item, out);
  }
  if (await markMissed(item, due)) return;
  const hasVideo = item.video || (item.media || []).some((f) => /\.(mp4|mov|m4v|webm)$/i.test(f));
  const early = hasVideo ? 45 * MIN : item.image || item.media ? 10 * MIN : 0;
  if (item.status !== "prepared" && now >= due - early) await createStep(item);
  if (item.status === "prepared" && !item.ready) {
    const { code, detail, id, link } = await processed(item.platform, item.container, 16); // up to four minutes; other posts wait too
    if (code === "IN_PROGRESS") { log("still processing", item._file); return; }
    if (code === "PUBLISHED") return published(item, { id, link }); // the request whose answer got lost has arrived
    if (code === "ERROR" || code === "EXPIRED") { prepareAnew(item); throw new Error(`processing failed: ${detail}`); }
    item.ready = true; saveItem(item); log("prepared", item._file);
  }
  if (item.status === "prepared" && Date.now() >= due) {
    item.sentAt = new Date().toISOString(); saveItem(item);
    const out = await publishContainer(item.platform, item.container, { caption: captionOf(item), aiLabel: item.aiLabel });
    if (out) return published(item, out);
    item.accepted = true; saveItem(item);
    await reelStep(item, due);
  }
}

// Facebook takes the AI label on pictures and texts only after they are out.
async function labelStep(item) {
  if (item.platform !== "facebook" || !item.aiLabel || item.kind === "reel") return;
  try { await labelPost(item.mediaId); log("labelled", item._file); }
  catch (e) {
    log("ERROR label", item._file, e.message);
    await ask("AI label is missing", `${about(item)}\n\nThe post is out, but Facebook did not take the AI label (${(noAnswer(e) ? whyNot(e) : e.message).slice(0, 200)}). Switch it on in the post itself.`, { priority: 4, tag: "warning", link: item.link });
  }
}

// ---- YouTube

async function youtubeStep(item, due) {
  if (item.status !== "prepared") {
    const publishAt = due > now + 3 * MIN ? new Date(due).toISOString() : null; // late or on time: public right away
    const r = tooLate(due) && !item.session ? null : await uploadShort(item.video, {
      title: item.title || (item.caption || "").split("\n")[0], description: item.caption || "", publishAt, aiLabel: item.aiLabel,
      session: item.session, started: (session) => { item.session = session; saveItem(item); }, onlyAsk: tooLate(due) });
    if (!r) return markMissed(item, due);
    Object.assign(item, { mediaId: r.id, link: r.link });
    if (r.privacy !== "private" || config.youtube?.privacy === "private") return published(item);
    for (const k of ["session", "error", "tries", "waiting"]) delete item[k];
    item.status = "prepared"; saveItem(item); log("prepared", item._file, r.link);
  }
  if (now < due) return;
  // YouTube publishes by itself. Has it?
  const { status } = (await yt("GET", "/videos", { part: "status", id: item.mediaId })).items?.[0] || {};
  if (status && status.privacyStatus !== "private") return published(item);
  const reason = !status ? "the video is no longer there" : status.rejectionReason || status.failureReason;
  if (reason || now > due + 30 * MIN)
    throw Object.assign(new Error(`YouTube has not published it: ${reason || "the video is still private"}. ${item.link}`), { final: true });
  log("not public yet", item._file);
}

// ---- TikTok

async function tiktokStep(item, due) {
  if (now < due) return;
  if (item.status !== "prepared") {
    const arrived = item.publishId && !/PROCESSING/.test(await inboxStatus(item.publishId, 3).catch((e) => { if (noAnswer(e)) throw e; return "PROCESSING"; }));
    if (!arrived) {
      if (await markMissed(item, due)) return;
      await uploadToInbox(item.video, { started: (id) => { item.publishId = id; saveItem(item); } });
    }
    item.status = "prepared"; saveItem(item); // never upload twice
  }
  const st = await inboxStatus(item.publishId, item.tries ? 2 : 8);
  if (st === "PROCESSING_UPLOAD") { log("tiktok still processing", item._file); return; }
  item.inbox = true;
  published(item, { link: "TikTok app inbox (draft)" });
  const label = item.aiLabel ? 'Before you post it, switch on "AI-generated content" under More options. ' : "";
  await notify("TikTok draft is ready", `Open TikTok, tap the notification and post it. ${label}Caption to paste:\n\n${item.caption || ""}`, 4, "movie_camera");
}

// ---- X

async function xStep(item) {
  if (!config.x) throw new Error("X is not enabled in config.json");
  if (item.kind !== "text" || item.video || item.image || item.media || item.cover)
    throw new Error("X queue items must be text posts");
  const problem = xTextProblem(item.caption);
  if (problem) throw new Error(problem);
  const token = await xAccessToken();
  // Persist this before sending. After a timeout or interruption a second request could publish a duplicate.
  saveItem({ ...item, status: "publishing" });
  item.status = "publishing";
  const response = await fetch(X_API + "/tweets", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: item.caption }),
    signal: AbortSignal.timeout(30000),
    redirect: "error",
  });
  if (!response.ok) {
    if ([400, 401, 402, 403, 404, 422, 429].includes(response.status)) item.status = "pending";
    throw new Error(`X rejected the publish request (HTTP ${response.status})`);
  }
  const { data } = await response.json();
  if (typeof data?.id !== "string" || !/^\d+$/.test(data.id)) throw new Error("X did not return a post ID");
  const postLink = `https://x.com/i/web/status/${data.id}`;
  delete item.error;
  saveItem({ ...item, status: "published", link: postLink, mediaId: data.id, publishedAt: new Date().toISOString() });
  log("published", "x", postLink);
}

// ---- Bluesky (AT Protocol)

async function blueskyStep(item) {
  if (!config.bluesky) throw new Error("Bluesky is not enabled in config.json");
  saveItem({ ...item, status: "publishing" });
  item.status = "publishing";
  const images = item.media?.length ? item.media : item.image ? [item.image] : [];
  const res = await publishBluesky({ text: item.caption || "", images, alt: item.alt || [] });
  published(item, { id: res.id, link: res.link });
}

// ---- LinkedIn (Posts REST API)

async function linkedinStep(item) {
  if (!config.linkedin) throw new Error("LinkedIn is not enabled in config.json");
  saveItem({ ...item, status: "publishing" });
  item.status = "publishing";
  const res = await publishLinkedin({ text: item.caption || "", image: item.image || null, alt: item.alt?.[0] || "" });
  published(item, { id: res.id, link: res.link });
}

// ---- What all of them share

const tooLate = (due) => now > due + 3 * 3600e3;
const about = (item) => `${LABEL[item.platform] || item.platform}, ${item.at.slice(11, 16)}: ${captionOf(item).split("\n")[0].slice(0, 80) || item.kind}\n${item._file}`;

// A button on the phone that puts the post back into the queue
const again = (item, label) => ({ label, todo: { do: "post", file: item._file }, until: Date.now() + 2 * 86400e3 });

async function markMissed(item, due) {
  if (!tooLate(due)) return false;
  item.status = "missed"; removeCopies(item);
  saveItem(item);
  log("MISSED", item._file);
  await ask("Post missed", `${about(item)}\n\nIt was not published on time.${item.error ? " " + item.error.slice(0, 300) : ""}`, { priority: 4, tag: "warning", ...again(item, "Publish now") });
  return true;
}

async function publishError(item, e, due) {
  const uncertain = ["x", "bluesky", "linkedin"].includes(item.platform) && item.status === "publishing", silent = !uncertain && noAnswer(e);
  item.error = uncertain ? `${LABEL[item.platform]} publication could not be confirmed. Check the account before requeueing.`
    : silent ? `${LABEL[item.platform]} did not answer (${whyNot(e)})` : e.message;
  if (silent) {
    log("ERROR", item._file, item.error, "- again on the next run");
    if (now > due + 10 * MIN && !item.waiting)
      item.waiting = await notify("Post is waiting", `${about(item)}\n\n${item.error}. It is tried again every few minutes and goes out as soon as it works, up to three hours late.`, 3, "hourglass");
    saveItem(item);
    return;
  }
  item.tries = (item.tries || 0) + 1;
  if (uncertain || e.final || item.tries >= 3) {
    // Meta sometimes reports an error although the post is out.
    const out = item.sentAt && !e.final ? await whatBecameOf(item).catch(() => null) : null;
    if (out) return published(item, out);
    item.status = "failed"; removeCopies(item);
  }
  saveItem(item);
  log("ERROR", item._file, item.error);
  if (item.status === "failed")
    await ask("Post failed", `${about(item)}\n\n${item.error.slice(0, 300)}`, { priority: 4, tag: "warning", link: item.link, ...(uncertain || e.final ? {} : again(item, "Try again")) });
}

const STEP = {
  instagram: containerStep, threads: containerStep, facebook: containerStep, youtube: youtubeStep, tiktok: tiktokStep,
  x: async (item, due) => { if (!(await markMissed(item, due)) && (item.status || "pending") === "pending" && now >= due) await xStep(item); },
  bluesky: async (item, due) => { if (!(await markMissed(item, due)) && (item.status || "pending") === "pending" && now >= due) await blueskyStep(item); },
  linkedin: async (item, due) => { if (!(await markMissed(item, due)) && (item.status || "pending") === "pending" && now >= due) await linkedinStep(item); },
};

async function processItem(item) {
  if (!["pending", "prepared"].includes(item.status || "pending")) return;
  const due = fromLocal(item.at).getTime();
  try { await (STEP[item.platform] || containerStep)(item, due); }
  catch (e) { await publishError(item, e, due); }
  if (item.status === "published") await labelStep(item);
}

// Preparing a video can take minutes. What only has to be sent goes first.
const quick = (x) => x.ready || (x.status === "prepared" && ["youtube", "tiktok"].includes(x.platform)) || !(x.video || x.image || x.media);
const waiting = readQueue().filter((x) => ["pending", "prepared"].includes(x.status || "pending") && now >= fromLocal(x.at).getTime() - 45 * MIN);
for (const { _file } of [...waiting.filter(quick), ...waiting.filter((x) => !quick(x))]) {
  try { await withQueueItem(_file, processItem); }
  catch (e) { if (!["EBUSY", "ENOENT"].includes(e.code)) throw e; }
}
