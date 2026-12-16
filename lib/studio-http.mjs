import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { StudioError } from "./studio-files.mjs";

const asset = name => readFile(new URL("../studio/" + name, import.meta.url), "utf8");

export async function uiAssets() {
  const [html, css, js] = await Promise.all(["index.html", "studio.css", "ui.mjs"].map(asset));
  return { html, css, js };
}

export function sameToken(actual, expected) {
  return typeof actual === "string" && Buffer.byteLength(actual) === Buffer.byteLength(expected) &&
    timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

export function browserHandler(studio, assets, getOrigin, secret) {
  const { html, css, js } = assets;
  return async (req, res) => {
    const origin = getOrigin();
    const headers = {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-src data:; frame-ancestors 'none'; img-src blob:; media-src blob:; base-uri 'none'; form-action 'none'",
    };
    function send(status, type, body) {
      res.writeHead(status, { ...headers, "Content-Type": type + "; charset=utf-8" });
      res.end(body);
    }
    const json = (status, data) => send(status, "application/json", JSON.stringify(data));
    if (req.headers.host !== new URL(origin).host) return json(403, { error: "Invalid host." });
    if (req.method === "GET") {
      if (req.url === "/") return send(200, "text/html", html);
      if (req.url === "/studio.css") return send(200, "text/css", css);
      if (req.url === "/ui.mjs") return send(200, "text/javascript", js);
    }
    if (req.method !== "POST" || req.url !== "/api") return json(404, { error: "Unknown route." });
    if (req.headers.origin !== origin || !sameToken(req.headers["x-studio-token"], secret)
      || req.headers["content-type"] !== "application/json") return json(403, { error: "Invalid browser session." });
    let body;
    try {
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 64 * 1024) {
          json(413, { error: "Request is too large." });
          return;
        }
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!body || typeof body.action !== "string") throw new Error();
    } catch {
      return json(400, { error: "Invalid request." });
    }
    try {
      return json(200, await studio.dispatch(body.action, body.input));
    } catch (error) {
      return json(409, { error: error instanceof StudioError ? error.message : "Workspace operation failed." });
    }
  };
}

export async function startBrowser(studio, { port = 0 } = {}) {
  const assets = await uiAssets();
  const secret = randomBytes(32).toString("base64url");
  let origin;
  const server = createServer(browserHandler(studio, assets, () => origin, secret));
  server.requestTimeout = 30000;
  await new Promise((done, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", done);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
  return { server, url: origin + "/#session=" + secret };
}
