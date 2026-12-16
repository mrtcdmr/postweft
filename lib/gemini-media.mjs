import { env } from "./envfile.mjs";
import { createHash } from "node:crypto";
import { join, relative, resolve } from "node:path";
import { generateVideo, videoModel, videoSummary } from "./omni.mjs";

const formats = {
  image: {
    model: "gemini-2.5-flash-image", ext: "png", mime: "image/png",
    summary: "Gemini 2.5 Flash Image: about $0.039 for one standard image plus input.",
  },
  music: {
    model: "lyria-3-clip-preview", ext: "mp3", mime: "audio/mpeg",
    summary: "Lyria 3 Clip: about $0.04 per 30-second instrumental song.",
  },
  video: { model: videoModel, ext: "mp4", summary: videoSummary },
};

async function generateInline(format, text, apiKey, fetchImpl) {
  const body = { contents: [{ parts: [{ text }] }] };
  if (format.ext === "png") body.generationConfig = { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "9:16" } };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${format.model}:generateContent`;
  const response = await fetchImpl(url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(180000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("Request failed");

  // Only consume inline bytes. Never forward credentials to a returned URL.
  const parts = (await response.json()).candidates?.[0]?.content?.parts;
  const data = parts?.find(p => !p.thought && p.inlineData?.mimeType === format.mime)?.inlineData.data;
  if (typeof data !== "string" || !data) throw new Error("Missing media");
  const bytes = Buffer.from(data, "base64");
  const valid = format.ext === "png"
    ? bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
    : bytes.subarray(0, 3).equals(Buffer.from("ID3")) || (bytes[0] === 255 && (bytes[1] & 0xe0) === 0xe0);
  if (!valid || bytes.toString("base64") !== data) throw new Error("Invalid media");
  return bytes;
}

export async function generateMedia({ dir, type, prompt, approve }, {
  runPaid, fetchImpl = fetch, apiKey = env.GEMINI_API_KEY,
} = {}) {
  if (!dir?.trim() || !Object.hasOwn(formats, type) || !prompt?.trim() ||
      (approve !== undefined && !approve.trim())) {
    throw new Error("Expected --dir DIR --type image|music|video --prompt TEXT [--approve ID]");
  }
  if (approve && !apiKey?.trim()) throw new Error("Set GEMINI_API_KEY before generation");
  const format = formats[type];
  const text = type === "music" ? `Instrumental only, no vocals or lyrics. ${prompt}` : prompt;
  const key = createHash("sha256").update(JSON.stringify([type, format.model, text])).digest("hex");
  dir = resolve(dir);
  const file = join(dir, "assets", `${type}-${key}.${format.ext}`);
  async function generate(saveState, previousState) {

    if (type !== "video" && previousState !== undefined) throw new Error("Cannot resume this request");
    try {
      return type === "video"
        ? await generateVideo({ prompt, apiKey, fetchImpl, saveState, previousState })
        : await generateInline(format, text, apiKey, fetchImpl);
    } catch {
      // Transport errors and provider responses can contain sensitive details.
      throw new Error("Media unavailable. Check saved operation state and billing before retrying.");
    }
  }
  runPaid ??= (await import("./paid.mjs")).runPaid;
  const jobs = [{ key, summary: format.summary, file, generate }];
  const { id, summary, completed } = await runPaid({ dir, jobs, approve });
  return { id, summary, completed, ...(completed && { path: relative(dir, file) }) };
}
