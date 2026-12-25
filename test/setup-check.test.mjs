import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

// "me" is the Page whose token is used. A token of a person or of another Page is the usual mistake.
const FAKE = `
globalThis.fetch = async (url, init) => {
  const token = init?.headers?.Authorization;
  if (String(url) !== "https://facebook.example/me?fields=id,name") return Response.json({ error: { message: "not in this test" } }, { status: 404 });
  return Response.json(token === "Bearer page-token" ? { id: "42", name: "Demo Page" } : { id: "7", name: "A Person" });
};
`;

test("setup-check: a Facebook Page needs its id and the token of this very Page", (t) => {
  const home = mkdtempSync(join(tmpdir(), "postweft-setup-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  writeFileSync(join(home, "fake.mjs"), FAKE);
  const check = (facebook, env, ...args) => {
    writeFileSync(join(home, "config.json"), JSON.stringify({ brand: { name: "Demo" }, facebook }));
    writeFileSync(join(home, ".env"), env, { mode: 0o600 });
    const { PATH, HOME } = process.env;
    return spawnSync(process.execPath, ["--import", pathToFileURL(join(home, "fake.mjs")).href, "bin/setup-check.mjs", ...args], { env: { PATH, HOME, POSTWEFT_HOME: home }, encoding: "utf8" }).stdout;
  };
  const apiBase = "https://facebook.example";
  const empty = check({ pageId: "100000000000000" }, "");
  assert.match(empty, /MISSING +facebook\.pageId/);
  assert.match(empty, /MISSING +FACEBOOK_PAGE_TOKEN/);
  assert.doesNotMatch(empty, /media hosting/, "a Page takes the files themselves");
  assert.match(check({ pageId: "42", apiBase }, "FACEBOOK_PAGE_TOKEN=page-token\n", "--online"), /ok +Facebook token works \(account: Demo Page\)/);
  assert.match(check({ pageId: "42", apiBase }, "INSTAGRAM_TOKEN=page-token\n", "--online"), /ok +Facebook uses INSTAGRAM_TOKEN[\s\S]*ok +Facebook token works/);
  assert.match(check({ pageId: "42", apiBase }, "INSTAGRAM_TOKEN=somebody\n", "--online"), /MISSING +Facebook token +-> +belongs to "A Person", not to the Page 42/);
});
