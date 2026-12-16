import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { getUiCapability, registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { uiAssets, sameToken, startBrowser } from "../lib/studio-http.mjs";
import { StudioError } from "../lib/studio-files.mjs";
import { browserFallback, browserOpener } from "../lib/studio-mode.mjs";

const openTool = {
  title: "Open PostWeft Studio",
  description: "Open Studio for the selected project or show a preview in chat.",
  annotations: { readOnlyHint: true },
};
const message = text => ({ content: [{ type: "text", text }] });

async function chatResult(studio, { slide, time }) {
  const { chatPreview } = await import("../lib/studio-chat.mjs");
  const { state } = await studio.dispatch("refresh");
  if (!state || state.workspaceError) {
    return { ...message("The draft is busy or incomplete. Try again after saving."), isError: true };
  }
  return chatPreview(studio, { slide, time });
}

async function appHtml() {
  const [{ html, css, js }, bundle] = await Promise.all([
    uiAssets(),
    build({
      entryPoints: [fileURLToPath(new URL("./mcp-client.mjs", import.meta.url))],
      bundle: true, write: false, format: "iife", platform: "browser", legalComments: "inline",
    }),
  ]);
  return html
    .replace('<link rel="stylesheet" href="/studio.css">', () => `<style>${css}</style>`)
    .replace('<script type="module" src="/ui.mjs"></script>', () => `<script>${bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script")}</script><script type="module">${js}</script>`);
}

function registerEmbedded(server, studio) {
  const session = randomBytes(32).toString("base64url");
  const uri = "ui://postweft-studio/index.html";
  const meta = { ui: { csp: { frameDomains: ["data:"], resourceDomains: ["blob:"] } } };
  let html;
  registerAppResource(server, "PostWeft Studio", uri, { mimeType: RESOURCE_MIME_TYPE, _meta: meta }, async () => ({
    contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: await (html ??= appHtml()), _meta: meta }],
  }));
  registerAppTool(server, "open_studio", {
    ...openTool,
    description: "Open the interactive editor for the selected project.",
    _meta: { ui: { resourceUri: uri } },
  }, async () => ({ ...message("PostWeft Studio is ready."), _meta: { studioSession: session } }));
  registerAppTool(server, "studio_ui", {
    title: "PostWeft Studio controls",
    description: "Handle actions from the Studio view.",
    inputSchema: { session: z.string(), action: z.string(), input: z.record(z.string(), z.unknown()) },
    _meta: { ui: { resourceUri: uri, visibility: ["app"] } },
  }, async ({ session: supplied, action, input }) => {
    const failure = error => ({ isError: true, content: [], _meta: { studioReply: { error } } });
    if (!sameToken(supplied, session)) return failure("Invalid Studio session.");
    try {
      return { content: [], _meta: { studioReply: await studio.dispatch(action, input) } };
    } catch (error) {
      return failure(error instanceof StudioError ? error.message : "Workspace operation failed.");
    }
  });
}

export async function startMcp(studio, {
  mode = "stdio", stdin = process.stdin, transport = new StdioServerTransport(stdin),
  launch = startBrowser, open = mode === "auto" ? browserOpener() : null, preview = chatResult,
} = {}) {
  const server = new McpServer({ name: "postweft-studio", version: "0.1.0" }, {
    capabilities: mode === "chat" ? {} : { resources: {} },
  });
  const browser = browserFallback(() => launch(studio), open);
  server.registerTool("preview_studio", {
    title: "Preview PostWeft Studio",
    description: "Show a slide or scene (numbered from 1), a video frame at a time in seconds, or the default contact sheet.",
    inputSchema: { slide: z.number().int().positive().optional(), time: z.number().nonnegative().optional() },
    annotations: { readOnlyHint: true },
  }, async ({ slide, time }) => {
    if (slide !== undefined && time !== undefined) return { ...message("Choose either a slide or a time."), isError: true };
    return await preview(studio, { slide, time });
  });

  if (mode === "stdio") registerEmbedded(server, studio);
  else if (mode === "auto") {
    server.server.oninitialized = () => {
      const ui = getUiCapability(server.server.getClientCapabilities());
      if (Array.isArray(ui?.mimeTypes) && ui.mimeTypes.includes(RESOURCE_MIME_TYPE)) registerEmbedded(server, studio);
      else server.registerTool("open_studio", openTool, async () => await browser.open()
        ? message("PostWeft Studio opened in the local browser.") : await preview(studio, {}));
      server.server.oninitialized = undefined;
    };
  } else server.registerTool("open_studio", openTool, async () => await preview(studio, {}));

  const disconnect = () => void server.close();
  server.server.onclose = () => {
    stdin.off("end", disconnect);
    stdin.off("close", disconnect);
    browser.close();
  };
  stdin.once("end", disconnect);
  stdin.once("close", disconnect);
  await server.connect(transport);
  return server;
}
