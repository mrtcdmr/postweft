// the film in the browser while it is being made: python3 make.py preview. Small frames are drawn in the background, one for
// every half second first, then all of them from where you are watching. What is saved in the film's files shows up by itself.
// The argument is JSON from make.py: { versions: [{ name, work, env }], host, port, python, jobs }
const fs = require("fs"),
  http = require("http"),
  os = require("os"),
  path = require("path");
const { fork, spawn } = require("child_process");
const { randomBytes } = require("crypto");
const { versions, host, port, python, jobs } = JSON.parse(process.argv[2]);
const ROOT = path.join(__dirname, "../.."),
  KEY = `/${randomBytes(18).toString("base64url")}/`;
let now = versions[0], // the version that is shown
  gen = 0, // every change of the film's files starts a new generation of frames
  film = null, // what draw.js says about it: seconds, rate, W, H, marks, lines
  error = "",
  workers = [],
  frames = new Map(), // number → JPEG
  head = 0, // where the viewer is
  quiet = Date.now(); // since when nobody watches
const urgent = [], // [{ i, done }] what somebody waits for
  viewers = new Set(),
  notes = new Set();
const work = () => path.join(ROOT, "build", now.work);
const date = (f) => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs || 0;
const files = (dir, end) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).filter((f) => end.test(f)).map((f) => path.join(dir, f)) : []);
const say = (event, data) => viewers.forEach((r) => r.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));

const sound = () => {
  const f = path.join(work(), "mix.wav"),
    made = date(f);
  return made && { made: Math.round(made), old: files(path.join(ROOT, "sound"), /\.py$/).some((q) => date(q) > made) || date(path.join(work(), "cues.json")) > made };
};
const state = () => ({ gen, name: now.name, names: versions.map((v) => v.name), film, error, notes: [...notes], sound: sound(), have: [...frames].filter(([, p]) => p).map(([i]) => i) });

function stop() {
  for (const w of workers) w.child.kill();
  workers = [];
}
function next() {
  while (urgent.length) {
    const q = urgent.shift();
    if (q.full !== undefined || !frames.has(q.i)) return q;
    q.done(frames.get(q.i));
  }
  if (!viewers.size) return;
  const total = Math.ceil(film.seconds * film.rate),
    busy = new Set(workers.map((w) => w.job?.i));
  for (const step of [Math.round(film.rate / 2), 1])
    for (let n = 0; n < total; n++) {
      const i = (head + n) % total;
      if (i % step === 0 && !frames.has(i) && !busy.has(i)) return { i };
    }
}
function feed() {
  for (const w of workers) {
    if (!w.ready || w.job) continue;
    w.job = next();
    if (!w.job) return;
    w.child.send({ t: w.job.full ?? w.job.i / film.rate, full: w.job.full !== undefined });
  }
}
const fail = (text) => {
  error = text.replace(/\n\s+at [^\n]*(node:|node_modules)[^\n]*|\nNode\.js v[^\n]*/g, "").trim(); // only the lines of the film
  say("state", state());
};
function start() {
  const mine = gen,
    child = fork(path.join(__dirname, "draw.js"), [], { cwd: ROOT, env: { ...process.env, ...now.env }, serialization: "advanced", stdio: ["ignore", "ignore", "pipe", "ipc"] }),
    w = { child, ready: false, job: null };
  let err = "";
  try {
    os.setPriority(child.pid, 10); // the computer stays usable
  } catch {}
  workers.push(w);
  child.stderr.on("data", (d) => {
    err = (err + d).slice(-4000);
    if (w.ready && mine === gen && String(d).includes("<<") && !notes.has(String(d).trim()) && notes.size < 9) {
      notes.add(String(d).trim());
      say("state", state());
    }
  });
  child.on("message", (m) => {
    if (mine !== gen) return;
    if (m.film) {
      film = m.film;
      w.ready = true;
      if (workers.length === 1) while (workers.length < jobs) start(); // it loads: now the others
      say("state", state());
      return feed();
    }
    const job = w.job;
    w.job = null;
    if (m.error) {
      job?.done?.(null);
      if (!error) fail(m.error);
      if (job.full === undefined) frames.set(job.i, null); // do not try the same frame again and again
    } else if (job.full !== undefined) job.done(m.picture);
    else {
      frames.set(job.i, m.picture);
      job.done?.(m.picture);
      say("have", { gen, i: job.i });
    }
    feed();
  });
  child.on("exit", (code) => {
    if (mine !== gen || !workers.includes(w)) return;
    workers = workers.filter((q) => q !== w);
    w.job?.done?.(null);
    if (!w.ready) error || fail(err || `the film cannot be loaded (${code})`);
    else if (!workers.length) setTimeout(() => mine === gen && !workers.length && start(), 1000);
  });
}
function reload(timing) {
  gen++;
  stop();
  frames = new Map();
  error = "";
  notes.clear();
  for (const q of urgent.splice(0)) q.done?.(null);
  if (!timing) return start();
  // marks or words may have moved
  const mine = gen,
    p = spawn(python, ["-B", path.join(ROOT, "timing.py")], { cwd: ROOT, env: { ...process.env, ...now.env }, stdio: ["ignore", "ignore", "pipe"] });
  let err = "";
  p.stderr.on("data", (d) => (err += d));
  p.on("close", (code) => mine === gen && (code ? fail(err) : start()));
}
// what has been saved: looking every 0.6 seconds is cheap and works on every disk
const watch = () => {
  const list = [path.join(ROOT, "film.json")];
  for (const [dir, end] of Object.entries({ picture: /\.(js|json|glsl)$/, assets: /./, script: /\.json$/, narration: /\.json$/ })) list.push(...files(path.join(ROOT, dir), end));
  return new Map(list.map((f) => [f, date(f)]));
};
let seen = watch(),
  heard = "";
setInterval(() => {
  const is = watch(),
    changed = [...is].filter(([f, d]) => seen.get(f) !== d).concat([...seen].filter(([f]) => !is.has(f)));
  seen = is;
  if (changed.length) {
    console.log(`changed: ${changed.map(([f]) => path.relative(ROOT, f)).slice(0, 4).join(", ")}`);
    reload(changed.some(([f]) => !f.startsWith(path.join(ROOT, "picture"))));
  }
  const s = JSON.stringify(sound());
  if (s !== heard) say("state", state());
  heard = s;
  if (viewers.size) quiet = Date.now();
  else if (workers.length && Date.now() - quiet > 60000 && !workers.some((w) => w.job)) stop(); // nobody watches
}, 600);

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8" };
http
  .createServer((q, r) => {
    const head_ = { "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "cache-control": "no-store", "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:" };
    const end = (code, type, body, more) => r.writeHead(code, { ...head_, "content-type": type, ...more }).end(body);
    if (!q.url.startsWith(KEY)) return end(404, "text/plain", "");
    const [what, a = "", b = ""] = q.url.slice(KEY.length).split("?")[0].split("/");
    if (q.method === "POST") {
      let body = "";
      q.on("data", (d) => (body = (body + d).slice(0, 200)));
      return q.on("end", () => {
        if (what === "head" && +body >= 0) head = Math.floor(+body);
        const v = what === "version" && versions.find((k) => k.name === body);
        if (v && v !== now) {
          now = v;
          film = null;
          reload(true);
        }
        end(204, "text/plain", "");
      });
    }
    if (what === "" || what === "page.js") {
      const f = what || "page.html";
      return end(200, TYPES[path.extname(f)], fs.readFileSync(path.join(__dirname, f)));
    }
    if (what === "events") {
      r.writeHead(200, { ...head_, "content-type": "text/event-stream" });
      viewers.add(r);
      q.on("close", () => viewers.delete(r));
      r.write(`event: state\ndata: ${JSON.stringify(state())}\n\n`);
      if (!workers.length && !error) start();
      return feed();
    }
    const wait = (job) => {
      if (!film || error) return end(503, "text/plain", error);
      job.done = (jpg) => (jpg ? end(200, job.full === undefined ? "image/jpeg" : "image/png", jpg, job.full === undefined ? { "cache-control": "private, max-age=86400, immutable" } : {}) : end(503, "text/plain", error));
      urgent.unshift(job);
      if (!workers.length) start();
      feed();
    };
    if (what === "f" && +a === gen && /^\d+$/.test(b)) return frames.get(+b) ? end(200, "image/jpeg", frames.get(+b), { "cache-control": "private, max-age=86400, immutable" }) : wait({ i: +b });
    if (what === "full" && film && +a >= 0 && +a <= film.seconds) return wait({ i: -1, full: +a }); // one frame as it will be, in full size
    if (what === "sound" && sound()) {
      const f = path.join(work(), "mix.wav"),
        size = fs.statSync(f).size,
        m = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range || ""), // players jump by asking for parts
        from = m ? (m[1] ? +m[1] : size - m[2]) : 0,
        to = m && m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
      if (!(from <= to)) return end(416, "text/plain", "", { "content-range": `bytes */${size}` });
      r.writeHead(m ? 206 : 200, { ...head_, "content-type": "audio/wav", "accept-ranges": "bytes", "content-length": to - from + 1, ...(m && { "content-range": `bytes ${from}-${to}/${size}` }) });
      return fs.createReadStream(f, { start: from, end: to }).on("error", () => r.destroy()).pipe(r);
    }
    end(404, "text/plain", "");
  })
  .listen(port, host, function () {
    console.log(`http://${host.includes(":") ? `[${host}]` : host}:${this.address().port}${KEY}`);
    if (!/^(127\.|::1$|localhost$)/.test(host)) console.log("everybody in this network who has this address can see the film");
    console.log("it follows every file you save; Ctrl+C ends it");
  });
for (const s of ["SIGINT", "SIGTERM"])
  process.on(s, () => {
    stop();
    process.exit(0);
  });
process.on("exit", stop);
