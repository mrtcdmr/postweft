import { config, loadState } from "./config.mjs";
import { segment } from "./adaptive.mjs";

export function activeTest(platform, kind, weekday) {
  if (!["guided","autonomous"].includes(config.adaptive?.mode)) return;
  const format = platform === "youtube" && kind === "video" ? "short" : kind;
  return loadState("adaptive", {}).active?.[segment(platform, format, weekday)];
}
