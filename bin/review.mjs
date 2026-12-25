// A private, mobile-friendly review link. Only an explicit POST approves one exact platform revision.
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { extname } from "node:path";
import { pipeline } from "node:stream/promises";
import { approveReview, assets, mediaTypes, reviews } from "../lib/review.mjs";
import { config } from "../lib/config.mjs";
import { readQueue } from "../lib/queue.mjs";
import { xPublishCostUsd } from "../lib/x-text.mjs";

const [name, host = "127.0.0.1", port = "0"] = process.argv.slice(2);
if (!reviews(name).length) throw new Error("Create a post with queue-add --review NAME first.");
const root = "/" + randomBytes(24).toString("base64url") + "/";
const esc = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function page(drafts, tr) {
  const label = (english, turkish) => tr ? turkish : english;
  const queue = readQueue();
  const cards = drafts.map(({ item, revision, timezone }) => {
    const paths = assets(item);
    const media = paths.map((f, i) => {
      const url = `media/${revision}/${i}`;
      if (mediaTypes[extname(f)].startsWith("video/")) return `<video controls playsinline preload="metadata" src="${url}"></video>`;
      return `<img alt="${f === item.cover ? label("Cover", "Kapak") : label("Post image", "Gönderi görseli")}" src="${url}">`;
    }).join("");
    const queued = queue.find(q => q.reviewRevision === revision);
    return `<article><h2>${esc(item.platform)} <small>${esc(item.kind)}</small></h2>${media}
      ${item.title ? `<h3>${esc(item.title)}</h3>` : ""}<p>${esc(item.caption)}</p>
      <p>${esc(item.at.replace("T", " "))} · ${esc(timezone)}</p>
      ${item.trial ? `<p>Trial Reel · ${esc(item.trial)}</p>` : ""}
      ${item.topicTag ? `<p>Topic · ${esc(item.topicTag)}</p>` : ""}
      ${item.platform === "x" ? `<p>${label("Estimated API charge", "Tahmini API ücreti")} · $${xPublishCostUsd(item.caption)} USD</p>` : ""}
      ${item.platform === "tiktok" ? `<p>${label("Delivery to TikTok drafts", "TikTok taslaklarına gönderilir")}</p>` : ""}
      ${queued ? `<strong>${label("Queue", "Kuyruk")} · ${esc(queued.status || "pending")} · ${esc(queued.at)}</strong>` :
        `<form method="post" action="approve/${item.platform}/${revision}"><button>${label("Approve and queue", "Onayla ve sıraya al")} · ${esc(item.platform)}</button></form>`}
      </article>`;
  }).join("");
  return `<!doctype html><html lang="${tr ? "tr" : "en"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>PostWeft · Review</title><style>*{box-sizing:border-box}body{background:#f4f3ed;color:#183b38;font:1rem/1.5 Inter,system-ui,sans-serif;max-width:44rem;margin:auto;padding:1rem}
    h1{font:2.6rem Georgia,serif}article{background:#fff;padding:1.25rem;margin:1rem 0;border-radius:1rem;overflow-wrap:anywhere}h2{text-transform:capitalize;margin-top:0}small{font-weight:400}
    video,img{display:block;max-width:100%;max-height:58vh;margin:.5rem auto}p{white-space:pre-wrap}button{background:#18534c;color:white;border:0;border-radius:.5rem;padding:.9rem 1.2rem;font:inherit;cursor:pointer}</style>
    <main><h1>${label("Review posts", "Gönderi önizlemesi")}</h1>${config.demo ? `<p>${label("Account-free demo. Approval adds the post to the demo queue.", "Hesapsız deneme. Onayladığın gönderi deneme kuyruğuna eklenir.")}</p>` : ""}${cards}</main></html>`;
}

// A form that was sent from this very page. Requests of programs have no origin.
const own = req => !req.headers.origin || req.headers.origin === "http://" + req.headers.host || req.headers.origin === "https://" + req.headers.host;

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
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; media-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  try {
    if (req.url.startsWith(root)) {
      const route = req.url.slice(root.length);
      const drafts = reviews(name);
      if (req.method === "GET" && !route) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.end(page(drafts, /^tr\b/i.test(req.headers["accept-language"] || "")));
      }
      const [action, key, value, ...rest] = route.split("/");
      if (!rest.length && action === "approve" && req.method === "POST") {
        if (!own(req)) { res.writeHead(403); return res.end(); }
        await approveReview(name, key, value);
        res.writeHead(303, { Location: root }); return res.end();
      }
      if (!rest.length && action === "media" && ["HEAD", "GET"].includes(req.method) && /^\d+$/.test(value)) {
        const draft = drafts.find(d => d.revision === key);
        const path = draft && assets(draft.item)[Number(value)];
        if (path) return await sendMedia(req, res, path);
      }
    }
    res.writeHead(404); res.end();
  } catch (e) {
    if (res.headersSent || res.destroyed) return res.destroy();
    res.writeHead(409, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(e.code === "ENOENT" ? "Preview unavailable. Reload the review page." : e.message);
  }
});
server.listen(Number(port), host, () => {
  console.log(`http://${host.includes(":") ? "[" + host + "]" : host}:${server.address().port}${root}`);
});
