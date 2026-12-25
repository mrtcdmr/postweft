#!/usr/bin/env node
// 72-hour review (official APIs only). Measures mature posts (72 hours – 14 days old) on Instagram, Threads and YouTube, up to
// 10 per platform and run, saves them in state/memory.json next to the median of the same kind of post (photos with photos, Reels
// with Reels) and sends one message with the results.
// It learns from styles, never from a single post: the AI gives every post a style (question, call, how-to ...) without seeing
// the numbers. A style with at least five posts is compared with the other posts of its kind by a rank test (lib/styles.mjs),
// and only a clear difference becomes a lesson, "pending" for your approval.
// Trial Reels are not measured against normal posts. The openings of one test (queue-add --test) are compared with each
// other after 72 hours, and your phone hears which one people stayed for. A close race waits for up to a week.
// Usage:
//   node bin/analyze-posts.mjs [--dry] [--all] [--no-ai] [--json] [instagram|threads|youtube]
//   node bin/analyze-posts.mjs --recheck [--dry] [--json]   rate the saved posts again by their own kind, measure again what was
//                              saved without views, and list the lessons that rest on a single post (once, after an update)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { config, env, logger, QUEUE } from "../lib/config.mjs";
import { api, IG_USER } from "../lib/meta.mjs";
import { yt, recentVideos } from "../lib/youtube.mjs";
import { askJsonObject } from "../lib/ai.mjs";
import { notify, notifyChunked } from "../lib/notify.mjs";
import { addLesson, normKey, readMemory, recordAnalysis, writeMemory } from "../lib/memory.mjs";
import { readQueue } from "../lib/queue.mjs";
import { judgeOpenings, openingLesson, openingReport, openingRow, readyTests, TRIAL_METRICS } from "../lib/openings.mjs";
import { buildStylePrompt, classifyPost, firstLine, instagramShortcode, pickMaturePosts, rerate, resultsReport, STYLES, styleLessons, unmeasured } from "../lib/analyze.mjs";

const dry = process.argv.includes("--dry");
const all = process.argv.includes("--all");
const noAi = process.argv.includes("--no-ai");
const asJson = process.argv.includes("--json");
const only = process.argv.slice(2).find((a) => ["instagram", "threads", "youtube"].includes(a));
const log = logger("analyze");

const flat = (data = []) => Object.fromEntries(data.map((m) => [m.name, m.total_value?.value ?? m.values?.at(-1)?.value]));

function trialShortcodes() {
  const codes = new Set();
  if (!existsSync(QUEUE)) return codes;
  for (const f of readdirSync(QUEUE).filter((name) => name.endsWith(".json"))) {
    try {
      const item = JSON.parse(readFileSync(join(QUEUE, f), "utf8"));
      if (item.platform === "instagram" && item.status === "published" && item.trial) {
        const code = instagramShortcode(item.link);
        if (code) codes.add(code);
      }
    } catch { /* ignore unreadable queue files */ }
  }
  return codes;
}

async function fetchThreads() {
  const th = await api("threads", "GET", "/me/threads", { fields: "id,text,timestamp,permalink,media_type", limit: "30" });
  return (th.data || [])
    .filter((m) => m.media_type !== "REPOST_FACADE")
    .map((m) => ({
      platform: "threads",
      id: m.id,
      at: m.timestamp,
      kind: { TEXT_POST: "text", IMAGE: "image", VIDEO: "video", CAROUSEL_ALBUM: "carousel" }[m.media_type] || "text",
      firstLine: firstLine(m.text),
      text: String(m.text || "").slice(0, 600),
      link: m.permalink || "",
    }));
}

async function fetchInstagram() {
  const trials = trialShortcodes();
  const ig = await api("instagram", "GET", `/${IG_USER}/media`, {
    fields: "id,caption,timestamp,like_count,comments_count,permalink,media_type,media_product_type",
    limit: "30",
  });
  return (ig.data || []).map((m) => {
    const isTrial = trials.has(instagramShortcode(m.permalink));
    const kind = isTrial ? "trial_reel"
      : m.media_product_type === "STORY" ? "story"
      : m.media_product_type === "REELS" ? "reel"
      : m.media_type === "CAROUSEL_ALBUM" ? "carousel"
      : m.media_type === "VIDEO" ? "video" : "image";
    return {
      platform: "instagram",
      id: m.id,
      at: m.timestamp,
      kind,
      firstLine: firstLine(m.caption),
      text: String(m.caption || "").slice(0, 600),
      link: m.permalink || "",
      likes: Number(m.like_count || 0),
      comments: Number(m.comments_count || 0),
    };
  });
}

async function fetchYoutube() {
  const { videos } = await recentVideos(30);
  const published = videos.filter((v) => Date.parse(v.at) <= Date.now());
  if (!published.length) return [];
  const stats = (await yt("GET", "/videos", { part: "statistics,contentDetails", id: published.map((v) => v.id).join(",") })).items || [];
  return published.map((v) => {
    const { statistics: st = {}, contentDetails } = stats.find((x) => x.id === v.id) || {};
    const [, h, m, s] = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(contentDetails?.duration) || [];
    const long = (h || 0) * 3600 + (m || 0) * 60 + Number(s || 0) > 180; // a Short lasts three minutes at most
    return {
      platform: "youtube",
      id: v.id,
      at: v.at,
      kind: long ? "long" : "short",
      firstLine: firstLine(v.title),
      text: String(v.title || "").slice(0, 600),
      link: long ? `https://youtu.be/${v.id}` : `https://youtube.com/shorts/${v.id}`,
      views: st.viewCount == null ? null : Number(st.viewCount),
      likes: Number(st.likeCount || 0),
      comments: Number(st.commentCount || 0),
    };
  });
}

async function measure(post) {
  if (post.platform === "threads") {
    const ins = flat((await api("threads", "GET", `/${post.id}/insights`, { metric: "views" })).data);
    return { ...post, metric: "views", value: ins.views ?? null };
  }
  if (post.platform === "youtube") {
    return { ...post, metric: "views", value: post.views };
  }
  try {
    const ins = flat((await api("instagram", "GET", `/${post.id}/insights`, { metric: "views" })).data);
    return { ...post, metric: "views", value: ins.views ?? null };
  } catch {
    return { ...post, metric: "engagement", value: (post.likes || 0) + (post.comments || 0) };
  }
}

const mem = readMemory();

if (process.argv.includes("--recheck")) {
  const before = new Map();
  for (const a of mem.analyses.filter((x) => x.value === 0 && x.metric === "views" && x.platform !== "youtube")) {
    try {
      const { metric, value } = await measure(a);
      if (metric === "views" && value) { before.set(a, 0); a.value = value; }
    } catch (e) { log("ERROR metrics", a.platform, a.id, e.message.split("\n")[0]); }
  }
  const changed = rerate(mem.analyses, before), lessons = mem.lessons.filter((l) => l.sourceId && l.status !== "rejected");
  if (!dry && changed.length) writeMemory(mem);
  const say = (x) => `${x.value}/${x.baseline ?? "-"} ${x.outcome}`;
  if (asJson) console.log(JSON.stringify({ changed, lessons }, null, 2));
  else {
    console.log(changed.length ? `${changed.length} of ${mem.analyses.length} saved posts are rated differently${dry ? " (--dry: nothing saved)" : ""}:` : "Nothing changed: every saved post is rated by its own kind.");
    for (const a of changed) console.log(`[${a.platform}] ${a.kind}: ${say(a.was)} -> ${say(a)} | ${a.firstLine}`);
    for (const l of lessons) console.log(`Lesson [${l.id}] (${l.status}) rests on one post, which proves nothing: ${l.lesson}\n  Take it back with: node bin/memory.mjs reject ${l.id}`);
  }
  process.exit();
}

const known = [...mem.analyses]; // what this run has measured counts for the posts after it
const fresh = [], results = [], texts = new Map();
const now = Date.now();
const sources = [
  ["instagram", Boolean(config.instagram && env.INSTAGRAM_TOKEN), fetchInstagram],
  ["threads", Boolean(config.threads && env.THREADS_TOKEN), fetchThreads],
  ["youtube", Boolean(config.youtube && env.YOUTUBE_REFRESH_TOKEN), fetchYoutube],
];

for (const [platform, enabled, loader] of sources) {
  if ((only && platform !== only) || !enabled) continue;
  let posts = [];
  try {
    posts = await loader();
  } catch (e) {
    log("ERROR read", platform, e.message.split("\n")[0]);
    continue;
  }
  for (const p of posts) texts.set(p.id, p.text);
  const batch = pickMaturePosts(posts, mem.analyses, { now, limit: all ? 50 : 10 });
  if (!batch.length) {
    log(platform, "no new mature posts");
    continue;
  }

  for (const candidate of batch) {
    let measured;
    try {
      measured = await measure(candidate);
    } catch (e) {
      log("ERROR metrics", platform, candidate.id, e.message.split("\n")[0]);
      continue;
    }
    if (unmeasured(measured, now)) {
      log(platform, candidate.id, "no views reported yet, asked again next time");
      continue;
    }

    const same = (x) => x.platform === platform && x.kind === measured.kind && x.id !== measured.id;
    let pool = known.filter((a) => same(a) && a.metric === measured.metric).map((a) => a.value).slice(-30);
    if (pool.length < 2 && platform === "instagram" && measured.metric === "engagement") // likes and comments come with the list
      pool = posts.filter((x) => same(x) && now - Date.parse(x.at) >= 72 * 3_600_000).map((x) => (x.likes || 0) + (x.comments || 0));
    const cls = classifyPost(measured, pool);

    const entry = {
      id: measured.id,
      platform,
      kind: measured.kind,
      at: measured.at,
      link: measured.link,
      firstLine: measured.firstLine,
      metric: measured.metric,
      value: measured.value,
      baseline: cls.baseline,
      multiplier: cls.multiplier,
      outcome: cls.outcome,
    };

    known.push(entry);
    fresh.push(entry);
    log(dry ? "DRY" : "saved", platform, measured.id, cls.baseline == null ? `${measured.value}, first ${measured.kind} posts` : `${measured.value}/${cls.baseline} (${cls.multiplier}x)`, JSON.stringify(measured.firstLine.slice(0, 50)));
  }
}

// Posts with the same first line have the same style: a text that went to two platforms, or a series, is asked about once
const line = (a) => normKey(a.firstLine), unstyled = known.filter((a) => !a.style && line(a));
const styles = new Map(known.filter((a) => a.style).map((a) => [line(a), a.style]));
const open = new Map(unstyled.filter((a) => !styles.has(line(a))).map((a) => [line(a), texts.get(a.id) || a.firstLine]));
if (!noAi && open.size) {
  try {
    const answer = await askJsonObject(buildStylePrompt([...open.values()]));
    [...open.keys()].forEach((key, i) => Object.hasOwn(STYLES, answer[i + 1]) && styles.set(key, answer[i + 1]));
  } catch (e) {
    log("ERROR styles", e.message.slice(0, 160)); // the results are saved anyway, the next run asks again
  }
}
for (const a of unstyled) if (styles.has(line(a))) a.style = styles.get(line(a));
for (const entry of fresh) recordAnalysis(mem, entry);
results.push(...fresh);
if (fresh.length && !dry) await notifyChunked(`72-hour results · ${fresh.length} post${fresh.length > 1 ? "s" : ""}`, resultsReport(fresh, mem.analyses), 3, "bar_chart");

const lessons = styleLessons(mem.analyses, mem.lessons).map((l) => addLesson(mem, l)).filter(Boolean);
for (const l of lessons) {
  results.push({ platform: l.platform, kind: l.kind, outcome: "lesson", style: l.style, direction: l.direction, lesson: l.lesson, metric: l.metric, lessonId: dry ? "dry" : l.id });
  log(dry ? "DRY" : "saved", "lesson", l.id, l.lesson, l.metric);
}
if (lessons.length && !dry)
  await notifyChunked("Lesson idea", `${lessons.map((l) => `${l.lesson}\n${l.metric}\nApprove with: node bin/memory.mjs approve ${l.id}`).join("\n\n")}`, 3, "mortar_board");

async function trialInsights(post) {
  for (const metric of TRIAL_METRICS) {
    try { return flat((await api("instagram", "GET", `/${post.mediaId}/insights`, { metric })).data); }
    catch (e) { if (metric === TRIAL_METRICS.at(-1)) throw e; } // an older API version does not know the skip rate
  }
}
if ((!only || only === "instagram") && config.instagram && env.INSTAGRAM_TOKEN) {
  for (const { name, posts, last } of readyTests(readQueue(), mem.tests, now)) {
    const measured = await Promise.allSettled(posts.map(async (p) => openingRow(p.test.opening, await trialInsights(p))));
    const lost = measured.filter((m) => m.status === "rejected");
    for (const m of lost) log("ERROR opening test", name, m.reason.message.split("\n")[0]);
    if (lost.length && !last) continue; // tried again tomorrow; after a week the others have to do (a deleted Reel)
    const result = judgeOpenings(measured.filter((m) => m.status === "fulfilled").map((m) => m.value));
    if (!result.winner && !last) { log("opening test", name, "no clear difference yet"); continue; }
    if (!dry) {
      await notify(`Opening test · ${name}`, openingReport(result), 3, result.winner ? "trophy" : "");
      mem.tests.push({ name, date: new Date(now).toISOString(), ...result });
      if (result.winner) addLesson(mem, { platform: "instagram", kind: "reel", lesson: openingLesson(result), status: "pending" });
    }
    results.push({ platform: "instagram", kind: "opening_test", outcome: result.winner ? "decided" : "close", test: name, ...result });
    log(dry ? "DRY" : "saved", "opening test", name, result.winner || "no clear difference");
  }
}

if (!dry && (results.length || unstyled.some((a) => a.style))) writeMemory(mem);
if (asJson || dry) console.log(JSON.stringify(results, null, 2));
else if (!results.length) console.log("No new mature posts (72h–14d) to analyze.");
else {
  for (const r of results) {
    if (r.test) { console.log(`[instagram] OPENING TEST ${r.test} | ${openingReport(r).replace(/\n+/g, " | ")}`); continue; }
    if (r.lesson) { console.log(`LESSON IDEA [${r.lessonId}] ${r.lesson} (${r.metric})`); continue; }
    const usual = r.baseline == null ? `not enough earlier ${r.kind} posts to compare with` : `${r.multiplier}x the median of ${r.baseline}`;
    console.log(`[${r.platform}] ${r.kind}${r.style ? `, ${r.style}` : ""}: ${r.value} ${r.metric}, ${usual} | ${r.firstLine}`);
  }
}
