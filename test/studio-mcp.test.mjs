import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { browserFallback, browserOpener } from "../lib/studio-mode.mjs";

const url = "http://127.0.0.1:3100/#session=test-token";
const mimeType = "text/html;profile=mcp-app";
const capabilities = mimeTypes => ({ extensions: { "io.modelcontextprotocol/ui": { mimeTypes } } });

test("local browser opener passes the private URL as one argument", async () => {
  const calls = [];
  const execute = async (...args) => calls.push(args);
  for (const [platform, env, command, args] of [
    ["linux", { WAYLAND_DISPLAY: "wayland-0" }, "xdg-open", []],
    ["darwin", {}, "/usr/bin/open", []],
    ["win32", {}, "rundll32.exe", ["url.dll,FileProtocolHandler"]],
  ]) {
    const open = browserOpener({ platform, env, execute });
    assert.equal(await open(url), true);
    assert.deepEqual(calls.pop(), [command, [...args, url], { timeout: 5000, windowsHide: true }]);
    assert.equal(await open(url + "&unexpected=value"), false);
    assert.equal(await open("http://192.168.1.10:3100/#session=test-token"), false);
  }
  assert.deepEqual(calls, []);
  assert.equal(browserOpener({ platform: "linux", env: {} }), null);
  assert.equal(browserOpener({ platform: "linux", env: { DISPLAY: ":0", SSH_CONNECTION: "remote" } }), null);
});

test("browser fallback closes a listener that finishes starting after disconnect", async () => {
  let finish, closed = 0, opened = 0;
  const browser = browserFallback(() => new Promise(resolve => { finish = resolve; }), async () => ++opened);
  const opening = browser.open();
  browser.close();
  finish({ server: { close: () => closed++ }, url });
  assert.equal(await opening, false);
  assert.equal(opened, 0);
  assert.equal(closed, 1);
});

let startMcp;
try {
  ({ startMcp } = await import("../studio/mcp.mjs"));
} catch (error) {
  if (error.code !== "ERR_MODULE_NOT_FOUND" || !/Cannot find package '(?:@modelcontextprotocol\/(?:ext-apps|sdk)|esbuild|zod)'/.test(error.message)) throw error;
}
const mcpTest = (name, fn) => test(name, { skip: startMcp ? false : "Studio dependencies are unavailable" }, fn);

async function connect(t, mode, caps, options = {}) {
  const pending = new Map();
  const transport = {
    async start() {},
    async close() { this.onclose(); },
    async send({ id, result, error }) {
      if (id === undefined) return;
      pending.get(id)(error ? { error } : result);
      pending.delete(id);
    },
  };
  const stdin = new EventEmitter();
  const image = { content: [{ type: "image", mimeType: "image/png", data: "cHJldmlldw==" }] };
  const calls = [];
  const studio = { dispatch: async () => ({ id: "test-approval" }) };
  await startMcp(studio, { mode, stdin, transport, open: null, preview: async (project, selection) => {
    assert.equal(project, studio);
    calls.push(selection);
    return image;
  }, ...options });
  t.after(() => stdin.emit("end"));
  let id = 0;
  const request = (method, params) => new Promise(resolve => {
    pending.set(++id, resolve);
    transport.onmessage({ jsonrpc: "2.0", id, method, params });
  });
  const init = await request("initialize", { protocolVersion: "2025-11-25", capabilities: caps, clientInfo: { name: "Test", version: "1" } });
  assert.ok(init.capabilities.tools);
  transport.onmessage({ jsonrpc: "2.0", method: "notifications/initialized" });
  const { tools } = await request("tools/list", {});
  assert.equal(tools.find(tool => tool.name === "preview_studio").annotations.readOnlyHint, true);
  const call = (name, args = {}) => request("tools/call", { name, arguments: args });
  return { call, request, tools, calls, image, stdin };
}

mcpTest("auto selects embedded for the advertised MIME type and stdio forces it", async t => {
  for (const [mode, caps] of [["auto", capabilities([mimeType])], ["stdio", {}]]) {
    const { tools, call, request, calls, image } = await connect(t, mode, caps, {
      launch: async () => assert.fail("Embedded mode should never launch a browser"),
    });
    const uri = tools.find(tool => tool.name === "open_studio")._meta.ui.resourceUri;
    assert.deepEqual(tools.find(tool => tool.name === "studio_ui")._meta.ui.visibility, ["app"]);
    const { contents: [resource] } = await request("resources/read", { uri });
    assert.equal(resource.mimeType, mimeType);
    const opened = await call("open_studio");
    const session = opened._meta.studioSession;
    assert.equal(typeof session, "string");
    assert.ok(!JSON.stringify(opened.content).includes(session));
    assert.ok(!resource.text.includes(session));
    const args = { action: "stage", input: {} };
    assert.equal((await call("studio_ui", { ...args, session: "incorrect" })).isError, true);
    const staged = await call("studio_ui", { ...args, session });
    assert.deepEqual(staged.content, []);
    assert.equal(staged.structuredContent, undefined);
    assert.equal(staged._meta.studioReply.id, "test-approval");
    assert.deepEqual(await call("preview_studio", { slide: 2 }), image);
    assert.deepEqual(calls, [{ slide: 2, time: undefined }]);
  }
});

mcpTest("auto opens the local browser once, omits its private URL and closes it on EOF", async t => {
  let launches = 0, closes = 0;
  const opened = [];
  const { tools, call, stdin, image } = await connect(t, "auto", capabilities(["text/html"]), {
    open: async value => { opened.push(value); return true; },
    launch: async () => { launches++; return { server: { close: () => closes++ }, url }; },
  });
  assert.deepEqual(tools.map(tool => tool.name), ["preview_studio", "open_studio"]);
  const results = await Promise.all([call("open_studio"), call("open_studio")]);
  assert.deepEqual(opened, [url]);
  assert.equal(launches, 1);
  assert.match(results[0].content[0].text, /local browser/);
  assert.ok(!JSON.stringify(results).includes("test-token"));
  assert.deepEqual(await call("preview_studio", { time: 0 }), image);
  stdin.emit("end");
  assert.equal(closes, 1);
});

mcpTest("headless auto, failed browser launch and forced chat return images", async t => {
  let launches = 0, closes = 0;
  for (const [mode, caps, open] of [["auto", {}, null], ["auto", {}, async () => false],
    ["chat", capabilities([mimeType]), async () => assert.fail("Chat should never open a browser")]]) {
    const { tools, call, calls, image } = await connect(t, mode, caps, {
      open, launch: async () => { launches++; return { server: { close: () => closes++ }, url }; },
    });
    assert.deepEqual(tools.map(tool => tool.name), ["preview_studio", "open_studio"]);
    assert.deepEqual(await call("open_studio"), image);
    assert.deepEqual(await call("open_studio"), image);
    assert.deepEqual(await call("preview_studio"), image);
    assert.equal((await call("preview_studio", { slide: 1, time: 0 })).isError, true);
    assert.deepEqual(calls, [{}, {}, { slide: undefined, time: undefined }]);
  }
  assert.equal(launches, 1);
  assert.equal(closes, 1);
});
