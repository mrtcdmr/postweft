#!/usr/bin/env node
// Look through the prompts of generated clips before they cost credits, wherever they will be generated (here or by hand in Google Flow):
//   node bin/check-prompts.mjs clips.md [--seconds 8] [--shape 9:16]     the objections, clip by clip
//   node bin/check-prompts.mjs clips.md --write                          the finished prompts, every @name written out in full
//   node bin/check-prompts.mjs clips.md --made "1 The letter (8 s)"      this clip exists now; afterwards the check says which clips
//                                                                        have to be made again because their own prompt has changed
// The form of the file is in lib/prompt-check.mjs and in skill/postweft/references/generated-clips.md.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { checkPrompt, compareClips, readClips } from "../lib/prompt-check.mjs";

try {
  const { positionals: [file], values } = parseArgs({ allowPositionals: true, options: {
    seconds: { type: "string" }, shape: { type: "string", default: "" }, write: { type: "boolean" }, made: { type: "string" } } });
  if (!file) throw new Error("Which file? node bin/check-prompts.mjs clips.md");
  const { clips, objections } = readClips(readFileSync(file, "utf8"));
  if (!clips.length) throw new Error('No clip found. Each one begins with a line such as "## 1 The letter (8 s)".');
  const ledger = file.replace(/\.\w+$/, "") + ".made.json";
  const made = existsSync(ledger) ? JSON.parse(readFileSync(ledger, "utf8")) : {};
  if (values.made !== undefined) {
    const clip = clips.find((c) => c.name === values.made) || clips.find((c) => c.name.startsWith(values.made + " "));
    if (!clip) throw new Error(`No clip "${values.made}"; there are: ${clips.map((c) => c.name).join(" | ")}`);
    writeFileSync(ledger, JSON.stringify({ ...made, [clip.name]: clip.prompt }, null, 2) + "\n");
    console.log(`${clip.name}: noted with the prompt it has now`);
  } else if (values.write) {
    if (objections.length) throw new Error(objections.join("\n"));
    console.log(clips.map((c) => `## ${c.name}\n\n${c.prompt}`).join("\n\n"));
  } else {
    let n = objections.length;
    for (const o of objections) console.log(`<< ${o}`);
    for (const c of clips) {
      const list = checkPrompt(c.prompt, { seconds: c.seconds || Number(values.seconds) || 0, shape: values.shape });
      n += list.length;
      console.log(`${c.name}: ${list.length ? "" : "nothing to object to"}`.trimEnd());
      for (const o of list) console.log(`  << ${o}`);
    }
    const short = (v) => v.length > 90 ? v.slice(0, 89) + "…" : v;
    if (Object.keys(made).length) for (const c of compareClips(clips, made)) {
      console.log({ keep: `keep         ${c.name}`, "not made": `make         ${c.name}`, gone: `not used     ${c.name}`,
        changed: `look again   ${c.name}: its prompt is another one than it was made with` }[c.state]);
      for (const v of c.gone || []) console.log(`               - ${short(v)}`);
      for (const v of c.added || []) console.log(`               + ${short(v)}`);
    }
    console.log(n ? `${n} thing(s) to settle before the first credit is spent` : "Show the user a still of each clip before the first credit is spent");
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
