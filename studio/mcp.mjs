import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { uiAssets, sameToken } from "../lib/studio-http.mjs";
import { StudioError } from "../lib/studio-files.mjs";
import { scriptJSON } from "../lib/studio-preview.mjs";

export async function startMcp(studio) {
  const session = randomBytes(32).toString("base64url");
  const [{ html, css, js }, bundle] = await Promise.all([
    uiAssets(),
    build({
      entryPoints: [fileURLToPath(new URL("./mcp-client.mjs", import.meta.url))],
      bundle: true, write: false, format: "iife", platform: "browser", legalComments: "inline",
    }),
  ]);
  const appHtml = html
    .replace('<link rel="stylesheet" href="/studio.css">', () => `<style>${css}</style>`)
    .replace('<script type="module" src="/ui.mjs"></script>', () => `<script>${bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script")}
      window.postweftStudioSession = ${scriptJSON(session)};
      </script><script type="module">${js}</script>`);
  const server = new McpServer({ name: "postweft-studio", version: "0.1.0" });
  const uri = "ui://postweft-studio/index.html";
  const meta = { ui: { csp: { frameDomains: ["data:"], resourceDomains: ["blob:"] } } };
  registerAppResource(server, "PostWeft Studio", uri, { mimeType: RESOURCE_MIME_TYPE, _meta: meta }, async () => ({
    contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: appHtml, _meta: meta }],
  }));
  registerAppTool(server, "open_studio", {
    title: "Open PostWeft Studio",
    description: "Open the interactive editor for the video directory chosen when Studio started.",
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: uri } },
  }, async () => ({ content: [{ type: "text", text: "PostWeft Studio is ready." }] }));
  registerAppTool(server, "studio_ui", {
    title: "PostWeft Studio controls",
    description: "Handle actions from the Studio view.",
    inputSchema: { session: z.string(), action: z.string(), input: z.record(z.string(), z.unknown()) },
    _meta: { ui: { resourceUri: uri, visibility: ["app"] } },
  }, async ({ session: supplied, action, input }) => {
    const failure = error => ({ isError: true, content: [], structuredContent: { error } });
    if (!sameToken(supplied, session)) return failure("Invalid Studio session.");
    try {
      return { content: [], structuredContent: await studio.dispatch(action, input) };
    } catch (error) {
      return failure(error instanceof StudioError ? error.message : "Workspace operation failed.");
    }
  });
  await server.connect(new StdioServerTransport());
  return server;
}
