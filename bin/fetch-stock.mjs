#!/usr/bin/env node
import { stat } from "node:fs/promises";
import { parseArgs } from "node:util";
import { env } from "../lib/envfile.mjs";
import { downloadStockAssets, searchPixabay } from "../lib/stock.mjs";

const usage = "Usage: node bin/fetch-stock.mjs --dir <video-dir> --query '<keywords>' [--type image|video] [--orientation vertical|horizontal|all] [--count 3] [--dry]";

try {
  const { values } = parseArgs({
    options: {
      dir: { type: "string" },
      query: { type: "string" },
      type: { type: "string" },
      orientation: { type: "string" },
      count: { type: "string", default: "3" },
      dry: { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(usage);
  } else {
    if (!values.dir || !values.query) throw new Error(usage);
    if (!(await stat(values.dir)).isDirectory()) {
      throw new Error("--dir must be an existing video folder");
    }
    const items = await searchPixabay({
      query: values.query, type: values.type, orientation: values.orientation,
      perPage: Number(values.count), apiKey: env.PIXABAY_API_KEY,
    });
    if (!items.length) {
      console.log("No matching Pixabay assets.");
    } else if (values.dry) {
      for (const { id, width, height, author, tags, pageUrl } of items) {
        console.log(`Pixabay ${id}  ${width}x${height}  ${author}  ${tags}  ${pageUrl}`);
      }
    } else {
      for (const path of await downloadStockAssets(items, values.dir)) console.log(path);
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
