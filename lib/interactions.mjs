// Small helpers for Gemini's REST endpoints (Interactions and Decisions, v1beta).
// No SDK dependency: one POST with the API key header, redirects refused, and only inline base64 media accepted,
// so credentials are never forwarded to a URL the response points to.
export const API_ROOT = "https://generativelanguage.googleapis.com/v1beta";
export const INTERACTIONS_URL = `${API_ROOT}/interactions`;
export const DECISIONS_URL = `${API_ROOT}/decisions`;

export async function postGemini(url, body, { apiKey, fetchImpl = fetch, timeout = 300000 } = {}) {
  if (typeof apiKey !== "string" || !apiKey.trim()) throw new Error("Set GEMINI_API_KEY first");
  const response = await fetchImpl(url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(timeout),
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(body),
  });
  // Provider error bodies can echo request details; report only the status.
  if (!response.ok) throw new Error(`Gemini request failed: HTTP ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new Error("Gemini returned invalid JSON");
  }
}

// Content blocks of one type from the model_output steps of an interaction, in order.
export function outputBlocks(interaction, type) {
  const blocks = [];
  for (const step of interaction?.steps ?? []) {
    if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
    for (const part of step.content) if (part?.type === type) blocks.push(part);
  }
  return blocks;
}

// Strict base64: the decoded bytes must re-encode to the same string.
export function decodeBase64(data) {
  if (typeof data !== "string" || !data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new Error("Missing media");
  const bytes = Buffer.from(data, "base64");
  if (bytes.toString("base64").replace(/=+$/, "") !== data.replace(/=+$/, "")) throw new Error("Invalid media encoding");
  return bytes;
}

// Bytes of the last inline media block of a type ("image", "audio", "video").
export function outputMedia(interaction, type) {
  const block = outputBlocks(interaction, type).filter(b => typeof b.data === "string" && b.data).at(-1);
  if (!block) throw new Error("Missing media");
  return { bytes: decodeBase64(block.data), mimeType: block.mime_type || "" };
}

export const isPng = (b) => b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
export const isMp3 = (b) => b.subarray(0, 3).equals(Buffer.from("ID3")) || (b[0] === 255 && (b[1] & 0xe0) === 0xe0);
export const isWav = (b) => b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WAVE";
