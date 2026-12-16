import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createStudio } from "../lib/studio.mjs";

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "pw-studio-live-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const files = Object.fromEntries(await Promise.all(["timeline.mjs", "video.html"].map(async name => {
    const content = await readFile(new URL("../video/templates/starter/" + name, import.meta.url), "utf8");
    return [name, content];
  })));
  const put = (name, value) => writeFile(join(dir, name), value);
  await Promise.all(Object.entries(files).map(([name, source]) => put(name, source)));
  return { dir, files, put };
}

const refresh = (studio, state) => studio.dispatch("refresh", { version: state.version });

test("refresh observes timeline, HTML and asset changes without repeated imports", async t => {
  const { dir, files, put } = await fixture(t);
  const key = Symbol.for(dir);
  t.after(() => { delete globalThis[key]; });
  const countImport = `\nglobalThis[Symbol.for(${JSON.stringify(dir)})] = (globalThis[Symbol.for(${JSON.stringify(dir)})] ?? 0) + 1;\n`;
  await put("timeline.mjs", files["timeline.mjs"] + countImport);
  const studio = await createStudio(dir, { runCommand: () => assert.fail("Refresh ran a command.") });
  let state = await studio.dispatch("state");
  assert.deepEqual(await refresh(studio, state), { changed: false });

  await put("video.html", files["video.html"] + "\n<!-- revised artwork -->");
  const first = await refresh(studio, state);
  assert.equal(first.changed, true);
  state = first.state;
  const preview = await studio.dispatch("preview", { settings: state.settings, version: state.version, channel: "test-preview-channel" });
  assert.match(preview.html, /revised artwork/);
  await mkdir(join(dir, "assets"));
  await put("assets/test.mp3", "asset");
  state = (await refresh(studio, state)).state;
  assert.deepEqual(state.available, ["assets/test.mp3"]);
  await put("assets/test.mp3", "replacement asset");
  state = (await refresh(studio, state)).state;
  assert.equal(globalThis[key], 1);

  await put("timeline.mjs", files["timeline.mjs"].replace("3 things you", "Three things you") + countImport);
  const replies = await Promise.all(Array.from({ length: 4 }, () => refresh(studio, state)));
  assert.ok(replies.every(reply => reply.changed && reply.state.version === replies[0].state.version));
  state = replies[0].state;
  assert.match(state.settings.data.hook, /^Three things/);
  assert.deepEqual(await refresh(studio, state), { changed: false });
  assert.equal(globalThis[key], 2);
});

test("another view's save wins and malformed external writes recover without losing settings", async t => {
  const { dir, files, put } = await fixture(t);
  const studio = await createStudio(dir);
  const other = await createStudio(dir);
  const initial = await studio.dispatch("state");
  const base = await other.dispatch("state");
  const settings = structuredClone(base.settings);
  settings.data.hook = "Saved from another view";
  await other.dispatch("save", { version: base.version, settings });
  await assert.rejects(studio.dispatch("save", initial), /changed in another view/);
  let state = (await refresh(studio, initial)).state;
  assert.deepEqual(state.settings, settings);

  for (const [name, partial, repaired] of [
    ["studio-overrides.json", "{", JSON.stringify(settings)],
    ["studio-overrides.json", '{"musicLevel":null}', JSON.stringify(settings)],
    ["timeline.mjs", files["timeline.mjs"] + "\nexport const", files["timeline.mjs"]],
    ["video.html", files["video.html"].replace("</html>", ""), files["video.html"]],
  ]) {
    await put(name, partial);
    state = (await refresh(studio, state)).state;
    assert.ok(state.workspaceError, name);
    assert.deepEqual(state.settings, settings);
    assert.deepEqual(await refresh(studio, state), { changed: false });
    await assert.rejects(studio.dispatch("save", state));
    await put(name, repaired);
    state = (await refresh(studio, state)).state;
    assert.equal(state.workspaceError, undefined);
    assert.deepEqual(state.settings, settings);
  }
  await rm(join(dir, "studio-overrides.json"));
  const restored = (await refresh(studio, state)).state;
  assert.deepEqual(restored.settings, initial.settings);

  await symlink(join(dir, "timeline.mjs"), join(dir, "studio-overrides.json"));
  assert.match((await refresh(studio, restored)).state.workspaceError, /without links/);
});

test("refresh preserves queued approvals and invalidates outstanding reviews and quotes", async t => {
  const { dir, files, put } = await fixture(t);
  let draft, approvals = 0, commands = 0;
  const studio = await createStudio(dir, {
    async runCommand(script, args) {
      commands++;
      if (script === "bin/queue-add.mjs") {
        draft = { revision: "review", timezone: "UTC", item: { platform: "x", caption: "Caption", at: args[3] } };
        return "";
      }
      return JSON.stringify({ id: "quote", summary: "Test quote" });
    },
    async reviewBackend() {
      return {
        assets: () => [], reviewDir: () => dir, reviews: () => [draft],
        validPostingTime: () => true, fromLocal: value => new Date(value + "Z"),
        xPublishCostUsd: () => 0, approveReview: () => { approvals++; },
      };
    },
  });
  let state = await studio.dispatch("state");
  const stage = () => studio.dispatch("stage", {
    version: state.version, platform: "x", caption: "Caption", at: "2099-12-18T12:00", title: "",
  });
  const review = await stage();
  const quote = await studio.dispatch("quote", { version: state.version, type: "image", prompt: "Test image" });
  await put("video.html", files["video.html"] + "<!-- new artwork -->");
  state = (await refresh(studio, state)).state;
  await assert.rejects(studio.dispatch("approve", { version: state.version, platform: "x", id: review.id }), /no longer current/);
  await assert.rejects(studio.dispatch("generate", { version: state.version, id: quote.id }), /fresh quote/);
  assert.equal(commands, 2);
  assert.equal(approvals, 0);

  const current = await stage();
  const approved = await studio.dispatch("approve", { version: state.version, platform: "x", id: current.id });
  assert.deepEqual((await refresh(studio, state)).state.approved, ["x"]);
  await put("video.html", files["video.html"]);
  state = (await refresh(studio, approved)).state;
  assert.deepEqual(state.approved, ["x"]);
  await assert.rejects(stage(), /unavailable/);
  assert.equal(approvals, 1);
});

test("competing Studio saves have a single winner", async t => {
  const { dir } = await fixture(t);
  const views = await Promise.all([createStudio(dir), createStudio(dir)]);
  const inputs = await Promise.all(views.map(studio => studio.dispatch("state")));
  inputs.forEach((input, index) => { input.settings.data.hook = "View " + index; });
  const results = await Promise.allSettled(views.map((studio, index) => studio.dispatch("save", inputs[index])));
  const winner = results.findIndex(result => result.status === "fulfilled");
  assert.notEqual(winner, -1);
  assert.equal(results[1 - winner].status, "rejected");
  const loser = views[1 - winner];
  const stale = inputs[1 - winner];
  await assert.rejects(loser.dispatch("save", stale), /changed in another view/);
  assert.deepEqual((await refresh(loser, stale)).state.settings, inputs[winner].settings);
});
