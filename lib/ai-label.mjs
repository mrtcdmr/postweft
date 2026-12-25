// Instagram, Threads, Facebook, YouTube and TikTok want a label on what an AI made and people could take for real: a voice, a photo,
// a video. A project of PostWeft tells it by itself: a generated line leaves voice/<n>.json beside its sound (a recording
// does not), and bin/generate-media.mjs names its files after the request.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const SOURCES = ["timeline.mjs", "video.html", "studio-overrides.json"];
const KIND = { image: "pictures", cutout: "pictures", video: "video", music: "music", clip: "music" };

// The project a file was made from: work/x.mp4 and work/x-slides/01.jpg belong to work/x.
function projectOf(file) {
  const folder = dirname(file);
  return [file.replace(/\.\w+$/, ""), ...(folder.endsWith("-slides") ? [folder.slice(0, -7)] : [])].find((dir) => existsSync(join(dir, SOURCES[0])));
}

// What an AI made in it: ["voice", "pictures", "video", "music"], [] for nothing, or null when nobody can tell from the file.
export function aiParts(file) {
  const dir = projectOf(file);
  if (!dir) return null;
  const list = (sub) => { try { return readdirSync(join(dir, sub)); } catch { return []; } };
  const voice = list("voice"), text = SOURCES.map((f) => { try { return readFileSync(join(dir, f), "utf8"); } catch { return ""; } }).join("\n");
  const parts = voice.some((f) => f.endsWith(".json") && voice.includes(f.replace(/json$/, "wav"))) ? ["voice"] : [];
  for (const f of list("assets")) {
    const made = /^(image|cutout|video|music|clip)-[0-9a-f]{64}\.\w+$/.exec(f);
    if (made && text.includes(f)) parts.push(KIND[made[1]]);
  }
  return [...new Set(parts)];
}
