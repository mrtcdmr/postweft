#!/usr/bin/env node
// 72-hour "Hit / Miss" performance learning loop (official APIs only).
// Checks mature posts (72 hours – 14 days old) on Instagram, Threads and YouTube against the account's own median for the
// same kind of post (photos with photos, Reels with Reels). A run takes every post that has become mature, up to 10 per platform:
//   - >= 2.0x ("hit"): generates 3 follow-up opening hooks and notifies your phone.
//   - <= 0.5x ("miss"): proposes ONE concrete lesson (saved as "pending" for your approval) and notifies your phone.
//   - normal, or unrated while there are fewer than two earlier posts of that kind: silently recorded in state/memory.json.
// Trial Reels are not measured against normal posts. The openings of one test (queue-add --test) are compared with each
// other after 72 hours, and your phone hears which one people stayed for. A close race waits for up to a week.
// Usage:
//   node bin/analyze-posts.mjs [--dry] [--all] [--no-ai] [--json] [instagram|threads|youtube]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { config, env, logger, QUEUE } from "../lib/config.mjs";
import { api, IG_USER } from "../lib/meta.mjs";
import { yt, recentVideos } from "../lib/youtube.mjs";
import { askJsonObject, brandFacts } from "../lib/ai.mjs";
import { notify } from "../lib/notify.mjs";
import { addLesson, readMemory, recordAnalysis, writeMemory } from "../lib/memory.mjs";
import { readQueue } from "../lib/queue.mjs";
import { judgeOpenings, openingLesson, openingReport, openingRow, readyTests, TRIAL_METRICS } from "../lib/openings.mjs";
import { buildHitPrompt, buildMissPrompt, classifyPost, firstLine, instagramShortcode, pickMaturePosts, unmeasured } from "../lib/analyze.mjs";

const dry = process.argv.includes("--dry");
const all = process.argv.includes("--all");
const noAi = process.argv.includes("--no-ai");
const asJson = process.argv.includes("--json");
const only = process.argv.slice(2).find((a) => ["instagram", "threads", "youtube"].includes(a));
const log = logger("analyze");

const LABELS = { instagram: "Instagram", threads: "Threads", youtube: "YouTube" };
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
const known = [...mem.analyses]; // what this run has measured counts for the posts after it
const results = [];
const now = Date.now();
const sources = [
  ["instagram", Boolean(config.instagram && env.INSTAGRAM_TOKEN), fetchInstagram],
  ["threads", Boolean(config.threads && env.THREADS_TOKEN), fetchThreads],
  ["youtube", Boolean(config.youtube && env.YOUTUBE_REFRESH_TOKEN), fetchYoutube],
];

let facts = "";
if (!noAi) {
  try { facts = brandFacts(); }
  catch { facts = `Brand: ${config.brand?.name || "Unknown"}`; }
}

for (const [platform, enabled, loader] of sources) {
  if ((only && platform !== only) || !enabled) continue;
  let posts = [];
  try {
    posts = await loader();
  } catch (e) {
    log("ERROR read", platform, e.message.split("\n")[0]);
    continue;
  }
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
    const cls = classifyPost(measured, pool, { floors: measured.metric === "engagement" ? { hit: 4, baseline: 3 } : { hit: 20, baseline: 10 } });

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

    if (!noAi && cls.outcome === "hit") {
      try {
        const j = await askJsonObject(buildHitPrompt({ brand: facts, language: config.brand?.language, post: measured, classification: cls }));
        const hooks = Array.isArray(j.hooks) ? j.hooks.slice(0, 3).map((x) => String(x).trim()).filter(Boolean) : [];
        entry.hooks = hooks;
        entry.summary = String(j.summary || "").trim();
        if (!dry) {
          await notify(
            `Hit · ${LABELS[platform]} (${cls.multiplier}x)`,
            `${measured.link}\n${measured.value} ${measured.metric} (median ${cls.baseline})\n${entry.summary ? entry.summary + "\n" : ""}\nFollow-up hook ideas:\n${hooks.map((h, i) => `${i + 1}. ${h}`).join("\n")}`,
            3,
            "fire",
          );
        }
      } catch (e) {
        log("ERROR ai-hit", platform, e.message.slice(0, 160));
      }
    } else if (!noAi && cls.outcome === "miss") {
      const recentHits = known
        .filter((a) => same(a) && a.outcome === "hit")
        .slice(-5)
        .map((a) => ({ platform: a.platform, kind: a.kind, firstLine: a.firstLine, value: a.value, baseline: a.baseline }));
      const existingLessons = mem.lessons.slice(-10).map((d) => d.lesson);
      try {
        const j = await askJsonObject(buildMissPrompt({
          brand: facts,
          language: config.brand?.language,
          post: measured,
          classification: cls,
          recentHits,
          existingLessons,
        }));
        if (j.lesson) {
          let lessonId = "dry";
          if (!dry) {
            const added = addLesson(mem, {
              platform,
              kind: measured.kind,
              lesson: j.lesson,
              suggestion: j.suggestion || "",
              metric: j.metric || `${measured.value}/${cls.baseline}`,
              sourceId: measured.id,
              status: "pending",
            });
            lessonId = added ? added.id : "(duplicate)";
            if (added) {
              await notify(
                `72h review · Lesson idea (${LABELS[platform]})`,
                `${measured.link}\n${measured.value} ${measured.metric} (median ${cls.baseline}, ${cls.multiplier}x)\n\nLesson [${added.id}]: ${added.lesson}${added.suggestion ? `\nNext test: ${added.suggestion}` : ""}\n\nApprove with: node bin/memory.mjs approve ${added.id}`,
                3,
                "chart_with_downwards_trend",
              );
            }
          }
          entry.lessonId = lessonId;
          entry.lesson = String(j.lesson).trim();
        }
      } catch (e) {
        log("ERROR ai-miss", platform, e.message.slice(0, 160));
      }
    }

    known.push(entry);
    if (!dry) recordAnalysis(mem, entry);
    results.push(entry);
    log(dry ? "DRY" : "saved", platform, measured.id, cls.outcome, cls.baseline == null ? `${measured.value}, first ${measured.kind} posts` : `${measured.value}/${cls.baseline} (${cls.multiplier}x)`, JSON.stringify(measured.firstLine.slice(0, 50)));
  }
}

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

if (!dry && results.length) writeMemory(mem);
if (asJson || dry) console.log(JSON.stringify(results, null, 2));
else if (!results.length) console.log("No new mature posts (72h–14d) to analyze.");
else {
  for (const r of results) {
    if (r.test) { console.log(`[instagram] OPENING TEST ${r.test} | ${openingReport(r).replace(/\n+/g, " | ")}`); continue; }
    const than = r.baseline == null ? `${r.value} ${r.metric}, not enough earlier ${r.kind} posts to compare with` : `${r.multiplier}x, ${r.value}/${r.baseline} ${r.metric}`;
    console.log(`[${r.platform}] ${r.outcome.toUpperCase()} (${than}) | ${r.firstLine}`);
  }
}
