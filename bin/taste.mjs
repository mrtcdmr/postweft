#!/usr/bin/env node
// What the user said about films so far, to be read before the next idea:
//   node bin/taste.mjs
//   node bin/taste.mjs add FILM "their words" "what they were looking at, and what follows" --liked | --disliked
import { parseArgs } from "node:util";
import { addTaste, readTaste } from "../lib/taste.mjs";

try {
  const { positionals: [step, film, words, about], values } = parseArgs({ allowPositionals: true, options: { liked: { type: "boolean" }, disliked: { type: "boolean" } } });
  if (step === "add") {
    if (values.liked && values.disliked) throw new Error("Either --liked or --disliked: two reactions are two lines.");
    console.log(addTaste({ film, words, about, liked: values.liked ? true : values.disliked ? false : undefined }));
  } else if (step) throw new Error(`Unknown step ${step}: node bin/taste.mjs, or node bin/taste.mjs add FILM "their words" "what about" --liked`);
  else console.log(readTaste() || "Nothing yet. Write down what the user says about the next film: node bin/taste.mjs add FILM \"their words\" \"what about\" --liked");
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
