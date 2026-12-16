import assert from "node:assert/strict";
import { test } from "node:test";
import { chatPreview } from "../lib/studio-chat.mjs";

const starter = { kind: "starter", label: "demo", settings: { data: {}, timing: { starts: [3, 5.5, 8], end: 10, duration: 14 } } };
const carousel = { kind: "carousel", label: "tips", settings: { data: { tips: ["a", "b"] }, closing: true } };

function fakes(state) {
  const calls = [], log = { actions: [], rendered: [], routes: [], closed: 0, contexts: 0 };
  const studio = {
    async dispatch(action, input) {
      log.actions.push(action);
      if (action === "state") return state;
      assert.equal(action, "preview");
      assert.match(input.channel, /^[\w-]{16,80}$/);
      return { html: "<html></html>" };
    },
  };
  const chromium = {
    async launch() {
      return {
        async newContext(opts) {
          log.contexts++;
          return {
            opts,
            async route(glob, handler) {
              for (const url of ["https://evil.test/x", "data:image/png;base64,AA"]) {
                let result;
                await handler({ request: () => ({ url: () => url }), abort: () => (result = "abort"), continue: () => (result = "continue") });
                log.routes.push([url, result]);
              }
            },
            async newPage() {
              return {
                on() {},
                async setContent() {},
                async evaluate(fn, arg) { if (arg !== undefined) log.rendered.push(arg); },
                async screenshot() { return Buffer.from("jpg"); },
              };
            },
          };
        },
        async close() { log.closed++; },
      };
    },
  };
  return { studio, chromium, log, calls };
}

test("starter contact sheet renders scenes read-only with network blocked", async () => {
  const { studio, chromium, log } = fakes(starter);
  const result = await chatPreview(studio, {}, { chromium });
  assert.deepEqual(log.actions, ["state", "preview"]);
  assert.deepEqual(log.rendered, [0.6, 3.9, 6.4, 8.9, 10.8]);
  assert.deepEqual(log.routes.slice(0, 2), [["https://evil.test/x", "abort"], ["data:image/png;base64,AA", "continue"]]);
  assert.equal(log.closed, 1);
  assert.equal(result.content[0].type, "text");
  assert.deepEqual(result.content[1], { type: "image", mimeType: "image/jpeg", data: Buffer.from("jpg").toString("base64") });
});

test("single slide and time selection validate input", async () => {
  const one = fakes(carousel);
  await chatPreview(one.studio, { slide: 3 }, { chromium: one.chromium });
  assert.deepEqual(one.log.rendered, [2]);
  const timed = fakes(starter);
  await chatPreview(timed.studio, { time: 4.25 }, { chromium: timed.chromium });
  assert.deepEqual(timed.log.rendered, [4.25]);
  for (const [s, input] of [[carousel, { slide: 9 }], [carousel, { slide: 1.5 }], [carousel, { time: 1 }], [starter, { time: 99 }], [starter, { slide: 1, time: 1 }]]) {
    const f = fakes(s);
    await assert.rejects(chatPreview(f.studio, input, { chromium: f.chromium }));
    assert.equal(f.log.rendered.length, 0);
  }
});

test("browser closes when rendering fails", async () => {
  const f = fakes(starter);
  const launch = f.chromium.launch;
  f.chromium.launch = async () => {
    const browser = await launch();
    const newContext = browser.newContext;
    browser.newContext = async o => { const c = await newContext(o); c.newPage = async () => { throw new Error("boom"); }; return c; };
    return browser;
  };
  await assert.rejects(chatPreview(f.studio, {}, { chromium: f.chromium }), /boom/);
  assert.equal(f.log.closed, 1);
});
