import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { request } from "node:https";
import { checkServerIdentity } from "node:tls";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveBrowser, startBrowser, studioBind, studioTls } from "../lib/studio-http.mjs";
import { StudioError } from "../lib/studio-files.mjs";

const studio = { dispatch: async action => ({ action }) };
const ENV = ["POSTWEFT_STUDIO_CERT", "POSTWEFT_STUDIO_KEY"];

function withEnv(t, values) {
  const saved = Object.fromEntries(ENV.map(name => [name, process.env[name]]));
  t.after(() => { for (const name of ENV) saved[name] === undefined ? delete process.env[name] : process.env[name] = saved[name]; });
  for (const name of ENV) values[name] === undefined ? delete process.env[name] : process.env[name] = values[name];
}

async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), "pw-studio-phone-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function makeCert(dir) {
  const cert = join(dir, "cert.pem"), key = join(dir, "key.pem");
  try {
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert,
      "-days", "1", "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1"], { stdio: "ignore" });
    return { cert, key };
  } catch {
    return null;
  }
}

test("Studio bind keeps loopback http and allows only literal private or Tailscale IPv4 with TLS", () => {
  assert.deepEqual(studioBind(), { host: "127.0.0.1", port: 0, secure: false });
  assert.equal(studioBind({ host: "127.0.0.1", port: 4100 }).port, 4100);
  for (const host of ["10.0.0.5", "172.16.0.1", "172.31.255.254", "192.168.1.20", "100.64.0.1", "100.127.255.254"]) {
    assert.deepEqual(studioBind({ host }), { host, port: 0, secure: true });
  }
  for (const host of ["0.0.0.0", "8.8.8.8", "172.32.0.1", "172.15.0.1", "100.128.0.1", "100.63.0.1", "192.169.0.1",
    "169.254.1.1", "255.255.255.255", "localhost", "::", "::1", "010.0.0.5", "10.0.0", "10.0.0.256", " 10.0.0.5",
    "10.0.0.5:80", "studio.example", "", null, 10]) {
    assert.throws(() => studioBind({ host }), StudioError, String(host));
  }
  for (const port of [-1, 65536, 1.5, "4100", NaN, null]) assert.throws(() => studioBind({ port }), StudioError);
});

test("Network studio refuses to start without readable valid TLS files and leaks no paths", async t => {
  const dir = await tempDir(t);
  withEnv(t, {});
  await assert.rejects(serveBrowser(studio, { host: "192.168.1.20", port: 0, secure: false }), /requires HTTPS/);
  await assert.rejects(startBrowser(studio, { host: "192.168.1.20" }), /POSTWEFT_STUDIO_CERT and POSTWEFT_STUDIO_KEY/);
  await assert.rejects(startBrowser(studio, { host: "8.8.8.8" }), /private LAN or Tailscale/);
  const secretPath = join(dir, "missing-secret-name.pem");
  withEnv(t, { POSTWEFT_STUDIO_CERT: secretPath, POSTWEFT_STUDIO_KEY: secretPath });
  await assert.rejects(startBrowser(studio, { host: "100.100.1.2" }), error =>
    error instanceof StudioError && /could not be read/.test(error.message) && !error.message.includes("missing-secret-name"));
  const bogus = join(dir, "bogus.pem");
  await writeFile(bogus, "-----BEGIN PRIVATE KEY-----\nnot-a-key\n-----END PRIVATE KEY-----\n");
  await assert.rejects(studioTls({ POSTWEFT_STUDIO_CERT: bogus, POSTWEFT_STUDIO_KEY: bogus }), error =>
    error instanceof StudioError && /invalid/.test(error.message) && !error.message.includes("not-a-key"));
  await assert.rejects(serveBrowser(studio, { host: "127.0.0.1", port: 0, secure: true }, null), StudioError);
});

test("Loopback studio still serves ephemeral http with a private fragment token", async t => {
  withEnv(t, {});
  const { server, url } = await startBrowser(studio);
  t.after(() => server.close());
  const parsed = new URL(url);
  assert.equal(parsed.protocol, "http:");
  assert.equal(parsed.hostname, "127.0.0.1");
  assert.notEqual(parsed.port, "");
  assert.match(parsed.hash, /^#session=[\w-]{43}$/);
  assert.equal(parsed.search, "");
  const page = await fetch(parsed.origin + "/");
  assert.equal(page.status, 200);
  assert.doesNotMatch(await page.text(), new RegExp(parsed.hash.slice(9)));
  await assert.rejects(startBrowser(studio, { port: Number(parsed.port) }), /could not listen/);
});

test("TLS studio validates host, origin, port and token over https on loopback", async t => {
  const dir = await tempDir(t);
  const files = makeCert(dir);
  if (!files) return t.skip("openssl is not available");
  const tls = await studioTls({ POSTWEFT_STUDIO_CERT: files.cert, POSTWEFT_STUDIO_KEY: files.key });
  const { server, url } = await serveBrowser(studio, { host: "127.0.0.1", port: 0, secure: true }, tls);
  t.after(() => server.close());
  const parsed = new URL(url);
  assert.equal(parsed.protocol, "https:");
  const token = parsed.hash.slice("#session=".length);
  function call(headers, body = '{"action":"state","input":{}}') {
    return new Promise((done, reject) => {
      const req = request({ host: "127.0.0.1", port: parsed.port, path: "/api", method: "POST", ca: tls.cert,
        checkServerIdentity: (_, cert) => checkServerIdentity("127.0.0.1", cert), headers: { "content-type": "application/json", ...headers } }, res => {
        let text = "";
        res.on("data", chunk => { text += chunk; });
        res.on("end", () => done({ status: res.statusCode, text }));
      });
      req.on("error", reject);
      req.end(body);
    });
  }
  const valid = { host: parsed.host, origin: parsed.origin, "x-studio-token": token };
  assert.equal((await call(valid)).status, 200);
  assert.equal((await call({ ...valid, host: "127.0.0.1:1" })).status, 403);
  assert.equal((await call({ ...valid, host: "evil.example:" + parsed.port })).status, 403);
  assert.equal((await call({ ...valid, origin: "http://" + parsed.host })).status, 403);
  assert.equal((await call({ ...valid, origin: "https://127.0.0.1:1" })).status, 403);
  const denied = await call({ ...valid, "x-studio-token": "wrong" });
  assert.equal(denied.status, 403);
  assert.doesNotMatch(denied.text, new RegExp(token));
});
