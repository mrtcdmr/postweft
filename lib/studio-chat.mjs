// Visual chat preview for Studio: renders a labelled contact sheet (or one frame) as an MCP text + image result.
// Read-only: uses studio.dispatch("state") and studio.dispatch("preview") only, offline, never renders the full project.
import { randomUUID } from "node:crypto";

const MAX_FRAMES = 12;
const TIMEOUT_MS = 45_000;
const SIZES = { starter: [1080, 1920], carousel: [1080, 1350] };
const esc = value => String(value).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fail = message => { throw new Error(message); };

function plan(state, { slide, time }) {
  const { kind, settings } = state;
  if (!SIZES[kind]) fail(`Chat preview does not support the "${kind}" template.`);
  if (slide != null && time != null) fail("Choose either slide or time, not both.");
  if (kind === "carousel") {
    if (time != null) fail("Carousel previews use slide numbers, not time.");
    const total = 1 + settings.data.tips.length + Number(settings.closing);
    const label = i => i === 0 ? "Cover" : i === total - 1 && settings.closing ? "Closing" : `Tip ${i}`;
    const frames = Array.from({ length: total }, (_, i) => ({ at: i, label: `${i + 1}. ${label(i)}` }));
    return { frames, total };
  }
  const { starts, end, duration } = settings.timing;
  const frames = [
    { at: 0.6, label: "1. Hook" },
    ...starts.map((s, i) => ({ at: s + 0.9, label: `${i + 2}. Point ${i + 1}` })),
    { at: Math.min(end + 0.8, duration), label: `${starts.length + 2}. Closing` },
  ].map(f => ({ ...f, label: `${f.label} · ${f.at.toFixed(1)}s` }));
  return { frames, total: frames.length, duration };
}

function select(shape, { slide, time }) {
  if (slide != null) {
    const n = slide;
    if (!Number.isInteger(n) || n < 1 || n > shape.frames.length) fail(`slide must be a whole number from 1 to ${shape.frames.length}.`);
    return [shape.frames[n - 1]];
  }
  if (time != null) {
    const t = time;
    if (!Number.isFinite(t) || t < 0 || t > shape.duration) fail(`time must be between 0 and ${shape.duration} seconds.`);
    return [{ at: t, label: `${t.toFixed(1)}s` }];
  }
  return shape.frames.slice(0, MAX_FRAMES);
}

function sheetHtml(shots, cols, cell) {
  const cards = shots.map(s => `<figure><img src="data:image/jpeg;base64,${s.data}" width="${cell}"><figcaption>${esc(s.label)}</figcaption></figure>`).join("");
  return `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:16px;background:#14161a;font:600 14px system-ui,sans-serif;color:#eceff4;width:${cols * (cell + 16) + 16}px;box-sizing:border-box}
    main{display:grid;grid-template-columns:repeat(${cols},${cell}px);gap:16px}
    figure{margin:0;background:#1f232a;border-radius:10px;overflow:hidden;box-shadow:0 2px 8px #0008}
    img{display:block}figcaption{padding:8px 10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  </style><main>${cards}</main>`;
}

export async function chatPreview(studio, { slide, time } = {}, deps = {}) {
  const state = await studio.dispatch("state");
  const shape = plan(state, { slide, time });
  const frames = select(shape, { slide, time });
  const [width, height] = SIZES[state.kind];
  const single = frames.length === 1;
  const scale = single ? 0.5 : 0.3;
  const { html } = await studio.dispatch("preview", { settings: state.settings, version: state.version, channel: `chat-${randomUUID()}` });

  const chromium = deps.chromium ?? (await import("playwright").catch(() => fail("Chat preview needs Playwright (npm install).")).then(m => m.chromium));
  let browser;
  let timer, expired = false;
  const work = (async () => {
    browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
    if (expired) return browser.close();
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, offline: true, serviceWorkers: "block" });
    await context.route("**/*", route => /^(data|about|blob):/.test(route.request().url()) ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => window.ready);
    const shots = [];
    for (const f of frames) {
      await page.evaluate(async t => { await window.render(t); await document.fonts?.ready; }, f.at);
      const buf = await page.screenshot({ type: "jpeg", quality: single ? 82 : 68 });
      shots.push({ label: f.label, data: buf.toString("base64") });
    }
    if (errors.length) fail(`The template raised an error: ${errors[0]}`);
    if (single) return shots[0].data;
    const cols = Math.ceil(shots.length / Math.ceil(shots.length / 4));
    const cell = Math.round(width * scale);
    const sheetContext = await browser.newContext({ viewport: { width: cols * (cell + 16) + 16, height: 400 }, deviceScaleFactor: 1, offline: true, serviceWorkers: "block" });
    const sheet = await sheetContext.newPage();
    await sheet.setContent(sheetHtml(shots, cols, cell), { waitUntil: "load" });
    return (await sheet.screenshot({ type: "jpeg", quality: 78, fullPage: true })).toString("base64");
  })();
  try {
    const data = await Promise.race([work, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Chat preview timed out.")), TIMEOUT_MS); })]);
    const what = single ? `frame "${frames[0].label}"` : `${frames.length} of ${shape.total} ${state.kind === "carousel" ? "slides" : "scenes"}`;
    return {
      content: [
        { type: "text", text: `Studio preview (${state.kind}, ${state.label}): ${what}. Rendered offline from the current draft; nothing was saved, paid for or queued.` },
        { type: "image", mimeType: "image/jpeg", data },
      ],
    };
  } finally {
    clearTimeout(timer);
    expired = true;
    await browser?.close().catch(() => {});
  }
}
