import { execFile } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { lstat, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual, promisify } from "node:util";
import {
  checkedPath, fileDigest, openFile, outputPath, overrideFile, readSmall, resolveVideoDir,
  StudioError, treeRevision, validateOverrides, writeOverrides,
} from "./studio-files.mjs";
import { previewDocument } from "./studio-preview.mjs";

const repo = fileURLToPath(new URL("../", import.meta.url));
const exec = promisify(execFile);
const platforms = ["instagram", "threads", "facebook", "youtube", "tiktok", "x"];
const mime = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".m4v": "video/mp4", ".webm": "video/webm", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
const mediaChunk = 192 * 1024;
const maxMedia = 128 * 1024 * 1024;
const activeProjects = new Set();
const token = () => randomBytes(24).toString("base64url");
const requireThat = (condition, message) => { if (!condition) throw new StudioError(message); };

async function run(script, args, failure) {
  if (!(await lstat(join(repo, script)).catch(() => null))?.isFile()) {
    throw new StudioError(`${script} is unavailable in this checkout.`);
  }
  try {
    const { stdout } = await exec(process.execPath, [join(repo, script), ...args], {
      cwd: repo, timeout: 35 * 60 * 1000, maxBuffer: 4 * 1024 * 1024,
    });
    return stdout;
  } catch {
    // CLI stderr may include credentials or third-party responses.
    throw new StudioError(failure);
  }
}

async function reviewAdapter() {
  const { assets, approveReview, reviewDir, reviews } = await import("./review.mjs");
  const { fromLocal, validPostingTime } = await import("./time.mjs");
  const { xPublishCostUsd } = await import("./x-text.mjs");
  return { assets, approveReview, reviewDir, reviews, fromLocal, validPostingTime, xPublishCostUsd };
}

export async function createStudio(dirArg, { runCommand = run, reviewBackend = reviewAdapter } = {}) {
  const dir = await resolveVideoDir(dirArg);
  const timeline = join(dir, "timeline.mjs");
  const htmlFile = join(dir, "video.html");
  const overrides = join(dir, overrideFile);
  const assetsDir = join(dir, "assets");
  let kind, settings, seen, loaded, workspaceError;
  let available = [];
  let version = token();
  const approvalVersions = new Set();
  let render = null;
  let quote = null;
  let busy = false;
  let refreshing;
  const drafts = new Map();
  const media = new Map();
  const approved = new Set();
  const name = "studio-" + randomUUID();
  const slideDir = dir + "-slides";

  const stamp = info => [info.ino, info.size, info.mtimeMs, info.ctimeMs].join("/");
  const optional = promise => promise.catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });

  async function snapshot() {
    const [source, html, override, folder] = await Promise.all([
      checkedPath(dir, timeline), checkedPath(dir, htmlFile),
      optional(checkedPath(dir, overrides)), optional(checkedPath(dir, assetsDir)),
    ]);
    requireThat(source.isFile() && html.isFile() && (!override || override.isFile()), "Expected regular template files.");
    requireThat(!folder || folder.isDirectory(), "Expected an assets directory.");
    const assets = folder ? await treeRevision(dir, assetsDir) : null;
    return { key: JSON.stringify([stamp(source), stamp(html), override && stamp(override), assets]), html: stamp(html), override };
  }

  async function assetList() {
    const entries = await optional(readdir(assetsDir, { withFileTypes: true }));
    return (entries ?? []).filter(f => f.isFile() && /\.(mp3|wav|mp4)$/i.test(f.name) && !/[\\:]/.test(f.name))
      .map(f => "assets/" + f.name).sort();
  }

  async function loadTimeline(source, override) {
    const key = createHash("sha256").update(JSON.stringify([source, override])).digest("hex");
    if (loaded?.key !== key) {
      const url = pathToFileURL(timeline);
      url.search = randomUUID();
      // Cache the attempt as well as successful imports so a broken edit is not repeatedly evaluated.
      loaded = { key, result: import(url.href).catch(() => null) };
    }
    const tl = await loaded.result;
    requireThat(tl, "Could not load timeline.mjs.");
    const format = Array.isArray(tl.DATA?.tips) ? "carousel" : "starter";
    const value = format === "carousel" ? { data: tl.DATA, closing: tl.CLOSING } : {
      data: tl.DATA, timing: { duration: tl.DURATION, starts: tl.STARTS, end: tl.END },
      musicTrack: tl.MUSIC_TRACK ?? "", backgroundVideo: tl.BACKGROUND_VIDEO ?? "",
      musicLevel: tl.MUSIC_LEVEL ?? 0.26, speech: tl.LINES?.map(line => line.text),
    };
    return { format, value: validateOverrides(format, value) };
  }

  async function refreshWorkspace(initial = false) {
    let before;
    try {
      before = await snapshot();
      if (before.key === seen?.key) return;
      const [source, html, override] = await Promise.all([
        readSmall(dir, timeline), readSmall(dir, htmlFile), before.override ? readSmall(dir, overrides) : null,
      ]);
      requireThat(html.includes("window.postweftStudioTimeline") && html.includes("<head>") &&
        html.includes('<script src="/_lib/common.js"></script>') && /<\/html>/i.test(html) &&
        source.includes(overrideFile), "Use an updated Starter or Carousel template.");
      let parsed;
      if (override !== null) {
        try { parsed = JSON.parse(override); } catch { /* Retry once the file changes. */ }
        requireThat(parsed && typeof parsed === "object" && !Array.isArray(parsed), "Studio overrides must be a JSON object.");
      }
      requireThat(before.key === (await snapshot()).key, "Project files are still changing.");
      const { format, value } = await loadTimeline(source, override);
      if (parsed) {
        const combined = { ...value, ...parsed };
        if (format === "starter" && parsed.timing && typeof parsed.timing === "object" && !Array.isArray(parsed.timing)) {
          combined.timing = { ...value.timing, ...parsed.timing };
        }
        validateOverrides(format, combined);
        if (format === "starter") {
          for (const [file, pattern] of [[parsed.musicTrack, /^(?:synth$|assets\/[^/\\:]+\.(mp3|wav)$)/i],
            [parsed.backgroundVideo, /^assets\/[^/\\:]+\.mp4$/i]]) {
            requireThat(!file || pattern.test(file), "Choose an available project asset.");
          }
        }
      }
      const files = format === "starter" ? await assetList() : [];
      requireThat(before.key === (await snapshot()).key, "Project files are still changing.");
      kind = format;
      settings = value;
      available = files;
      seen = before;
      workspaceError = undefined;
    } catch (error) {
      if (initial) throw error;
      // Cache stable invalid snapshots but retry files that changed while being read.
      if (before && before.key === (await snapshot().catch(() => null))?.key) seen = before;
      else seen = undefined;
      const notice = error instanceof StudioError ? error.message : "Project files are temporarily unavailable.";
      if (workspaceError === notice) return;
      workspaceError = notice;
    }
    if (!initial) invalidate();
  }

  await refreshWorkspace(true);

  async function checkWorkspace() {
    requireThat(!workspaceError && (await snapshot()).key === seen?.key, "The project changed. Reload before continuing.");
    return treeRevision(dir);
  }

  function discard(platform) {
    const draft = drafts.get(platform);
    if (draft) for (const part of draft.files) media.delete(part.id);
    drafts.delete(platform);
  }

  function invalidate() {
    for (const platform of drafts.keys()) discard(platform);
    for (const part of render?.display ?? []) media.delete(part.id);
    render = null;
    quote = null;
    approvalVersions.clear();
    version = token();
  }

  async function describeFile(root, path, label, lifetime) {
    const info = await checkedPath(root, path);
    const type = mime[extname(path).toLowerCase()];
    requireThat(type && info.isFile() && info.size > 0 && info.size <= maxMedia,
      "This media file is unsupported or exceeds the 128 MiB review limit.");
    const id = token();
    const hash = lifetime === "review" ? await fileDigest(root, path) : null;
    return { id, path, root, type, size: info.size, label, hash, stamp: [info.ino, info.size, info.mtimeMs, info.ctimeMs].join("/") };
  }

  const currentVersion = value => value === version || approvalVersions.has(value);
  const destinations = () => kind === "carousel" ? ["instagram", "threads", "facebook", "x"] : platforms;
  const publicFile = ({ id, type, size, label }) => ({ id, type, size, label });
  const state = () => ({
    kind, available: [...available], label: basename(dir), settings: structuredClone(settings), version,
    platforms: destinations(), approved: [...approved],
    ...(workspaceError && { workspaceError }),
    rendered: Boolean(render), renderedMedia: structuredClone(render?.display ?? []),
  });

  async function renderPaths() {
    if (kind === "starter") {
      const output = [dir + ".mp4", dir + ".jpg"];
      for (const path of output) {
        const info = await outputPath(dir, path).catch(error => {
          if (error.code === "ENOENT") return null;
          throw error;
        });
        requireThat(!info || info.isFile(), "Expected a video or cover file.");
      }
      return output;
    }
    const info = await outputPath(dir, slideDir).catch(error => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    requireThat(!info || info.isDirectory(), "Expected the slides output to be a directory.");
    if (info) await treeRevision(dirname(dir), slideDir);
    return Array.from({ length: 1 + settings.data.tips.length + Number(settings.closing) },
      (_, i) => join(slideDir, String(i + 1).padStart(2, "0") + ".jpg"));
  }

  const actions = {
    state,
    async preview({ settings: value, channel, version: requested }) {
      requireThat(typeof channel === "string" && /^[\w-]{16,80}$/.test(channel), "Invalid preview channel.");
      requireThat(!workspaceError && (requested === undefined || currentVersion(requested)), "The project changed. Reload the preview.");
      const revision = seen;
      const before = stamp(await checkedPath(dir, htmlFile));
      requireThat(revision.html === before, "The project changed. Reload the preview.");
      const html = await previewDocument(dir, kind, validateOverrides(kind, value), channel);
      requireThat(revision === seen && before === stamp(await checkedPath(dir, htmlFile)), "The project changed. Reload the preview.");
      return { html };
    },
    async save({ settings: value }) {
      validateOverrides(kind, value);
      if (kind === "starter") {
        for (const [file, format] of [[value.musicTrack === "synth" ? "" : value.musicTrack, /\.(mp3|wav)$/i], [value.backgroundVideo, /\.mp4$/i]]) {
          requireThat(!file || (available.includes(file) && format.test(file)), "Choose an available project asset.");
        }
      }
      const before = await snapshot();
      requireThat(before.key === seen?.key, "The project changed. Reload before continuing.");
      if (isDeepStrictEqual(settings, value) && before.override) return state();
      await writeOverrides(dir, value);
      await refreshWorkspace();
      requireThat(!workspaceError, workspaceError);
      requireThat(isDeepStrictEqual(settings, value), "The project changed while saving. Reload before continuing.");
      return state();
    },
    async render() {
      invalidate();
      const paths = await renderPaths();
      const root = dirname(dir);
      const before = await Promise.all(paths.map(path => lstat(path).catch(error => {
        if (error.code === "ENOENT") return null;
        throw error;
      })));
      await checkWorkspace();
      await runCommand(kind === "carousel" ? "video/capture.mjs" : "video/build.mjs",
        kind === "carousel" ? [dir, "slides"] : [dir], "Render failed. Check the local rendering dependencies and speech settings.");
      const files = [];
      for (const [i, path] of paths.entries()) {
        const after = await checkedPath(root, path);
        const prior = before[i];
        requireThat(!prior || prior.ino !== after.ino || prior.ctimeMs !== after.ctimeMs,
          "The renderer did not refresh every output.");
        files.push(await describeFile(root, path, kind === "carousel" ? `Slide ${i + 1}` : ["Video", "Cover"][i], "render"));
      }
      render = { paths, revision: await checkWorkspace(), display: files.map(publicFile) };
      for (const file of files) media.set(file.id, file);
      return state();
    },
    async stage({ platform, caption, at, title }) {
      requireThat(destinations().includes(platform) && !approved.has(platform), "This destination is unavailable.");
      requireThat(typeof caption === "string" && caption.length <= 10000, "Enter a valid caption.");
      requireThat(typeof at === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at), "Choose a date and time.");
      requireThat(typeof title === "string" && title.length <= 200, "Enter a valid title.");
      if (platform === "youtube") requireThat(title.trim() && !title.trimStart().startsWith("--"), "Enter a YouTube title.");
      discard(platform);
      const work = await checkWorkspace();
      requireThat(platform === "x" || render?.revision === work, "Render the current project before staging a review.");
      const args = ["--platform", platform, "--at", at, "--review", name];
      if (platform !== "x") {
        const paths = await renderPaths();
        for (const [i, path] of paths.entries()) {
          const info = await checkedPath(dirname(dir), path);
          const file = media.get(render.display[i].id);
          requireThat(path === file.path && [info.ino, info.size, info.mtimeMs, info.ctimeMs].join("/") === file.stamp,
            "The rendered media changed. Render again before staging.");
        }
        if (kind === "carousel") {
          const names = (await readdir(slideDir)).sort();
          requireThat(JSON.stringify(names) === JSON.stringify(paths.map(path => basename(path))),
            "The slides output changed. Render again before staging.");
          args.push("--media", slideDir);
        } else args.push("--video", render.paths[0], "--cover", render.paths[1]);
      }
      if (platform === "youtube") args.push("--title", title.trim());
      const temp = await mkdtemp(join(tmpdir(), "postweft-studio-"));
      try {
        const file = join(temp, "caption.txt");
        await writeFile(file, caption, { mode: 0o600 });
        await runCommand("bin/queue-add.mjs", [...args, "--caption-file", file],
          "Could not stage a preview. Check the PostWeft configuration, caption, title, time and platform limits.");
      } finally {
        await rm(temp, { recursive: true, force: true });
      }
      requireThat(work === await checkWorkspace(), "The project changed during staging.");
      const backend = await reviewBackend();
      const draft = backend.reviews(name).find(d => d.item.platform === platform);
      requireThat(draft && backend.validPostingTime(at) && backend.fromLocal(at) > new Date(), "Choose a future time in the PostWeft time zone.");
      const root = join(backend.reviewDir(name), draft.revision);
      const files = [];
      for (const path of backend.assets(draft.item)) {
        const label = path === draft.item.cover ? "Cover" : path === draft.item.video ? "Video" : `Image ${files.length + 1}`;
        files.push(await describeFile(root, path, label, "review"));
      }
      for (const file of files) media.set(file.id, file);
      const id = token();
      drafts.set(platform, { id, draft, work, files });
      return {
        id, platform, caption: draft.item.caption, title: draft.item.title, topic: draft.item.topicTag, aiLabel: draft.item.aiLabel,
        at: draft.item.at, timezone: draft.timezone, instant: backend.fromLocal(at).toISOString(),
        charge: platform === "x" ? backend.xPublishCostUsd(draft.item.caption) : null,
        files: files.map(publicFile),
      };
    },
    discard({ platform, id }) {
      if (drafts.get(platform)?.id === id) discard(platform);
      return {};
    },
    async approve({ platform, id }) {
      const entry = drafts.get(platform);
      requireThat(entry && entry.id === id && !approved.has(platform), "This review is no longer current. Stage it again.");
      requireThat(entry.work === await checkWorkspace(), "The project changed. Stage a fresh review.");
      const backend = await reviewBackend();
      const stored = backend.reviews(name).find(d => d.item.platform === platform);
      requireThat(JSON.stringify(stored) === JSON.stringify(entry.draft), "The review changed. Stage it again.");
      for (const file of entry.files) {
        requireThat(file.hash === await fileDigest(file.root, file.path), "Review media changed. Stage a fresh review.");
      }
      requireThat(entry.work === await checkWorkspace(), "The project changed. Stage a fresh review.");
      discard(platform);
      try {
        await backend.approveReview(name, platform, entry.draft.revision);
      } catch {
        throw new StudioError("Approval could not be confirmed. Check the PostWeft queue before staging a new version.");
      }
      approved.add(platform);
      // Approval updates the view without making the current project revision stale.
      approvalVersions.add(version);
      version = token();
      return state();
    },
    async quote({ type, prompt }) {
      requireThat(["speech", "image", "music", "video"].includes(type), "Unknown media type.");
      requireThat(type !== "speech" || kind === "starter", "Narration is available for Starter.");
      if (type !== "speech") {
        requireThat(typeof prompt === "string" && prompt.trim() && prompt.length <= 8000 &&
          !prompt.startsWith("--") && !prompt.includes("\0"), "Enter a prompt of up to 8,000 characters.");
      }
      quote = null;
      const work = await checkWorkspace();
      const script = type === "speech" ? "video/voice.mjs" : "bin/generate-media.mjs";
      const args = type === "speech" ? [dir] : ["--dir", dir, "--type", type, "--prompt", prompt];
      const result = parseResult(await runCommand(script, type === "speech" ? [...args, "--quote"] : args, "The quote command failed."));
      requireThat(work === await checkWorkspace(), "The project changed. Request a new quote.");
      const id = token();
      quote = { id, providerId: result.id, script, args, work };
      const check = Array.isArray(result.check) ? result.check.filter((v) => typeof v === "string").slice(0, 20) : [];
      return { id, summary: result.summary, ...(check.length && { check }) };
    },
    async generate({ id }) {
      requireThat(quote && quote.id === id, "Request a fresh quote before approving generation.");
      const receipt = quote;
      quote = null;
      requireThat(receipt.work === await checkWorkspace(), "The project changed. Request a new quote.");
      invalidate();
      const stdout = await runCommand(receipt.script, [...receipt.args, "--approve", receipt.providerId],
        "Generation could not be confirmed. Check the provider result before requesting another quote.");
      const result = parseResult(stdout);
      requireThat(result.id === receipt.providerId && result.completed !== false, "Generation receipt does not match the approved quote.");
      let output;
      if (typeof result.path === "string") {
        const path = resolve(dir, result.path);
        const file = await describeFile(dir, path, basename(path), "generated");
        media.set(file.id, file);
        output = publicFile(file);
      }
      await refreshWorkspace();
      return { summary: result.summary, output, state: state() };
    },
    async media({ id, offset }) {
      const file = media.get(id);
      requireThat(file && Number.isSafeInteger(offset) && offset >= 0 && offset < file.size, "Media is unavailable.");
      const handle = await openFile(file.root, file.path);
      try {
        const info = await handle.stat();
        requireThat([info.ino, info.size, info.mtimeMs, info.ctimeMs].join("/") === file.stamp,
          "Media changed. Load a new preview.");
        const buffer = Buffer.alloc(Math.min(mediaChunk, file.size - offset));
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
        requireThat(bytesRead === buffer.length, "Media changed. Load a new preview.");
        return { base64: buffer.toString("base64") };
      } finally {
        await handle.close();
      }
    },
  };

  return {
    async dispatch(action, input = {}) {
      requireThat((action === "refresh" || Object.hasOwn(actions, action)) &&
        input && typeof input === "object" && !Array.isArray(input), "Unknown Studio action.");
      if (action === "refresh") {
        if (busy) return { changed: false };
        refreshing ??= refreshWorkspace().finally(() => { refreshing = undefined; });
        await refreshing;
        return input.version === version ? { changed: false } : { changed: true, state: state() };
      }
      if (["state", "preview", "media"].includes(action)) return actions[action](input);
      if (refreshing) await refreshing;
      requireThat(!activeProjects.has(dir), "Another Studio action is running. Wait for it to finish.");
      activeProjects.add(dir);
      busy = true;
      try {
        if (action !== "discard") {
          // Check before any side effect, even when this view has yet to poll.
          await refreshWorkspace();
          requireThat(!workspaceError, workspaceError);
        }
        requireThat(currentVersion(input.version), action === "approve" ? "This review is no longer current. Stage it again." :
          "The project changed in another view. Reload before continuing.");
        return await actions[action](input);
      } finally {
        busy = false;
        activeProjects.delete(dir);
      }
    },
  };
}

function parseResult(stdout) {
  let result;
  try { result = JSON.parse(stdout); } catch { throw new StudioError("The media command did not return a JSON receipt."); }
  requireThat(result && typeof result.id === "string" && /^[a-zA-Z0-9_.:-]{1,160}$/.test(result.id) &&
    typeof result.summary === "string" && result.summary.trim() && result.summary.length <= 8000,
  "The media command returned an invalid receipt.");
  return result;
}
