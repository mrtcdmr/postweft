// Renders a video template with headless Chromium (transparent PNG frames when BACKGROUND_VIDEO is set).
// A template folder holds video.html + timeline.mjs. The page must define window.render(t) (draws the frame at t seconds,
// a pure function of t) and window.ready (a promise that resolves when images/fonts are loaded).
//   node video/capture.mjs <video-dir> all                 -> <video-dir>/frames/0000.jpg ... (30 fps, length = DURATION)
//   node video/capture.mjs <video-dir> range <start> [end] -> re-renders frames between startSec and endSec only
//   node video/capture.mjs <video-dir> stills 0.5 2 4.2    -> <video-dir>/stills/ (quick previews)
//   node video/capture.mjs <video-dir> sheet [cols] [t...] -> <video-dir>/sheet.jpg (single-image contact sheet)
//   node video/capture.mjs <post-dir> slides               -> <post-dir>-slides/01.jpg ... (image / carousel templates:
//        timeline.mjs exports SLIDES = number of slides, and window.render(i) draws slide i)
// Files are served from the video folder; /_lib/ maps to this repo's video/lib (common.css, common.js).
import { createServer } from "node:http";
import { readFileSync, readdirSync, mkdirSync, existsSync, rmSync, statSync } from "node:fs";
import { extname, join, resolve, dirname, sep } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { resolveBackgroundVideo, resolveCaptionStyle, resolveCaptionTop, resolveVideoDimensions, buildCaptionCss } from "../lib/video.mjs";

const LIB = join(dirname(fileURLToPath(import.meta.url)), "lib");
const [dirArg, mode = "all", ...times] = process.argv.slice(2);
if (!dirArg) { console.error("usage: node video/capture.mjs <dir> all|range <startSec> [endSec]|stills [t ...]|sheet [cols] [t ...]|slides"); process.exit(1); }
const VDIR = resolve(dirArg);
const TL = await import(pathToFileURL(join(VDIR, "timeline.mjs")).href);
const { width: W, height: H } = resolveVideoDimensions(TL);
const FPS = TL.FPS || 30;
const transparent = (mode === "all" || mode === "range") && Boolean(resolveBackgroundVideo(TL, VDIR));
const extension = transparent ? "png" : "jpg";
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".json": "application/json" };

const server = createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  const [root, rel] = url.startsWith("/_lib/") ? [LIB, url.slice(6)] : [VDIR, url];
  const p = join(root, rel);
  if (!p.startsWith(root + sep) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[extname(p).toLowerCase()] ?? "application/octet-stream" });
  res.end(readFileSync(p));
}).listen(0, "127.0.0.1");

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/video.html`);
await page.evaluate(() => window.ready);
await page.evaluate(() => document.fonts.ready);
if (errors.length) { console.error("PAGE ERROR:", errors.join(" | ")); process.exit(1); }
if (transparent) {
  await page.addStyleTag({ content: `
    html, body, #stage { background: transparent !important; }
    .scene.dots, .scene.paper { background-color: transparent !important; }
  ` });
}

// Word-by-word captions: if captions.json exists (written by captions.mjs) the spoken word is highlighted on every frame.
const CAP = join(VDIR, "captions.json");
if (existsSync(CAP)) {
  const capData = JSON.parse(readFileSync(CAP, "utf8"));
  const capStyle = resolveCaptionStyle(TL, capData);
  const capCss = buildCaptionCss(resolveCaptionTop(TL, capData, H), capStyle, { width: W });
  await page.evaluate(({ A, css, style }) => {
    const st = document.createElement("style");
    st.textContent = css;
    document.head.appendChild(st);
    const cap = document.createElement("div"); cap.id = "sa-cap";
    (document.getElementById("stage") || document.body).appendChild(cap);
    const K = A.words, orig = window.render;
    const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
    const outB = (u, s = 1.85) => 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2);
    const ss = (a, b, x) => { const u = clamp((x - a) / Math.max(1e-6, b - a)); return u * u * (3 - 2 * u); };
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
    window.render = async (t) => {
      await orig(t);
      let html = "";
      if (A.end == null || t < A.end) {
        if (style === "kinetic") {
          const i = K.findIndex((x, n) => t >= x.a - 0.08 && t < (K[n + 1]?.s === x.s ? K[n + 1].a + 0.01 : x.b + 0.35));
          const active = i >= 0 ? K[i] : K.find((x) => {
            const line = K.filter((y) => y.s === x.s);
            return t >= line[0].a - 0.08 && t < line[line.length - 1].b + 0.32;
          });
          if (active) {
            const line = K.filter((x) => x.s === active.s);
            const endAt = line[line.length - 1].b + 0.14;
            const out = 1 - ss(endAt, endAt + 0.18, t);
            if (out > 0.005) {
              html = line.map((x) => {
                const u = (t - (x.a - 0.06)) / 0.22;
                if (u <= 0) return `<span class="k" style="opacity:0">${esc(x.w)}</span>`;
                const e = outB(clamp(u));
                const op = (clamp(u * 3.2) * out).toFixed(3);
                const dy = ((1 - e) * 24).toFixed(1);
                const sc = (0.84 + 0.16 * e).toFixed(3);
                const isCur = t >= x.a - 0.04 && t <= x.b + 0.04;
                const cls = `k${x.hl ? " hl" : ""}${isCur ? " on" : ""}`;
                return `<span class="${cls}" style="opacity:${op};transform:translateY(${dy}px) scale(${sc})">${esc(x.w)}</span>`;
              }).join(" ");
            }
          }
        } else {
          const i = K.findIndex((x, n) => t >= x.a - 0.05 && t < (K[n + 1]?.s === x.s ? K[n + 1].a : x.b + 0.35));
          if (i >= 0) {
            const line = K.filter((x) => x.s === K[i].s), j = line.indexOf(K[i]), b = Math.floor(j / 3) * 3;
            html = line.slice(b, b + 3).map((x, k) => `<span class="k${b + k === j ? " on" : ""}">${esc(x.w.replace(/[.,;:!?…]+$/, ""))}</span>`).join(" ");
          }
        }
      }
      if (cap.innerHTML !== html) cap.innerHTML = html;
    };
  }, { A: capData, css: capCss, style: capStyle });
}

const shot = async (t, path) => {
  await page.evaluate((t) => window.render(t), t);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot(transparent ? { path, type: "png", omitBackground: true } : { path, type: "jpeg", quality: 94 });
};
const framePath = (i) => join(VDIR, "frames", `${String(i).padStart(4, "0")}.${extension}`);
if (mode === "slides") {
  if (!TL.SLIDES) { console.error("timeline.mjs must export SLIDES (number of slides)"); process.exit(1); }
  const out = VDIR + "-slides";
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (let i = 0; i < TL.SLIDES; i++) await shot(i, join(out, `${String(i + 1).padStart(2, "0")}.jpg`));
  console.log(`${TL.SLIDES} slide(s) in ${out}`);
} else if (mode === "stills") {
  mkdirSync(join(VDIR, "stills"), { recursive: true });
  for (const t of times) await shot(Number(t), join(VDIR, "stills", `t${Number(t).toFixed(2)}.jpg`));
} else if (mode === "sheet") {
  const firstInt = times.length > 1 && /^\d+$/.test(times[0]) && Number(times[0]) >= 1 && Number(times[0]) <= 8;
  const cols = firstInt ? Number(times[0]) : 4;
  const rawTs = (firstInt ? times.slice(1) : times).map(Number).filter(Number.isFinite);
  const sampleTs = rawTs.length ? rawTs : Array.from({ length: 12 }, (_, k) => +((TL.DURATION * (k + 0.5)) / 12).toFixed(2));
  const shots = [];
  for (const t of sampleTs) {
    await page.evaluate((sec) => window.render(sec), t);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const buf = await page.screenshot({ type: "jpeg", quality: 88 });
    shots.push({ t, dataUrl: "data:image/jpeg;base64," + buf.toString("base64") });
  }
  const cellW = Math.round(W * 0.3), cellH = Math.round(H * 0.3);
  const rows = Math.ceil(shots.length / cols);
  const sheetPage = await browser.newPage({ viewport: { width: cellW * cols, height: cellH * rows }, deviceScaleFactor: 1 });
  await sheetPage.setContent(`<!doctype html><style>body{margin:0;background:#0c1116;display:grid;grid-template-columns:repeat(${cols},${cellW}px);font-family:monospace}.c{position:relative;width:${cellW}px;height:${cellH}px;overflow:hidden;box-sizing:border-box;border:1px solid #223}.c img{width:100%;height:100%;display:block}.b{position:absolute;top:8px;left:8px;background:rgba(10,14,18,.82);color:#f4c542;padding:3px 8px;border-radius:6px;font-size:14px;font-weight:700}</style>`
    + shots.map((s) => `<div class="c"><img src="${s.dataUrl}"><span class="b">${s.t.toFixed(2)}s</span></div>`).join(""));
  const out = join(VDIR, "sheet.jpg");
  await sheetPage.screenshot({ path: out, type: "jpeg", quality: 92 });
  await sheetPage.close();
  console.log(`sheet: ${shots.length} frames -> ${out}`);
} else if (mode === "range") {
  mkdirSync(join(VDIR, "frames"), { recursive: true });
  const n = Math.round(TL.DURATION * FPS);
  for (const f of readdirSync(join(VDIR, "frames"))) {
    const m = f.match(/^(\d+)\.(jpg|png)$/);
    if (m && m[2] === extension && Number(m[1]) >= n) rmSync(join(VDIR, "frames", f), { force: true });
  }
  const hasFrame0 = existsSync(framePath(0));
  const rawStart = Number(times[0]);
  let a = Number.isFinite(rawStart) ? Math.max(0, Math.floor(rawStart * FPS)) : 0;
  if (a > 0 && !hasFrame0) a = 0;
  const rawEnd = times[1] != null ? Number(times[1]) : null;
  const b = rawEnd != null && Number.isFinite(rawEnd) ? Math.min(n - 1, Math.ceil(rawEnd * FPS)) : n - 1;
  for (let i = a; i <= b; i++) {
    await shot(i / FPS, framePath(i));
    if (process.stdout.isTTY && (i - a) % 30 === 0) process.stdout.write(`\rframe ${i}/${n}`);
  }
  if (process.stdout.isTTY) process.stdout.write("\n");
} else {
  rmSync(join(VDIR, "frames"), { recursive: true, force: true });
  mkdirSync(join(VDIR, "frames"), { recursive: true });
  const n = Math.round(TL.DURATION * FPS);
  for (let i = 0; i < n; i++) {
    await shot(i / FPS, framePath(i));
    if (process.stdout.isTTY && i % 30 === 0) process.stdout.write(`\rframe ${i}/${n}`);
  }
  if (process.stdout.isTTY) process.stdout.write("\n");
}
if (errors.length) { console.error("PAGE ERROR:", errors.join(" | ")); process.exit(1); }
console.log("captured", mode);
await browser.close();
server.close();
