import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const isolatedHome = mkdtempSync(join(tmpdir(), "postweft-mcp-home-"));
writeFileSync(join(isolatedHome, "config.json"), JSON.stringify({ timezone: "UTC" }));
process.env.POSTWEFT_HOME = isolatedHome;
const { handleJsonRpc, MCP_TOOLS } = await import("../lib/mcp-server.mjs");

test("MCP server initializes, lists all tools, and executes find_highlights & export_timeline", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "postweft-mcp-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const init = await handleJsonRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
  assert.equal(init.result.serverInfo.name, "postweft");

  const list = await handleJsonRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.equal(list.result.tools.length, MCP_TOOLS.length);
  assert.ok(list.result.tools.some((x) => x.name === "quick_edit"));
  assert.ok(list.result.tools.some((x) => x.name === "export_timeline"));

  const transcript = join(dir, "talk.words.json");
  writeFileSync(
    transcript,
    JSON.stringify([
      { w: "Why", a: 0.1, b: 0.4 },
      { w: "does", a: 0.45, b: 0.7 },
      { w: "this", a: 0.75, b: 1.0 },
      { w: "matter?", a: 1.05, b: 1.5 },
      { w: "Because", a: 1.6, b: 2.0 },
      { w: "clarity", a: 2.05, b: 2.5 },
      { w: "wins.", a: 2.55, b: 3.0 },
    ])
  );
  const hl = await handleJsonRpc({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "find_highlights", arguments: { transcript, lang: "en", minSeconds: 1, maxSeconds: 10 } },
  });
  const parsed = JSON.parse(hl.result.content[0].text);
  assert.equal(parsed.clips.length, 1);

  const edlPath = join(dir, "edl.json");
  writeFileSync(edlPath, JSON.stringify({ clips: [{ ref: "t1:1", file: join(dir, "t1.mp4"), start: 0, end: 2 }] }));
  const exp = await handleJsonRpc({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "export_timeline", arguments: { edlPath, format: "otio" } },
  });
  const expData = JSON.parse(exp.result.content[0].text);
  assert.equal(expData.format, "otio");
  assert.match(expData.content, /Timeline\.1/);
});

test("bin/mcp.mjs speaks JSON-RPC over stdio", (t) => {
  t.after(() => rmSync(isolatedHome, { recursive: true, force: true }));
  const input = [
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
  ].join("\n") + "\n";
  const res = spawnSync(process.execPath, ["bin/mcp.mjs"], {
    input,
    encoding: "utf8",
    env: { ...process.env, POSTWEFT_HOME: isolatedHome },
  });
  assert.equal(res.status, 0, res.stderr);
  const lines = res.stdout.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].result.serverInfo.name, "postweft");
  assert.equal(lines[1].result.tools.length, 9);
});
