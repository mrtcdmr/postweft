#!/usr/bin/env node
// PostWeft general MCP server over stdio (JSON-RPC 2.0, zero external dependencies).
// Add to Antigravity (~/.gemini/config/mcp_config.json), Claude Code/Desktop, Cursor, VS Code, or Codex (~/.codex/config.toml):
//   { "mcpServers": { "postweft": { "command": "node", "args": ["/path/to/postweft/bin/mcp.mjs"] } } }
import { createInterface } from "node:readline";
import { handleJsonRpc } from "../lib/mcp-server.mjs";

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n");
    return;
  }
  const res = await handleJsonRpc(req);
  if (res) process.stdout.write(JSON.stringify(res) + "\n");
});
