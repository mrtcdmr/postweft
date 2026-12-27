// the other end of gpu.js: starts the browser, gives it the pictures through a small server that only this computer can
// reach and that only this browser knows the address of, and hands the finished picture back
const fs = require("fs"),
  http = require("http"),
  path = require("path");
const { randomUUID } = require("crypto");
const { bell, port } = require("worker_threads").workerData;
const ROOT = path.join(__dirname, "../.."),
  KEY = `/${randomUUID()}/`;
const TYPES = { ".js": "text/javascript", ".json": "application/json", ".glsl": "text/plain", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".glb": "model/gltf-binary", ".wasm": "application/wasm" };
const home = (name) => {
  const f = require.resolve(name, { paths: [ROOT] });
  return f.slice(0, f.lastIndexOf(`${path.sep}${name}${path.sep}`) + name.length + 1);
};
const PLACES = {
  kit: () => path.join(__dirname, "web"),
  film: () => path.join(ROOT, "picture"),
  assets: () => path.join(ROOT, "assets"),
  three: () => home("three"),
  "gl-transitions": () => home("gl-transitions"),
};
const PAGE = `<!doctype html><script type="importmap">{ "imports": { "three": "./three/build/three.module.js", "three/addons/": "./three/examples/jsm/" } }</script>
<script type="module" src="kit/page.js"></script>`;
let job = null,
  back = null, // the finished picture, filled as it arrives
  page = null,
  browser = null;
const server = http.createServer((q, r) => {
  const say = (code, type, body) => r.writeHead(code, { "content-type": type }).end(body);
  if (!q.url.startsWith(KEY)) return say(404, "text/plain", "");
  const [place, ...rest] = decodeURIComponent(q.url.slice(KEY.length).split("?")[0]).split("/");
  if (!place) return say(200, "text/html", PAGE);
  if (place === "in") return say(200, "application/octet-stream", new Uint8Array(job.given[+rest[0]]));
  if (place === "out") {
    let n = 0;
    q.on("data", (d) => {
      back.set(d, n);
      n += d.length;
    });
    return q.on("end", () => say(200, "text/plain", ""));
  }
  try {
    const box = PLACES[place](),
      f = path.join(box, ...rest);
    if (!f.startsWith(box + path.sep)) throw 0;
    say(200, TYPES[path.extname(f)] || "application/octet-stream", fs.readFileSync(f));
  } catch {
    say(404, "text/plain", "");
  }
});
async function open() {
  let play;
  try {
    play = require(require.resolve("playwright", { paths: [ROOT] }));
  } catch {
    throw new Error("transitions and 3D need a browser: run python3 make.py add transitions (or: three)");
  }
  // the processor draws the same picture on every computer; FILM_GPU=1 takes the graphics card, which is quicker.
  // FILM_BROWSER=/usr/bin/chromium takes that browser instead of the one that came with Playwright
  const soft = process.env.FILM_GPU === "1" ? [] : ["--use-angle=swiftshader"],
    args = [...soft, "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
  try {
    browser = await play.chromium.launch({ args, executablePath: process.env.FILM_BROWSER || undefined });
  } catch (e) {
    browser = await play.chromium.launch({ args, channel: "chrome" }).catch(() => {
      throw new Error(/Executable doesn't exist/.test(e.message) ? "there is no browser yet: npx playwright install chromium" : e.message);
    });
  }
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const p = await browser.newPage(),
    wrong = [];
  p.on("pageerror", (e) => wrong.push(e.message));
  await p.goto(`http://127.0.0.1:${server.address().port}${KEY}`);
  await p.waitForFunction(() => window.work, null, { timeout: 20000 }).catch(() => {
    throw new Error(wrong[0] || "the page for transitions and 3D did not load");
  });
  return p;
}
port.on("message", async (next) => {
  let px, area, error;
  try {
    if (next.kind === "close") await browser?.close();
    else {
      page ||= await open();
      job = next;
      back = new Uint8Array(next.w * next.h * 4);
      const { given, ...rest } = next;
      area = await page.evaluate((j) => window.work(j), rest); // [x, y, w, h]: a thing with depth fills only a part
      px = back.buffer;
    }
  } catch (e) {
    error = String(e.message || e).replace(/^page\.evaluate: (Error: )?/, "").replace(/\n\s+at [\s\S]*$/, "");
  }
  port.postMessage({ px, area, error }, px ? [px] : []);
  Atomics.store(bell, 0, 1);
  Atomics.notify(bell, 0);
});
