import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

// Comments and messages come from strangers. Whatever they write, the model that reads them must have nothing to act with.
test("the Claude Code that reads comments has no tools at all, not even ones that are added later", (t) => {
  const home = mkdtempSync(join(tmpdir(), "postweft-ai-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const bin = join(home, "claude"), seen = join(home, "args.json");
  writeFileSync(bin, `#!${process.execPath}\nrequire("fs").writeFileSync(${JSON.stringify(seen)}, JSON.stringify(process.argv.slice(2)));\nconsole.log('[{"id":"0"}]');\n`);
  chmodSync(bin, 0o755);
  writeFileSync(join(home, "config.json"), JSON.stringify({ timezone: "UTC", ai: { provider: "claude", bin, model: "small" } }));
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", 'import { askJson } from "./lib/ai.mjs"; console.log(JSON.stringify(await askJson("A comment")))'],
    { env: { ...process.env, POSTWEFT_HOME: home }, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), '[{"id":"0"}]');
  const args = JSON.parse(readFileSync(seen, "utf8"));
  assert.equal(args[args.indexOf("--tools") + 1], "", "an empty list of built-in tools, instead of a list of forbidden ones that grows old");
  assert.ok(args.includes("--strict-mcp-config") && !args.includes("--mcp-config"), "and no tools from MCP servers");
  assert.ok(!args.includes("--disallowedTools"));
  assert.deepEqual([args[args.indexOf("-p") + 1], args[args.indexOf("--model") + 1]], ["A comment", "small"]);
});
