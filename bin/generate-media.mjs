#!/usr/bin/env node
import { parseArgs } from "node:util";
import { generateMedia } from "../lib/gemini-media.mjs";

try {
  const options = Object.fromEntries(["dir", "type", "prompt", "approve"].map(k => [k, { type: "string" }]));
  const { values } = parseArgs({ options });
  console.log(JSON.stringify(await generateMedia(values)));
} catch {
  process.exitCode = 1;
  console.log(JSON.stringify({
    id: null, completed: false,
    summary: "Check arguments, approval, GEMINI_API_KEY and saved job state. Verify billing before retrying.",
  }));
}
