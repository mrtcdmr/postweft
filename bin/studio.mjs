#!/usr/bin/env node
import { createStudio } from "../lib/studio.mjs";
import { startBrowser } from "../lib/studio-http.mjs";
import { StudioError } from "../lib/studio-files.mjs";

try {
  const [mode, dir, ...rest] = process.argv.slice(2);
  if (!["--browser", "--stdio"].includes(mode) || !dir || rest.length) {
    throw new StudioError("Usage: node bin/studio.mjs --browser|--stdio VIDEO_DIR");
  }
  const studio = await createStudio(dir);
  if (mode === "--browser") {
    const { url } = await startBrowser(studio);
    process.stdout.write(url + "\n");
  } else {
    const { startMcp } = await import("../studio/mcp.mjs");
    await startMcp(studio);
  }
} catch (error) {
  console.error(error instanceof StudioError ? error.message : error.code === "ERR_MODULE_NOT_FOUND"
    ? "Studio dependencies are missing. See docs/studio.md." : "Studio could not start. Check the video directory and template.");
  process.exitCode = 1;
}
