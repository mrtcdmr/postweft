#!/usr/bin/env node
// Add a post to the queue.
//   node bin/queue-add.mjs --platform instagram --kind reel --video out/my-video.mp4 --caption-file caption.txt [--cover out/my-video.jpg] [--trial [manual|auto]]
//   node bin/queue-add.mjs --platform threads --kind text --caption "Hello" --at 2026-12-01T19:00
//   node bin/queue-add.mjs --platform x --caption "Hello https://example.com" --dry
//   node bin/queue-add.mjs --platform facebook --video out/my-video.mp4 --caption-file caption.txt   (a Reel on the Page; also
//        --image, --media with pictures, or a text)
//   node bin/queue-add.mjs --platform youtube --video out/my-video.mp4 --title "Short title" --caption-file description.txt
//   node bin/queue-add.mjs --platform tiktok --video out/my-video.mp4 --caption-file caption.txt   (sent to the app as a draft)
//   node bin/queue-add.mjs --platform instagram --media work/my-post-slides --caption-file caption.txt   (carousel:
//        a folder of .jpg/.png/.mp4 files in name order, or a comma-separated list of files)
//   node bin/queue-add.mjs --platform instagram --video out/film-b.mp4 --caption-file caption.txt --test launch --opening question
//        (one opening of the same film as a Trial Reel; queue the other openings with the same --test. bin/analyze-posts.mjs
//        compares them after three days and tells you which one people stayed for)
// --alt "What the picture shows" for people who cannot see it; a carousel takes --alt-file with one line per picture.
// --ai-label yes|no: is there an AI voice, photo or video in it that people could take for real? The platforms want a label
//        then. For a project of PostWeft this is found out by itself.
// Without --at the next free slot from slots.json is used. --dry prints the result without saving.
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { resolve, join } from "node:path";
import { addItem } from "../lib/queue.mjs";
import { nextSlot } from "../lib/slots.mjs";
import { limitHashtags, captionProblem } from "../lib/text.mjs";
import { CAROUSEL_LIMITS, trialParams } from "../lib/meta.mjs";
import { TZ } from "../lib/config.mjs";
import { videoSeconds } from "../lib/media.mjs";
import { validPostingTime } from "../lib/time.mjs";
import { xTextProblem, xPublishCostUsd } from "../lib/x-text.mjs";
import { aiParts } from "../lib/ai-label.mjs";

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i];
  if (!k.startsWith("--")) continue;
  const v = process.argv[i + 1];
  if (v == null || v.startsWith("--")) args[k.slice(2)] = true;
  else { args[k.slice(2)] = v; i++; }
}
const fail = (m) => { console.error(m); process.exit(1); };
const ALT_LIMIT = 1000;
const platform = args.platform;
// --media: a folder or comma-separated files -> carousel (a single file becomes an image or video post)
let media = [];
if (typeof args.media === "string") {
  const m = resolve(args.media);
  media = existsSync(m) && statSync(m).isDirectory()
    ? readdirSync(m).filter((f) => /\.(jpe?g|png|mp4|mov)$/i.test(f)).sort().map((f) => join(m, f))
    : args.media.split(",").map((f) => f.trim()).filter(Boolean);
  if (media.length === 1) { if (/\.(mp4|mov)$/i.test(media[0])) args.video = media[0]; else args.image = media[0]; media = []; }
}
let kind = args.kind || (media.length ? "carousel" : args.video ? (platform === "threads" ? "video" : "reel") : args.image ? "image" : "text");
if (["threads", "youtube", "tiktok"].includes(platform) && kind === "reel") kind = "video";
if (["instagram", "facebook"].includes(platform) && kind === "video") kind = "reel";
if (!["instagram", "threads", "facebook", "youtube", "tiktok", "x", "bluesky", "linkedin"].includes(platform)) fail("--platform instagram|threads|facebook|youtube|tiktok|x|bluesky|linkedin");
if (platform === "x" && (kind !== "text" || args.media || args.video || args.image || args.cover || args.title))
  fail("X takes text or links in --caption or --caption-file");
if (platform === "bluesky" && (args.video || media.some((f) => /\.(mp4|mov)$/i.test(f))))
  fail("Bluesky currently supports text and up to 4 images (--image or --media with pictures)");
if (platform === "bluesky" && media.length > 4) fail("Bluesky accepts at most 4 images per post");
if (platform === "linkedin" && (args.video || media.length > 1))
  fail("LinkedIn currently supports text or a single image (--image)");
if (["youtube", "tiktok"].includes(platform) && kind !== "video") fail(`${platform} takes a vertical video: --video file.mp4`);
if (!["reel", "video", "image", "story", "text", "carousel"].includes(kind)) fail("--kind reel|video|image|story|text|carousel");
if (platform === "instagram" && kind === "text") fail("Instagram needs an image or a video");
if (platform === "facebook" && kind === "story") fail("PostWeft posts Reels, pictures and texts to a Facebook Page, no stories");
if (platform === "facebook" && media.some((f) => /\.(mp4|mov)$/i.test(f))) fail("a Facebook post with several pictures takes no videos; post the video as a Reel with --video");
if (platform === "x" && (args.caption === true || args["caption-file"] === true))
  fail("--caption and --caption-file need a value");

let caption = args["caption-file"] ? readFileSync(args["caption-file"], "utf8").trim() : String(args.caption || "");
const maxTags = Number(args["max-hashtags"] ?? 5);
if (platform === "instagram" || platform === "tiktok") {
  const before = (caption.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  caption = limitHashtags(caption, maxTags);
  if (before > maxTags) console.warn(`note: ${before - maxTags} hashtag(s) dropped (limit ${maxTags})`);
}
const problem = platform === "x" ? xTextProblem(caption) : captionProblem(platform, caption);
if (problem) fail(problem);
let title;
if (platform === "youtube") {
  title = String(args.title || caption.split("\n")[0]).trim();
  if (!title) fail("youtube needs a title: --title \"...\" (or a caption whose first line is the title)");
  if ([...title].length > 100) fail(`youtube title is ${[...title].length} characters, the limit is 100: pass a shorter --title`);
  if (/[<>]/.test(title + caption)) fail("youtube does not accept < or > in the title or description");
}
let trial, test;
if (args.test) {
  if (args.test === true || typeof args.opening !== "string") fail("an opening test needs a name for the test and for the opening: --test launch --opening question");
  if (args.trial && !["manual", true].includes(args.trial)) fail("an opening test needs --trial manual: with \"auto\" Instagram shows the better ones to followers, and they can no longer be compared");
  args.trial = "manual";
  test = { name: args.test, opening: args.opening };
}
if (args.trial) {
  if (platform !== "instagram" || kind !== "reel") fail("--trial is only supported for Instagram Reels");
  const raw = args.trial === true ? "manual" : String(args.trial).trim();
  try { trial = trialParams(raw).graduation_strategy === "SS_PERFORMANCE" ? "auto" : "manual"; }
  catch { fail('--trial takes "manual" or "auto" (default: manual)'); }
}
const file = (p) => {
  if (!p || /^https?:\/\//.test(p)) return p;
  const f = resolve(p);
  if (!existsSync(f)) fail("file not found: " + p);
  return f;
};
const item = { platform, kind, trial, test, title, caption, video: file(args.video), image: file(args.image), cover: file(args.cover),
  media: media.length ? media.map(file) : undefined,
  slug: args.slug || (args.video || args.image || args.media)?.split("/").filter(Boolean).pop()?.replace(/\.\w+$/, "") };
if (kind === "carousel") {
  const [min, max] = CAROUSEL_LIMITS[platform];
  if (media.length < min || media.length > max) fail(`a ${platform} carousel needs ${min}-${max} images or videos (got ${media.length}); pass them with --media`);
}
if ((kind === "reel" || kind === "video") && !item.video) fail("--video is required");
if (platform === "facebook" && kind === "reel") {
  const s = videoSeconds(item.video);
  if (s && (s < 3 || s > 90.5)) fail(`a Facebook Reel is 3 to 90 seconds long, this video has ${s.toFixed(1)}: make a shorter version`);
}
if (platform === "facebook" && kind === "text" && !caption) fail("--caption or --caption-file is required");
if (kind === "story" && !item.video && !item.image) fail("--image or --video is required for a story");
if (kind === "image" && !item.image) fail("--image is required");

// Alt text: Instagram has none for Reels and stories, Facebook none for Reels; YouTube, TikTok and text posts have none at all.
const shown = item.media || [item.image || item.video].filter(Boolean);
const takesAlt = shown.length && (platform === "threads" || (["instagram", "facebook"].includes(platform) && !["reel", "story"].includes(kind)));
if (args.alt === true || args["alt-file"] === true) fail("--alt and --alt-file need a value");
let alt = args["alt-file"] ? readFileSync(args["alt-file"], "utf8").split("\n").map((l) => l.trim()) : args.alt ? [args.alt.trim()] : [];
while (alt.length > shown.length && !alt.at(-1)) alt.pop(); // empty lines at the end of the file
if (alt.length && !takesAlt) { console.warn(`note: ${platform} has no alt text for this kind of post; it is left out`); alt = []; }
if (alt.length && alt.length !== shown.length) fail(`${shown.length} picture(s) but ${alt.length} alt text(s): write one line per picture, in the same order, into --alt-file`);
const long = alt.findIndex((l) => [...l].length > ALT_LIMIT);
if (long >= 0) fail(`alt text ${long + 1} is longer than ${ALT_LIMIT} characters`);
if (alt.some(Boolean)) item.alt = alt;
else if (takesAlt && (item.image || item.media)) console.warn(`note: no alt text. ${item.media ? "--alt-file FILE with one line per picture" : '--alt "..."'} tells people who cannot see it what is there`);

// AI label
if (![undefined, "yes", "no"].includes(args["ai-label"])) fail("--ai-label takes yes or no");
if (args["ai-label"] === "yes") item.aiLabel = true;
else if (!args["ai-label"] && shown.length) {
  const parts = shown.map(aiParts), made = [...new Set(parts.flat().filter(Boolean))];
  if (made.length) {
    item.aiLabel = true;
    console.warn(`note: AI label on (AI made: ${made.join(", ")}). Pass --ai-label no when nobody could take any of it for real`);
  } else if (parts.includes(null)) console.warn("note: no AI label. Pass --ai-label yes when an AI voice, photo or video in it could be taken for real: without the label Instagram stops recommending the post");
}
for (const k of Object.keys(item)) if (item[k] == null) delete item[k];

item.at = args.at || nextSlot(platform, item.trial ? "trial_reel" : kind);
if (!item.at) fail(`no free slot found for ${platform}/${kind}; pass --at or edit slots.json`);
if (!validPostingTime(item.at)) fail(`invalid ${platform} posting time in ${TZ}; use YYYY-MM-DDTHH:MM`);
if (args.review !== undefined) {
  if (args.dry) fail("Choose --dry or --review NAME");
  const { stageReview } = await import("../lib/review.mjs");
  try {
    const draft = await stageReview(args.review, item);
    console.log("Preview saved:", args.review, platform, draft.revision);
  } catch (e) { fail(e.message); }
  process.exit(0);
}
if (args.dry) {
  const preview = platform === "x" ? { ...item, timezone: TZ, estimatedPublishCostUsd: xPublishCostUsd(caption) } : item;
  console.log(JSON.stringify(preview, null, 2));
  process.exit(0);
}
console.log("queued:", addItem(item), "at", item.at);
