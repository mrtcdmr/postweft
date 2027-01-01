// Official LinkedIn Posts REST API client (https://api.linkedin.com/rest/posts).
// Uses an OAuth 2.0 Bearer token (LINKEDIN_TOKEN) and author URN (urn:li:person:... or urn:li:organization:...).
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { config, env } from "./config.mjs";

export const LINKEDIN_API = "https://api.linkedin.com/rest";
const DEFAULT_VERSION = "202501";
const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

function liHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "X-Restli-Protocol-Version": "2.0.0",
    "LinkedIn-Version": String(config.linkedin?.apiVersion || DEFAULT_VERSION),
  };
}

export function linkedinAuthor() {
  const author = config.linkedin?.authorUrn;
  if (!author || !/^urn:li:(person|organization):[\w-]+$/.test(author)) {
    throw new Error("LinkedIn: set linkedin.authorUrn in config.json (e.g. urn:li:person:... or urn:li:organization:...)");
  }
  return author;
}

export async function linkedinUploadImage(filePath, { token = env.LINKEDIN_TOKEN, author = linkedinAuthor() } = {}) {
  if (!token) throw new Error("LinkedIn: LINKEDIN_TOKEN missing in .env");
  const ext = extname(filePath).toLowerCase();
  const mime = MIME[ext];
  if (!mime) throw new Error(`LinkedIn image must be JPG, PNG or WebP: ${filePath}`);

  const init = await fetch(`${LINKEDIN_API}/images?action=initializeUpload`, {
    method: "POST",
    headers: liHeaders(token),
    body: JSON.stringify({ initializeUploadRequest: { owner: author } }),
    signal: AbortSignal.timeout(30000),
    redirect: "error",
  });
  const data = await init.json().catch(() => null);
  const uploadUrl = data?.value?.uploadUrl;
  const imageUrn = data?.value?.image;
  if (!init.ok || !uploadUrl || !imageUrn) {
    throw new Error(`LinkedIn image upload init failed (HTTP ${init.status})`);
  }

  const bytes = readFileSync(filePath);
  const put = await fetch(uploadUrl, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": mime },
    body: bytes,
    signal: AbortSignal.timeout(60000),
    redirect: "error",
  });
  if (!put.ok) throw new Error(`LinkedIn image binary upload failed (HTTP ${put.status})`);
  return imageUrn;
}

export async function publishLinkedin({ text, image = null, alt = "", visibility = "PUBLIC" } = {}) {
  const token = env.LINKEDIN_TOKEN;
  if (!token) throw new Error("LinkedIn: LINKEDIN_TOKEN missing in .env");
  const author = linkedinAuthor();

  const body = {
    author,
    commentary: String(text || ""),
    visibility: config.linkedin?.visibility || visibility,
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };

  if (image) {
    const imageUrn = await linkedinUploadImage(image, { token, author });
    body.content = { media: { id: imageUrn, ...(alt ? { altText: String(alt).slice(0, 1000) } : {}) } };
  }

  const r = await fetch(`${LINKEDIN_API}/posts`, {
    method: "POST",
    headers: liHeaders(token),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
    redirect: "error",
  });
  if (!r.ok) {
    const err = new Error(`LinkedIn rejected the publish request (HTTP ${r.status})`);
    err.httpStatus = r.status;
    throw err;
  }
  const id = r.headers.get("x-restli-id") || (await r.json().catch(() => null))?.id || "";
  if (!id) throw new Error("LinkedIn did not return a post URN");
  const link = `https://www.linkedin.com/feed/update/${encodeURIComponent(id)}/`;
  return { id, link };
}
