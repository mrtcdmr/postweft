// Official Bluesky AT Protocol client (com.atproto.server.createSession, uploadBlob, createRecord).
// Uses a handle + App Password from .env (BLUESKY_APP_PASSWORD); no app review or browser automation required.
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { config, env } from "./config.mjs";

const DEFAULT_PDS = "https://bsky.social";
const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

export function blueskyBase() {
  return String(config.bluesky?.service || DEFAULT_PDS).replace(/\/+$/, "");
}

// Builds AT Protocol UTF-8 byte-offset facets for web links and hashtags.
export function blueskyFacets(text) {
  const str = String(text || "");
  const facets = [];
  const byteOffset = (charIdx) => Buffer.byteLength(str.slice(0, charIdx), "utf8");

  for (const m of str.matchAll(/https?:\/\/[^\s<>"]+/g)) {
    const raw = m[0].replace(/[).,!?;:'\u2019\u201d]+$/, "");
    const byteStart = byteOffset(m.index);
    const byteEnd = byteStart + Buffer.byteLength(raw, "utf8");
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: "app.bsky.richtext.facet#link", uri: raw }],
    });
  }
  for (const m of str.matchAll(/(^|\s)(#[\p{L}\p{N}_]+)/gu)) {
    const tag = m[2];
    const startChar = m.index + m[1].length;
    const byteStart = byteOffset(startChar);
    const byteEnd = byteStart + Buffer.byteLength(tag, "utf8");
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: "app.bsky.richtext.facet#tag", tag: tag.slice(1) }],
    });
  }
  return facets.sort((a, b) => a.index.byteStart - b.index.byteStart);
}

export async function blueskySession({ handle = config.bluesky?.handle, password = env.BLUESKY_APP_PASSWORD } = {}) {
  if (!handle) throw new Error("Bluesky: handle missing in config.json (bluesky.handle)");
  if (!password) throw new Error("Bluesky: BLUESKY_APP_PASSWORD missing in .env");
  const r = await fetch(`${blueskyBase()}/xrpc/com.atproto.server.createSession`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: handle, password }),
    signal: AbortSignal.timeout(30000),
    redirect: "error",
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data?.accessJwt || !data?.did) {
    throw new Error(`Bluesky sign-in failed (HTTP ${r.status}). Check bluesky.handle and BLUESKY_APP_PASSWORD.`);
  }
  return { did: data.did, handle: data.handle || handle, accessJwt: data.accessJwt };
}

export async function blueskyUploadImage(session, filePath) {
  const ext = extname(filePath).toLowerCase();
  const mime = MIME[ext];
  if (!mime) throw new Error(`Bluesky image must be JPG, PNG or WebP: ${filePath}`);
  const bytes = readFileSync(filePath);
  const r = await fetch(`${blueskyBase()}/xrpc/com.atproto.repo.uploadBlob`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.accessJwt}`, "Content-Type": mime },
    body: bytes,
    signal: AbortSignal.timeout(60000),
    redirect: "error",
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data?.blob) throw new Error(`Bluesky image upload failed (HTTP ${r.status})`);
  return data.blob;
}

export async function publishBluesky({ text, images = [], alt = [], langs } = {}) {
  const session = await blueskySession();
  const record = {
    $type: "app.bsky.feed.post",
    text: String(text || ""),
    createdAt: new Date().toISOString(),
  };
  const facets = blueskyFacets(record.text);
  if (facets.length) record.facets = facets;
  if (langs?.length) record.langs = langs;
  else if (config.bluesky?.langs?.length) record.langs = config.bluesky.langs;

  const files = images.filter(Boolean).slice(0, 4);
  if (files.length) {
    const uploaded = [];
    for (let i = 0; i < files.length; i++) {
      const blob = await blueskyUploadImage(session, files[i]);
      uploaded.push({ image: blob, alt: String(alt[i] || "") });
    }
    record.embed = { $type: "app.bsky.embed.images", images: uploaded };
  }

  const r = await fetch(`${blueskyBase()}/xrpc/com.atproto.repo.createRecord`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.accessJwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ repo: session.did, collection: "app.bsky.feed.post", record }),
    signal: AbortSignal.timeout(30000),
    redirect: "error",
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data?.uri) throw new Error(`Bluesky rejected the publish request (HTTP ${r.status})`);
  const rkey = String(data.uri).split("/").pop();
  const link = `https://bsky.app/profile/${encodeURIComponent(session.handle)}/post/${encodeURIComponent(rkey)}`;
  return { id: data.uri, cid: data.cid, link };
}
