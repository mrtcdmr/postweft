const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/interactions";
export const videoModel = "gemini-omni-1.2-flash";
export const videoSummary = "Gemini Omni 1.2 Flash: 6s vertical MP4, about $0.42 at standard 720p rates plus input.";

function isMp4(buffer) {
  return Buffer.isBuffer(buffer)
    && buffer.length >= 12
    && buffer.toString("ascii", 4, 8) === "ftyp";
}

function videoData(interaction) {
  for (const step of interaction?.steps ?? []) {
    if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
    const video = step.content.find((part) => part?.type === "video" && part.mime_type === "video/mp4");
    if (typeof video?.data === "string" && video.data.length) return video.data;
  }
  return null;
}

async function readInteraction(response) {
  if (!response.ok) throw new Error(`Gemini Omni request failed: HTTP ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new Error("Gemini Omni returned invalid JSON");
  }
}

export async function generateVideo({ prompt, apiKey, fetchImpl = fetch, saveState, previousState } = {}) {
  if (typeof prompt !== "string" || !prompt.trim()) throw new Error("prompt is required");
  if (typeof apiKey !== "string" || !apiKey.trim()) throw new Error("apiKey is required");
  if (typeof fetchImpl !== "function") throw new Error("fetchImpl must be a function");

  const recovering = typeof previousState?.id === "string" && previousState.id.length > 0;
  if (previousState !== undefined && !recovering) throw new Error("Missing recovery ID");
  const url = recovering ? `${API_ROOT}/${encodeURIComponent(previousState.id)}` : API_ROOT;
  const response = await fetchImpl(url, { redirect: "error", signal: AbortSignal.timeout(600000), ...(recovering ? {
    method: "GET",
    headers: { "x-goog-api-key": apiKey },
  } : {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: videoModel,
      input: prompt,
      response_format: { type: "video", aspect_ratio: "9:16", duration: "6s" },
    }),
  }) });
  const interaction = await readInteraction(response);
  if (typeof interaction.id === "string" && interaction.id && typeof saveState === "function") {
    await saveState({ id: interaction.id });
  }

  const data = videoData(interaction);
  if (!data) {
    const status = interaction.status ? ` (status: ${interaction.status})` : "";
    throw new Error(`Gemini Omni response contains no completed MP4${status}`);
  }
  const mp4 = Buffer.from(data, "base64");
  if (mp4.toString("base64").replace(/=+$/, "") !== data.replace(/=+$/, "")) {
    throw new Error("Gemini Omni returned invalid base64 video data");
  }
  if (!isMp4(mp4)) throw new Error("Gemini Omni response is not a valid MP4");
  return mp4;
}
