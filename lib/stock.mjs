import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { extname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout } from "node:timers/promises";
import { HOME } from "./data-home.mjs";

const LICENSE = "Pixabay Content License";
const DAY = 24 * 60 * 60 * 1000;
const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

async function writeJson(path, value) {
  const temp = path + "." + randomUUID();
  try {
    await writeFile(temp, JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

function normalizeHit(hit, type) {
  const rendition = type === "video" && ["large", "medium", "small", "tiny"]
    .map((size) => hit.videos?.[size]).find((entry) => entry?.url);
  return {
    id: hit.id,
    type,
    url: type === "video" ? rendition?.url : hit.largeImageURL || hit.webformatURL,
    previewUrl: (rendition?.thumbnail ?? hit.previewURL) || null,
    width: rendition?.width ?? hit.imageWidth ?? hit.webformatWidth,
    height: rendition?.height ?? hit.imageHeight ?? hit.webformatHeight,
    duration: type === "video" ? hit.duration : null,
    tags: hit.tags,
    author: hit.user,
    pageUrl: hit.pageURL,
    license: LICENSE,
  };
}

export async function searchPixabay({
  query, type = "image", orientation = "vertical", perPage = 5,
  apiKey = process.env.PIXABAY_API_KEY, fetchImpl = fetch,
}) {
  if (!apiKey?.trim()) throw new Error("Set PIXABAY_API_KEY in the environment or PostWeft .env");
  if (!["image", "video"].includes(type)) throw new Error("Stock type must be image or video");
  if (!["vertical", "horizontal", "all"].includes(orientation)) throw new Error("Invalid stock orientation");
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > 200) throw new Error("Stock count must be an integer from 1 to 200");
  if (typeof query !== "string" || !query.trim() || [...query.trim()].length > 100) {
    throw new Error("Stock query must contain 1 to 100 characters");
  }

  const url = new URL(type === "video" ? "https://pixabay.com/api/videos/" : "https://pixabay.com/api/");
  const filterVideos = type === "video" && orientation !== "all";
  url.search = new URLSearchParams({
    key: apiKey.trim(), q: query.trim(), per_page: String(Math.max(filterVideos ? 200 : 3, perPage)),
    ...(type === "image" ? { orientation } : {}),
  });

  // Pixabay requires API responses to be cached for 24 hours. Injected fetches run independently.
  let cachePath, cached;
  if (fetchImpl === fetch) {
    const cacheDir = join(HOME, "cache", "pixabay");
    const hash = createHash("sha256").update(url.href).digest("hex");
    cachePath = join(cacheDir, hash + ".json");
    cached = await readJson(cachePath, null);
  }

  let hits = cached && Date.now() - cached.time < DAY ? cached.hits : null;
  if (!hits) {
    let response;
    try {
      response = await fetchImpl(url, { redirect: "error" });
    } catch {
      throw new Error("Pixabay search request failed");
    }
    if (!response.ok) throw new Error(`Pixabay search failed (HTTP ${response.status})`);
    try {
      ({ hits } = await response.json());
    } catch {
      throw new Error("Pixabay returned an invalid search response");
    }
    if (!Array.isArray(hits)) throw new Error("Pixabay returned an invalid search response");
    if (cachePath) {
      await mkdir(join(HOME, "cache", "pixabay"), { recursive: true });
      await writeJson(cachePath, { time: Date.now(), hits });
    }
  }

  return hits.map((hit) => normalizeHit(hit, type)).filter((item) => {
    if (!item.url) return false;
    if (!filterVideos) return true;
    return orientation === "vertical" ? item.height > item.width : item.width > item.height;
  }).slice(0, perPage);
}

async function saveWithCredit(assets, staged, filename, credit) {
  // Keep the read/merge/write serialized across fetch-stock processes using the same folder.
  const lock = join(assets, ".stock-credits.lock");
  for (let attempt = 0; ; attempt++) {
    try {
      await mkdir(lock);
      break;
    } catch (error) {
      if (error.code !== "EEXIST" || attempt >= 100) throw error;
      await setTimeout(50);
    }
  }
  try {
    const creditsPath = join(assets, "stock-credits.json");
    const current = await lstat(creditsPath).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (current && !current.isFile()) throw new Error("stock-credits.json must be a regular file");
    const credits = await readJson(creditsPath, []);
    if (!Array.isArray(credits)) throw new Error("stock-credits.json must contain an array");
    await rename(staged, join(assets, filename));
    await writeJson(creditsPath, [...credits.filter((entry) => entry.path !== credit.path), credit]);
  } finally {
    await rmdir(lock);
  }
}

export async function downloadStockAssets(items, videoDir, { fetchImpl = fetch } = {}) {
  if (!items.length) return [];
  const assets = join(await realpath(videoDir), "assets");
  await mkdir(assets, { recursive: true });
  if (!(await lstat(assets)).isDirectory()) throw new Error("Stock assets must be saved in a local assets directory");
  const temp = await mkdtemp(join(assets, ".stock-"));
  const saved = [];
  try {
    for (const { id, type, url, author, pageUrl, tags } of items) {
      if (!["image", "video"].includes(type) || !/^\d+$/.test(String(id))) {
        throw new Error("Invalid Pixabay asset type or ID");
      }
      let source;
      try { source = new URL(url); } catch { /* report a generic error below */ }
      if (source?.protocol !== "https:") throw new Error("Pixabay asset URL must use HTTPS");
      const suffix = extname(source.pathname).toLowerCase();
      const imageExt = IMAGE_EXTENSIONS.has(suffix) ? suffix : ".jpg";
      const ext = type === "video" ? ".mp4" : imageExt;
      const filename = `pixabay-${type}-${id}${ext}`;
      const path = "assets/" + filename;
      const staged = join(temp, filename);
      let response;
      try {
        response = await fetchImpl(source);
      } catch {
        throw new Error(`Pixabay download request failed for ${filename}`);
      }
      if (!response.ok) throw new Error(`Pixabay download failed for ${filename} (HTTP ${response.status})`);
      try {
        if (response.body) await pipeline(response.body, createWriteStream(staged, { flags: "wx" }));
        else await writeFile(staged, Buffer.from(await response.arrayBuffer()), { flag: "wx" });
      } catch {
        throw new Error(`Could not save Pixabay download ${filename}`);
      }
      await saveWithCredit(assets, staged, filename, { path, id, type, author, pageUrl, tags, license: LICENSE });
      saved.push(path);
    }
    return saved;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
