#!/usr/bin/env node
// 72-hour "Hit / Miss" performance learning loop (official APIs only).
// Checks mature posts (72 hours – 14 days old) on Instagram, Threads and YouTube against the account's own median:
//   - >= 2.0x ("hit"): generates 3 follow-up opening hooks and notifies your phone.
//   - <= 0.5x ("miss"): proposes ONE concrete lesson (saved as "pending" for your approval) and notifies your phone.
//   - normal: silently records the baseline in state/memory.json.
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
import { buildHitPrompt, buildMissPrompt, classifyPost, firstLine, instagramShortcode, pickMaturePosts } from "../lib/analyze.mjs";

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
  const stats = (await yt("GET", "/videos", { part: "statistics", id: published.map((v) => v.id).join(",") })).items || [];
  return published.map((v) => {
    const st = stats.find((x) => x.id === v.id)?.statistics || {};
    return {
      platform: "youtube",
      id: v.id,
      at: v.at,
      kind: "short",
      firstLine: firstLine(v.title),
      text: String(v.title || "").slice(0, 600),
      link: `https://youtube.com/shorts/${v.id}`,
      views: st.viewCount == null ? 0 : Number(st.viewCount),
      likes: Number(st.likeCount || 0),
      comments: Number(st.commentCount || 0),
    };
  });
}

async function measure(post) {
  if (post.platform === "threads") {
    const ins = flat((await api("threads", "GET", `/${post.id}/insights`, { metric: "views,likes,replies,reposts" })).data);
    return { ...post, metric: "views", value: Number(ins.views ?? 0) };
  }
  if (post.platform === "youtube") {
    return { ...post, metric: "views", value: Number(post.views ?? 0) };
  }
  try {
    const ins = flat((await api("instagram", "GET", `/${post.id}/insights`, { metric: "views,reach,saved,shares" })).data);
    return { ...post, metric: "views", value: Number(ins.views ?? ins.reach ?? 0) };
  } catch {
    return { ...post, metric: "engagement", value: (post.likes || 0) + (post.comments || 0) };
  }
}

const mem = readMemory();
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
  const picked = pickMaturePosts(posts, mem.analyses, { now, limit: all ? 10 : 1 });
  const batch = Array.isArray(picked) ? picked : picked ? [picked] : [];
  if (!batch.length) {
    log(platform, "no new mature posts");
    continue;
  }

  const localIgEngagement = platform === "instagram"
    ? posts.filter((x) => !batch.some((b) => b.id === x.id) && now - Date.parse(x.at) >= 72 * 3_600_000 && !["story", "trial_reel"].includes(x.kind))
      .map((x) => (x.likes || 0) + (x.comments || 0))
    : [];

  for (const candidate of batch) {
    let measured;
    try {
      measured = await measure(candidate);
    } catch (e) {
      log("ERROR metrics", platform, candidate.id, e.message.split("\n")[0]);
      continue;
    }

    const pastValues = mem.analyses
      .filter((a) => a.platform === platform && a.metric === measured.metric && a.id !== measured.id)
      .map((a) => a.value)
      .slice(-30);
    const pool = pastValues.length >= 2
      ? pastValues
      : (platform === "instagram" && measured.metric === "engagement" ? localIgEngagement : pastValues);

    const opts = measured.metric === "engagement"
      ? { defaultBaseline: 5, floors: { hit: 4, baseline: 3 } }
      : platform === "threads"
        ? { defaultBaseline: 40, floors: { hit: 20, baseline: 10 } }
        : { defaultBaseline: 300, floors: { hit: 20, baseline: 10 } };
    const cls = classifyPost(measured, pool, opts);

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
      const recentHits = mem.analyses
        .filter((a) => a.outcome === "hit")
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

    if (!dry) recordAnalysis(mem, entry);
    results.push(entry);
    log(dry ? "DRY" : "saved", platform, measured.id, cls.outcome, `${measured.value}/${cls.baseline} (${cls.multiplier}x)`, JSON.stringify(measured.firstLine.slice(0, 50)));
  }
}

if (!dry && results.length) writeMemory(mem);
if (asJson || dry) console.log(JSON.stringify(results, null, 2));
else if (!results.length) console.log("No new mature posts (72h–14d) to analyze.");
else {
  for (const r of results) {
    console.log(`[${r.platform}] ${r.outcome.toUpperCase()} (${r.multiplier}x, ${r.value}/${r.baseline} ${r.metric}) | ${r.firstLine}`);
  }
}
