// A private, mobile-friendly review link for posts and films. Only an explicit POST approves one exact platform revision.
//   node bin/review.mjs NAME [host] [port]                                  open the page
//   node bin/review.mjs NAME --film out/x-draft.mp4 [--cover x.jpg] [--title T] [--found review.md]
//       put a film on it. The page is the user's last look, so the list of what you found and fixed yourself comes first
//   node bin/review.mjs NAME --notes                                        what the user wrote, with the second of the film
//   node bin/review.mjs NAME --done n3 "The tail keeps its length"          answer a note
import { createServer } from "node:http";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { dirname, extname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";
import { addNote, answerNote, approveReview, assets, films, formatCutSpec, inOrder, mediaTypes, noteSpot, noteTime, reviews, saveCuts, stageFilm } from "../lib/review.mjs";
import { loadWords } from "../lib/quick-edit.mjs";
import { config } from "../lib/config.mjs";
import { readQueue } from "../lib/queue.mjs";
import { xPublishCostUsd } from "../lib/x-text.mjs";

const { values: opt, positionals: [name, ...rest] } = parseArgs({ allowPositionals: true, options: {
  film: { type: "string" }, cover: { type: "string" }, title: { type: "string" }, found: { type: "string" },
  transcript: { type: "string" }, notes: { type: "boolean" }, cuts: { type: "boolean" }, done: { type: "string" } } });
if (opt.film || opt.notes || opt.cuts || opt.done) {
  try {
    if (opt.film) {
      const video = resolve(opt.film), list = opt.found || join(dirname(video), "../review.md");
      const words = opt.transcript ? loadWords(resolve(opt.transcript)) : undefined;
      const { film, fixed } = await stageFilm(name, { video, cover: opt.cover && resolve(opt.cover), title: opt.title, found: existsSync(list) ? readFileSync(list, "utf8") : "", words });
      console.log(`${film}: ready for the last look, ${fixed.length} thing(s) found and fixed before${words?.length ? `, ${words.length} words loaded` : ""}`);
    }
    if (opt.done) await answerNote(name, opt.done, rest.join(" "));
    if (opt.notes) for (const f of films(name)) {
      console.log(f.film);
      for (const n of inOrder(f.notes)) {
        const spot = noteSpot(n.spot);
        console.log(`  ${n.id.padEnd(4)} ${noteTime(n.at).padStart(7)}${spot ? ` ${spot}` : ""}  ${n.text.replace(/\s+/g, " ")}${n.done ? `  → ${n.done}` : ""}`);
      }
    }
    if (opt.cuts) for (const f of films(name)) {
      const spec = formatCutSpec(f.cuts);
      console.log(`${f.film}: ${spec ? `--cut ${spec}` : "(no cuts)"}`);
    }
    process.exit(0);
  } catch (e) { console.error(e.message); process.exit(1); }
}
const [host = "127.0.0.1", port = "0"] = rest;
const posts = () => { try { return reviews(name); } catch (e) { if (e.code === "ENOENT") return []; throw e; } };
if (!posts().length && !films(name).length) throw new Error("Create a post with queue-add --review NAME or add a film with --film FILE first.");
const root = "/" + randomBytes(24).toString("base64url") + "/";
const esc = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The only script of the page: tracks the second of the film for notes, lets the reviewer pin a frame spot (x, y), and strike through words to preview/save cuts.
const SCRIPT = `for (const film of document.querySelectorAll("[data-film]")) {
  const video = film.querySelector("video"), at = film.querySelector("[name=at]"), text = film.querySelector("[name=text]");
  const xIn = film.querySelector("[name=x]"), yIn = film.querySelector("[name=y]"), pin = film.querySelector(".pin");
  const pinBtn = film.querySelector(".pin-btn"), pinInfo = film.querySelector(".pin-info");
  let hold = false, pinning = false;
  text.addEventListener("focus", () => { hold = true; });
  text.addEventListener("blur", () => { hold = text.value !== ""; });
  if (pinBtn) pinBtn.addEventListener("click", () => {
    pinning = !pinning;
    pinBtn.classList.toggle("on", pinning);
    if (!pinning && xIn && yIn && !text.value) { xIn.value = ""; yIn.value = ""; if (pin) pin.hidden = true; if (pinInfo) pinInfo.textContent = ""; }
  });
  video.addEventListener("click", (ev) => {
    if (!pinning && !ev.shiftKey) return;
    ev.preventDefault(); video.pause();
    const r = video.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (ev.clientX - r.left) / Math.max(1, r.width)));
    const ny = Math.max(0, Math.min(1, (ev.clientY - r.top) / Math.max(1, r.height)));
    if (xIn) xIn.value = nx.toFixed(3);
    if (yIn) yIn.value = ny.toFixed(3);
    if (pin) { pin.style.left = (nx * 100).toFixed(1) + "%"; pin.style.top = (ny * 100).toFixed(1) + "%"; pin.hidden = false; }
    if (pinInfo) pinInfo.textContent = "(" + Math.round(nx * 100) + "%, " + Math.round(ny * 100) + "%)";
    at.value = video.currentTime.toFixed(1); hold = true; pinning = false;
    if (pinBtn) pinBtn.classList.remove("on");
    text.focus();
  });
  const words = [...film.querySelectorAll(".word")], cutInput = film.querySelector("[name=cuts]");
  const getCuts = () => {
    const raw = words.filter(w => w.classList.contains("cut")).map(w => [Number(w.dataset.a), Number(w.dataset.b)]).sort((x, y) => x[0] - y[0]);
    const out = [];
    for (const r of raw) { const p = out[out.length - 1]; if (p && r[0] <= p[1] + 0.08) p[1] = Math.max(p[1], r[1]); else out.push([...r]); }
    return out;
  };
  const syncCuts = () => { if (cutInput) cutInput.value = getCuts().map(r => r[0].toFixed(2) + "-" + r[1].toFixed(2)).join(","); };
  for (const w of words) w.addEventListener("click", () => { w.classList.toggle("cut"); syncCuts(); });
  for (const e of ["timeupdate", "seeked"]) video.addEventListener(e, () => {
    if (!hold) at.value = video.currentTime.toFixed(1);
    if (!video.paused && words.length) {
      const t = video.currentTime;
      for (const [a, b] of getCuts()) if (t >= a && t < b - 0.03) { video.currentTime = b; break; }
    }
  });
  syncCuts();
}`;
const SCRIPT_HASH = createHash("sha256").update(SCRIPT).digest("base64");

function filmCard(f, label, last) {
  const time = at => esc(label(noteTime(at), at == null ? "" : `${at.toFixed(1).replace(".", ",")} sn`));
  const start = last.film === f.film ? Number(last.at) || 0 : 0;
  const notes = inOrder(f.notes).map(n => {
    const spot = noteSpot(n.spot);
    return `<li><b>${time(n.at)}</b>${spot ? ` <span class="spot">${esc(spot)}</span>` : ""} ${esc(n.text)}${n.done ? `<br><i>✓ ${esc(n.done)}</i>` : ""}</li>`;
  }).join("");
  const fixed = f.fixed.map(x => `<li>${x.at == null ? "" : `<b>${time(x.at)}</b> `}${esc(x.problem)}<br><i>✓ ${esc(x.fix)}</i></li>`).join("");
  const inCut = (a, b) => (f.cuts || []).some(c => (a + b) / 2 >= c.start - 0.02 && (a + b) / 2 <= c.end + 0.02);
  const transcript = f.words?.length
    ? `<section class="transcript"><h3>${label("Cut by clicking words", "Kelimeye tıklayarak kes")}</h3>
        <div class="words">${f.words.map(w => `<button type="button" class="word${inCut(w.a, w.b) ? " cut" : ""}" data-a="${w.a}" data-b="${w.b}">${esc(w.w)}</button>`).join(" ")}</div>
        <form method="post" action="cut/${f.revision}"><input type="hidden" name="cuts" value="${esc(formatCutSpec(f.cuts))}"><button>${label("Save cuts", "Kesimleri kaydet")}</button></form></section>`
    : "";
  return `<article data-film id="${esc(f.film)}"><h2>${esc(f.title)}</h2>
    <div class="stage"><video controls playsinline preload="metadata"${f.cover ? ` poster="media/${f.revision}/1"` : ""} src="media/${f.revision}/0${start ? `#t=${start}` : ""}"></video><span class="pin" hidden></span></div>
    ${f.draft ? `<p>${label("Draft: small and ten pictures a second on purpose.", "Taslak: bilerek küçük ve saniyede on kare.")}</p>` : ""}
    ${transcript}
    <form method="post" action="note/${f.revision}">
      <div class="row"><label>${label("Second", "Saniye")} <input name="at" type="number" inputmode="decimal" min="0" step="0.1" value="${start}" required></label>
      <button type="button" class="pin-btn">${label("Pin spot", "Nokta işaretle")}</button><span class="pin-info"></span></div>
      <input type="hidden" name="x" value=""><input type="hidden" name="y" value="">
      <textarea name="text" rows="3" maxlength="1000" required placeholder="${label("What do you see at this moment?", "Bu anda ne görüyorsun?")}"></textarea>
      <button>${label("Add note", "Notu ekle")}</button></form>
    ${notes ? `<h3>${label("Your notes", "Notların")}</h3><ul>${notes}</ul>` : ""}
    <details><summary>${label("Found and fixed before you saw it", "Sana göstermeden önce bulunup düzeltilenler")} (${f.fixed.length})</summary><ul>${fixed}</ul></details></article>`;
}

function page(drafts, tr, last) {
  const label = (english, turkish) => tr ? turkish : english;
  const queue = readQueue();
  const list = films(name).map(f => filmCard(f, label, last)).join("");
  const cards = drafts.map(({ item, revision, timezone }) => {
    const paths = assets(item);
    const media = paths.map((f, i) => {
      const url = `media/${revision}/${i}`;
      if (mediaTypes[extname(f)].startsWith("video/")) return `<video controls playsinline preload="metadata" src="${url}"></video>`;
      const alt = item.alt?.[(item.media || [item.image]).indexOf(f)];
      return `<img alt="${f === item.cover ? label("Cover", "Kapak") : esc(alt || label("Post image", "Gönderi görseli"))}" src="${url}">${alt ? `<p><small>${label("Alt text", "Alternatif metin")} · ${esc(alt)}</small></p>` : ""}`;
    }).join("");
    const queued = queue.find(q => q.reviewRevision === revision);
    return `<article><h2>${esc(item.platform)} <small>${esc(item.kind)}</small></h2>${media}
      ${item.title ? `<h3>${esc(item.title)}</h3>` : ""}<p>${esc(item.caption)}</p>
      <p>${esc(item.at.replace("T", " "))} · ${esc(timezone)}</p>
      ${item.trial ? `<p>Trial Reel · ${esc(item.trial)}</p>` : ""}
      ${item.topicTag ? `<p>Topic · ${esc(item.topicTag)}</p>` : ""}
      ${item.aiLabel ? `<p>${label("With the AI label", "Yapay zekâ etiketiyle")}</p>` : ""}
      ${item.platform === "x" ? `<p>${label("Estimated API charge", "Tahmini API ücreti")} · $${xPublishCostUsd(item.caption)} USD</p>` : ""}
      ${item.platform === "tiktok" ? `<p>${label("Delivery to TikTok drafts", "TikTok taslaklarına gönderilir")}</p>` : ""}
      ${queued ? `<strong>${label("Queue", "Kuyruk")} · ${esc(queued.status || "pending")} · ${esc(queued.at)}</strong>` :
        `<form method="post" action="approve/${item.platform}/${revision}"><button>${label("Approve and queue", "Onayla ve sıraya al")} · ${esc(item.platform)}</button></form>`}
      </article>`;
  }).join("");
  return `<!doctype html><html lang="${tr ? "tr" : "en"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>PostWeft · Review</title><style>*{box-sizing:border-box}body{background:#f4f3ed;color:#183b38;font:1rem/1.5 Inter,system-ui,sans-serif;max-width:44rem;margin:auto;padding:1rem}
    h1{font:2.6rem Georgia,serif}article{background:#fff;padding:1.25rem;margin:1rem 0;border-radius:1rem;overflow-wrap:anywhere}h2{text-transform:capitalize;margin-top:0}small{font-weight:400}
    video,img{display:block;max-width:100%;max-height:58vh;margin:.5rem auto}p{white-space:pre-wrap}button{background:#18534c;color:white;border:0;border-radius:.5rem;padding:.9rem 1.2rem;font:inherit;cursor:pointer}
    input,textarea{font:inherit;color:inherit;border:1px solid #a9b8b4;border-radius:.5rem;padding:.6rem}input{width:6rem}textarea{display:block;width:100%;margin:.6rem 0}
    ul{padding-left:1.1rem}li{margin:.5rem 0}i{color:#18534c}summary{cursor:pointer}[data-film] h2{text-transform:none}
    .transcript{margin:1rem 0;padding:.8rem;background:#f7f7f2;border-radius:.6rem}.words{display:flex;flex-wrap:wrap;gap:.35rem;margin:.5rem 0 .8rem}
    .word{background:#fff;color:#183b38;border:1px solid #cbd5d1;padding:.25rem .5rem;border-radius:.35rem;font-size:.95rem}.word.cut{text-decoration:line-through;opacity:.5;background:#fde8e8;border-color:#e5a5a5}
    .stage{position:relative;display:inline-block;max-width:100%}.pin{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;border:3px solid #d93829;border-radius:50%;background:rgba(217,56,41,.25);pointer-events:none}
    .row{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap}.pin-btn{background:#eef2f0;color:#183b38;padding:.45rem .8rem;font-size:.92rem}.pin-btn.on{background:#d93829;color:#fff}.spot,.pin-info{font-size:.88rem;color:#b83a2d;font-weight:600}</style>
    <main><h1>${list ? label("Review", "Önizleme") : label("Review posts", "Gönderi önizlemesi")}</h1>${config.demo ? `<p>${label("Account-free demo. Approval adds the post to the demo queue.", "Hesapsız deneme. Onayladığın gönderi deneme kuyruğuna eklenir.")}</p>` : ""}${list}${cards}</main>${list ? `<script>${SCRIPT}</script>` : ""}</html>`;
}

// A form that was sent from this very page. Requests of programs have no origin.
const own = req => !req.headers.origin || req.headers.origin === "http://" + req.headers.host || req.headers.origin === "https://" + req.headers.host;

async function form(req) {
  let text = "";
  for await (const part of req.setEncoding("utf8")) if ((text += part).length > 16384) throw Object.assign(new Error("The note is too long."), { status: 413 });
  return new URLSearchParams(text);
}

async function sendMedia(req, res, path) {
  const size = statSync(path).size;
  const range = req.headers.range;
  let start = 0, end = size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      end = match[1] && match[2] ? Math.min(end, Number(match[2])) : end;
    } else start = size;
    if (start > end) { res.writeHead(416, { "Content-Range": `bytes */${size}` }); return res.end(); }
    res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
  }
  res.writeHead(range ? 206 : 200, { "Accept-Ranges": "bytes", "Content-Length": end - start + 1, "Content-Type": mediaTypes[extname(path)] });
  if (req.method === "HEAD" || !size) return res.end();
  await pipeline(createReadStream(path, { start, end }), res);
}

const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "same-origin"); // with "no-referrer" browsers send the origin "null" and no button works
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'sha256-${SCRIPT_HASH}'; style-src 'unsafe-inline'; media-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`);
  try {
    const { pathname, searchParams } = new URL(req.url, "http://localhost");
    if (pathname.startsWith(root)) {
      const route = pathname.slice(root.length);
      const drafts = posts();
      if (req.method === "GET" && !route) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.end(page(drafts, /^tr\b/i.test(req.headers["accept-language"] || ""), Object.fromEntries(searchParams)));
      }
      const [action, key, value, ...rest] = route.split("/");
      if (!rest.length && action === "approve" && req.method === "POST") {
        if (!own(req)) { res.writeHead(403); return res.end(); }
        await approveReview(name, key, value);
        res.writeHead(303, { Location: root }); return res.end();
      }
      if (value === undefined && action === "note" && req.method === "POST") {
        if (!own(req)) { res.writeHead(403); return res.end(); }
        const sent = await form(req), { film, note } = await addNote(name, key, sent.get("at"), sent.get("text"), { x: sent.get("x"), y: sent.get("y") });
        const spot = noteSpot(note.spot);
        console.log(`note ${film} ${note.id} ${noteTime(note.at)}${spot ? " " + spot : ""}: ${note.text.replace(/\s+/g, " ")}`);
        // back to the same film at the same second
        res.writeHead(303, { Location: `${root}?film=${encodeURIComponent(film)}&at=${note.at}#${encodeURIComponent(film)}` }); return res.end();
      }
      if (value === undefined && action === "cut" && req.method === "POST") {
        if (!own(req)) { res.writeHead(403); return res.end(); }
        const sent = await form(req), { film, cutSpec } = await saveCuts(name, key, sent.get("cuts"));
        console.log(`cuts ${film}: ${cutSpec || "(cleared)"}`);
        res.writeHead(303, { Location: `${root}#${encodeURIComponent(film)}` }); return res.end();
      }
      if (!rest.length && action === "media" && ["HEAD", "GET"].includes(req.method) && /^\d+$/.test(value)) {
        const draft = drafts.find(d => d.revision === key)?.item || films(name).find(f => f.revision === key);
        const path = draft && assets(draft)[Number(value)];
        if (path) return await sendMedia(req, res, path);
      }
    }
    res.writeHead(404); res.end();
  } catch (e) {
    if (res.headersSent || res.destroyed) return res.destroy();
    res.writeHead(e.status || 409, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(e.code === "ENOENT" ? "Preview unavailable. Reload the review page." : e.message);
  }
});
server.listen(Number(port), host, () => {
  console.log(`http://${host.includes(":") ? "[" + host + "]" : host}:${server.address().port}${root}`);
});
