import { isIPv4 } from "node:net";
import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { createSecureContext } from "node:tls";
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

export function studioBind({ host = "127.0.0.1", port = 0 } = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new StudioError("Studio port must be an integer from 0 to 65535.");
  if (typeof host !== "string" || !isIPv4(host)) {
    throw new StudioError("Studio host must be a literal loopback, private LAN or Tailscale IPv4 address.");
  }
  const [a, b] = host.split(".").map(Number);
  if (a === 127) return { host, port, secure: false };
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) {
    return { host, port, secure: true };
  }
  throw new StudioError("Studio host must be a literal loopback, private LAN or Tailscale IPv4 address.");
}

export async function studioTls(env = process.env) {
  const certPath = env.POSTWEFT_STUDIO_CERT, keyPath = env.POSTWEFT_STUDIO_KEY;
  if (typeof certPath !== "string" || !certPath || typeof keyPath !== "string" || !keyPath) {
    throw new StudioError("Network access needs POSTWEFT_STUDIO_CERT and POSTWEFT_STUDIO_KEY set to a TLS certificate and private key file.");
  }
  let cert, key;
  try {
    [cert, key] = await Promise.all([readFile(certPath), readFile(keyPath)]);
  } catch {
    throw new StudioError("The studio TLS certificate or private key file could not be read.");
  }
  try {
    createSecureContext({ cert, key, minVersion: "TLSv1.2" });
  } catch {
    throw new StudioError("The studio TLS certificate or private key is invalid.");
  }
  return { cert, key };
}

export async function serveBrowser(studio, { host, port, secure }, tls) {
  if (studioBind({ host, port }).secure && !secure) throw new StudioError("Network access requires HTTPS.");
  if (secure && !tls) throw new StudioError("Network access needs a TLS certificate and private key.");
  const assets = await uiAssets();
  const secret = randomBytes(32).toString("base64url");
  let origin;
  const handler = browserHandler(studio, assets, () => origin, secret);
  const server = secure ? createSecureServer({ ...tls, minVersion: "TLSv1.2" }, handler) : createServer(handler);
  server.requestTimeout = 30000;
  try {
    await new Promise((done, reject) => {
      server.once("error", reject);
      server.listen(port, host, done);
    });
  } catch {
    throw new StudioError("Studio could not listen on the requested address and port.");
  }
  origin = new URL(`${secure ? "https" : "http"}://${host}:${server.address().port}`).origin;
  return { server, url: origin + "/#session=" + secret };
}

export async function startBrowser(studio, { host = "127.0.0.1", port = 0 } = {}) {
  const bind = studioBind({ host, port });
  return serveBrowser(studio, bind, bind.secure ? await studioTls() : null);
}
