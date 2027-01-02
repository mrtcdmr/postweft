import { env } from "./envfile.mjs";
import { createHash } from "node:crypto";
import { join, relative, resolve } from "node:path";
import { generateVideo, videoModel, videoSummary } from "./omni.mjs";

import { checkPrompt } from "./prompt-check.mjs";
import { INTERACTIONS_URL, isMp3, isPng, outputMedia, postGemini } from "./interactions.mjs";

const formats = {
  image: {
    model: "gemini-nano-banana-3", ext: "png", check: isPng,
    response: { type: "image", aspect_ratio: "9:16", image_size: "2K", mime_type: "image/png" },
    summary: "Gemini Nano Banana 3: one 2K vertical PNG (paid tier only, priced per output image tokens).",
  },
  cutout: {
    model: "gemini-nano-banana-3", ext: "png", check: isPng,
    response: { type: "image", aspect_ratio: "9:16", image_size: "2K", mime_type: "image/png", background: "transparent" },
    summary: "Gemini Nano Banana 3: one 2K PNG with a transparent background (paid tier only, priced per output image tokens).",
  },
  music: {
    model: "lyria-4", ext: "mp3", check: isMp3, response: { type: "audio" },
    summary: "Lyria 4: about $0.10 for one instrumental 48 kHz stereo MP3 (about 45-60 seconds).",
  },
  clip: {
    model: "lyria-3-clip-preview", ext: "mp3", check: isMp3, response: { type: "audio" },
    summary: "Lyria 3 Clip: about $0.04 for one 30-second instrumental MP3 loop.",
  },
  video: { model: videoModel, ext: "mp4", summary: videoSummary },
};

function promptFor(type, prompt) {
  if (type === "music") return `Instrumental only, no vocals or lyrics. About 60 seconds long, loopable ending. ${prompt}`;
  if (type === "clip") return `Instrumental only, no vocals or lyrics. ${prompt}`;
  return prompt;
}

async function generateInline(format, input, apiKey, fetchImpl) {
  const interaction = await postGemini(INTERACTIONS_URL,
    { model: format.model, input, response_format: format.response, store: false }, { apiKey, fetchImpl });
  const { bytes } = outputMedia(interaction, format.response.type);
  if (!format.check(bytes)) throw new Error("Invalid media");
  return bytes;
}

export async function generateMedia({ dir, type, prompt, approve }, {
  runPaid, fetchImpl = fetch, apiKey = env.GEMINI_API_KEY,
} = {}) {
  if (!dir?.trim() || !Object.hasOwn(formats, type) || !prompt?.trim() ||
      (approve !== undefined && !approve.trim())) {
    throw new Error("Expected --dir DIR --type image|cutout|music|clip|video --prompt TEXT [--approve ID]");
  }
  if (approve && !apiKey?.trim()) throw new Error("Set GEMINI_API_KEY before generation");
  const format = formats[type];
  const text = promptFor(type, prompt);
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
  // the quote is the last moment at which a better prompt costs nothing
  const check = approve || completed || !["image", "cutout", "video"].includes(type) ? [] : checkPrompt(prompt, { type, seconds: 6, shape: "9:16" });
  return { id, summary, completed, ...(check.length && { check }), ...(completed && { path: relative(dir, file) }) };
}
