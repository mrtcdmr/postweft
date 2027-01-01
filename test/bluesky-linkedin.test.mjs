import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { captionProblem } from "../lib/text.mjs";

const bootHome = mkdtempSync(join(tmpdir(), "postweft-bsky-boot-"));
writeFileSync(join(bootHome, "config.json"), JSON.stringify({ timezone: "UTC" }));
process.env.POSTWEFT_HOME = bootHome;
const { blueskyFacets } = await import("../lib/bluesky.mjs");
rmSync(bootHome, { recursive: true, force: true });

test("blueskyFacets computes accurate UTF-8 byte offsets for Turkish text, links, and hashtags", () => {
  const text = "Çok güzel araç: https://example.com #video";
  const facets = blueskyFacets(text);
  assert.equal(facets.length, 2);
  const buf = Buffer.from(text, "utf8");
  assert.equal(buf.subarray(facets[0].index.byteStart, facets[0].index.byteEnd).toString("utf8"), "https://example.com");
  assert.equal(facets[0].features[0].$type, "app.bsky.richtext.facet#link");
  assert.equal(buf.subarray(facets[1].index.byteStart, facets[1].index.byteEnd).toString("utf8"), "#video");
  assert.equal(facets[1].features[0].tag, "video");
});

test("captionProblem enforces Bluesky (300) and LinkedIn (3000) limits", () => {
  assert.equal(captionProblem("bluesky", "a".repeat(300)), "");
  assert.match(captionProblem("bluesky", "a".repeat(301)), /limit is 300/);
  assert.equal(captionProblem("linkedin", "a".repeat(3000)), "");
  assert.match(captionProblem("linkedin", "a".repeat(3001)), /limit is 3000/);
});

test("Bluesky and LinkedIn queue-add and mocked publish-queue work end to end", (t) => {
  const home = mkdtempSync(join(tmpdir(), "postweft-bsky-li-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const img = join(home, "card.jpg");
  writeFileSync(img, "fakejpg");
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({
      timezone: "UTC",
      bluesky: { handle: "demo.bsky.social", service: "https://bsky.social", langs: ["en"] },
      linkedin: { authorUrn: "urn:li:person:DEMO123" },
    })
  );
  const mock = join(home, "mock.mjs");
  writeFileSync(
    mock,
    `
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (u.endsWith("/xrpc/com.atproto.server.createSession")) {
        return Response.json({ did: "did:plc:demo", handle: "demo.bsky.social", accessJwt: "jwt-123" });
      }
      if (u.endsWith("/xrpc/com.atproto.repo.uploadBlob")) {
        return Response.json({ blob: { $type: "blob", ref: { $link: "bafy123" }, mimeType: "image/jpeg", size: 7 } });
      }
      if (u.endsWith("/xrpc/com.atproto.repo.createRecord")) {
        const body = JSON.parse(init.body);
        if (!body.record.embed?.images?.length) return new Response("missing embed", { status: 400 });
        return Response.json({ uri: "at://did:plc:demo/app.bsky.feed.post/3abc", cid: "cid123" });
      }
      if (u.includes("/rest/images?action=initializeUpload")) {
        return Response.json({ value: { uploadUrl: "https://upload.linkedin.example/put1", image: "urn:li:image:IMG1" } });
      }
      if (u === "https://upload.linkedin.example/put1") {
        return new Response("", { status: 201 });
      }
      if (u.endsWith("/rest/posts")) {
        const body = JSON.parse(init.body);
        if (body.author !== "urn:li:person:DEMO123") return new Response("bad author", { status: 400 });
        return new Response("", { status: 201, headers: { "x-restli-id": "urn:li:share:999" } });
      }
      return new Response("unexpected: " + u, { status: 404 });
    };
  `
  );
  const env = {
    ...process.env,
    POSTWEFT_HOME: home,
    BLUESKY_APP_PASSWORD: "app-password-demo",
    LINKEDIN_TOKEN: "li-token-demo",
  };
  const past = new Date(Date.now() - 60e3).toISOString().slice(0, 16);

  const q1 = spawnSync(
    process.execPath,
    ["bin/queue-add.mjs", "--platform", "bluesky", "--at", past, "--image", img, "--alt", "Card", "--caption", "Hello #postweft"],
    { env, encoding: "utf8" }
  );
  assert.equal(q1.status, 0, q1.stderr);

  const q2 = spawnSync(
    process.execPath,
    ["bin/queue-add.mjs", "--platform", "linkedin", "--at", past, "--image", img, "--alt", "Card", "--caption", "Launching v2 today."],
    { env, encoding: "utf8" }
  );
  assert.equal(q2.status, 0, q2.stderr);

  const pub = spawnSync(process.execPath, ["--import", mock, "bin/publish-queue.mjs"], { env, encoding: "utf8" });
  assert.equal(pub.status, 0, pub.stderr);

  const items = readdirSync(join(home, "queue"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(home, "queue", f), "utf8")));
  const bsky = items.find((i) => i.platform === "bluesky");
  const li = items.find((i) => i.platform === "linkedin");
  assert.equal(bsky?.status, "published");
  assert.equal(bsky?.link, "https://bsky.app/profile/demo.bsky.social/post/3abc");
  assert.equal(li?.status, "published");
  assert.equal(li?.link, "https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A999/");
});
