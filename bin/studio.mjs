#!/usr/bin/env node
import { parseArgs } from "node:util";
import { createStudio } from "../lib/studio.mjs";
import { startBrowser } from "../lib/studio-http.mjs";
import { StudioError } from "../lib/studio-files.mjs";

try {
  const [mode, dir, ...rest] = process.argv.slice(2);
  if (!["--browser", "--stdio", "--auto", "--chat"].includes(mode) || !dir || dir.startsWith("--") ||
    (mode !== "--browser" && rest.length)) {
    throw new StudioError("Usage: node bin/studio.mjs --browser VIDEO_DIR [--port NUMBER] [--host PRIVATE_IP] or --stdio|--auto|--chat VIDEO_DIR");
  }
  if (mode === "--browser") {
    const { values: { port: value, host } } = parseArgs({
      args: rest, options: { port: { type: "string" }, host: { type: "string" } },
    });
    const port = value === undefined ? 0 : Number(value);
    if (value !== undefined && (!/^\d+$/.test(value) || port > 65535)) {
      throw new StudioError("Port must be an integer between 0 and 65535.");
    }
    const { url } = await startBrowser(await createStudio(dir), { port, host });
    process.stdout.write(url + "\n");
  } else {
    const studio = await createStudio(dir);
    const { startMcp } = await import("../studio/mcp.mjs");
    await startMcp(studio, { mode: mode.slice(2) });
  }
} catch (error) {
  console.error(error instanceof StudioError || error.code?.startsWith("ERR_PARSE_ARGS_") ? error.message : error.code === "ERR_MODULE_NOT_FOUND"
    ? "Studio dependencies are missing. See docs/studio.md." : "Studio could not start. Check the video directory and template.");
  process.exitCode = 1;
}
