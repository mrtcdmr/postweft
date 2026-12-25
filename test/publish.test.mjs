import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { at, setup } from "./publish-fake.mjs";

for (const [platform, publish, extra] of [["instagram", "POST instagram.example/brand/media_publish", { kind: "image", image: "photo.jpg" }], ["threads", "POST threads.example/me/threads_publish", { kind: "text" }]])
  test(`${platform}: a post whose answer got lost is found again instead of being published twice`, (t) => {
    const s = setup(t, { faults: [{ call: publish, how: "lost" }] });
    s.add("a", { platform, at: at(-1), ...extra });
    s.run();
    assert.equal(s.read("world.json")[platform].posts.length, 1);
    assert.equal(s.item("a").status, "prepared");
    for (let i = 0; i < 3; i++) s.later(5);
    const posts = s.read("world.json")[platform].posts, item = s.item("a");
    assert.equal(posts.length, 1);
    assert.deepEqual([item.status, item.link, item.mediaId, item.error, item.tries], ["published", posts[0].permalink, posts[0].id, undefined, undefined]);
    assert.equal(s.calls(publish).length, 1);
    assert.deepEqual([s.phone(), s.media()], [[], []]);
  });

test("Trial Reels are in no list: the container tells that they are out", (t) => {
  const s = setup(t, { faults: [{ call: "media_publish", how: "lost" }] });
  s.add("a", { platform: "instagram", kind: "reel", trial: "manual", video: "video.mp4", at: at(-1) });
  s.run(); s.later(5);
  assert.equal(s.item("a").status, "published");
  assert.equal(s.read("world.json").instagram.posts.length, 1);
});

test("a request that never arrived is sent again, also behind an error page, and another post with the same words is not mistaken for it", (t) => {
  for (const how of ["unreachable", "error page"]) {
    const s = setup(t, { faults: [{ call: "media_publish", how }] });
    s.add("a", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(-1) });
    s.run();
    const w = s.read("world.json");
    w.instagram.posts.unshift({ id: "m-other", permalink: "https://other", caption: "Hello there", timestamp: new Date().toISOString(), story: false });
    s.world(w);
    s.add("b", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(-1), status: "published", mediaId: "m-other" });
    s.later(5);
    assert.equal(s.item("a").status, "published");
    assert.equal(s.item("a").mediaId, "m-c1");
    assert.equal(s.calls("POST instagram.example/brand/media").filter((c) => !c.call.endsWith("publish")).length, 1, "the prepared post is used again");
  }
});

test("a container that is gone or broken is made anew, and nothing stays behind in the public folder", (t) => {
  const s = setup(t, { faults: [{ call: "media_publish", how: "unreachable" }] });
  s.add("a", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(-1) });
  s.run();
  const w = s.read("world.json");
  w.instagram.containers.c1.gone = true;
  s.world(w);
  s.later(5);
  assert.equal(s.item("a").status, "published");
  assert.deepEqual([s.read("world.json").instagram.posts.map((p) => p.id), s.media()], [["m-c2"], []]);

  s.add("b", { platform: "instagram", kind: "reel", video: "video.mp4", at: at(30) });
  const broken = () => { const w2 = s.read("world.json"); for (const c of Object.values(w2.instagram.containers)) if (!c.out) c.broken = true; s.world(w2); };
  s.world({ busy: 99 }); s.run(); broken();
  s.later(1); s.run(); broken(); s.later(1); s.run(); broken(); s.later(1);
  assert.equal(s.item("b").status, "failed");
  assert.match(s.item("b").error, /processing failed/);
  assert.deepEqual([s.phone().length, s.media()], [1, []]);
  assert.match(s.phone()[0].message, /^Instagram, \d\d:\d\d: Hello there\nb\.json\n\ninstagram|^Instagram, \d\d:\d\d: Hello there\nb\.json\n\nprocessing failed/);
});

test("an outage is no failure of the post: it goes out as soon as the platform answers, and the phone hears it once", (t) => {
  const s = setup(t, { offline: true });
  s.add("a", { platform: "threads", kind: "text", at: at(-1) });
  s.add("b", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(30) });
  s.run();
  for (let i = 0; i < 8; i++) s.later(5);
  assert.deepEqual([s.item("a").status, s.item("a").tries], ["pending", undefined]);
  s.world({ offline: false, faults: [{ call: "/me/threads", how: "error page", times: 2 }] });
  s.run(); s.run();
  assert.deepEqual(s.phone().filter((p) => /Threads/.test(p.message)).map((p) => p.title).slice(-1), ["Post is waiting"]);
  const told = s.phone().length;
  s.run();
  assert.deepEqual([s.item("a").status, s.item("b").status, s.phone().length], ["published", "published", told]);

  s.world({ offline: true });
  s.add("c", { platform: "threads", kind: "text", at: at(40) });
  for (let i = 0; i < 4; i++) s.later(60);
  s.world({ offline: false });
  s.later(5);
  assert.equal(s.item("c").status, "missed");
  assert.match(s.phone().at(-1).message, /It was not published on time\. Threads did not answer \(ENOTFOUND\)/);
});

test("a video the platform is slow with keeps its container and does not hold up the others", (t) => {
  const s = setup(t, { busy: 40 });
  s.add("a", { platform: "instagram", kind: "reel", video: "video.mp4", at: at(20) });
  s.add("b", { platform: "threads", kind: "text", at: at(-1) });
  s.run();
  assert.equal(s.item("b").status, "prepared", "Threads is slow too, in this world");
  s.world({ busy: 0 });
  const w = s.read("world.json"); w.threads.containers.c1.busy = 0; s.world(w);
  s.run();
  assert.equal(s.item("b").status, "published");
  const order = s.calls("").map((c) => c.call);
  assert.ok(order.findIndex((c) => c.includes("threads")) < order.findIndex((c) => c.includes("instagram")), "what only has to be sent goes first");
  s.later(5); s.later(20);
  assert.equal(s.item("a").status, "published");
  assert.equal(s.read("world.json").instagram.made, 1);
});

test("a post can be stopped or moved until it is sent, also when it already waits at the platform", (t) => {
  const s = setup(t), queue = (...a) => { const r = s.run("bin/queue.mjs", ...a); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  for (const name of ["stop", "move"]) {
    s.add(`ig-${name}`, { platform: "instagram", kind: "reel", video: "video.mp4", at: at(20) });
    s.add(`yt-${name}`, { platform: "youtube", kind: "video", video: "video.mp4", title: name, at: at(20) });
    s.add(`fb-${name}`, { platform: "facebook", kind: "reel", video: "video.mp4", caption: name, at: at(20) });
  }
  s.run();
  assert.equal(s.media().length, 2);
  for (const name of ["ig-stop", "yt-stop", "fb-stop"]) queue("cancel", name + ".json");
  for (const name of ["ig-move", "yt-move", "fb-move"]) queue("move", name + ".json", at(50));
  assert.equal(s.media().length, 0);
  s.later(25);
  const out = () => [s.read("world.json").instagram.posts.length, s.read("world.json").videos.filter((v) => v.publishAt).map((v) => v.title), Object.values(s.read("world.json").facebook.videos).filter((v) => v.asked).map((v) => v.text)];
  assert.deepEqual(out(), [0, ["move"], []]);
  assert.deepEqual(["ig-stop", "yt-stop", "fb-stop", "ig-move", "yt-move", "fb-move"].map((n) => s.item(n).status), ["cancelled", "cancelled", "cancelled", "prepared", "prepared", "prepared"]);
  s.later(30);
  assert.deepEqual([out(), s.item("ig-move").status, s.item("yt-move").status, s.item("fb-move").status], [[1, ["move"], ["move"]], "published", "published", "published"]);
  assert.equal(s.read("world.json").videos.find((v) => v.title === "stop").kids, false, "the other settings of the video stay");

  // the answer to the upload is lost, and then somebody cancels: the video must not go out by itself
  s.world({ faults: [{ call: "PUT upload.example/up3", how: "lost" }] });
  s.add("lost", { platform: "youtube", kind: "video", video: "video.mp4", title: "lost", at: at(85) });
  s.run();
  assert.equal(s.item("lost").status, "pending");
  s.world({ offline: true });
  const r = s.run("bin/queue.mjs", "cancel", "lost.json");
  assert.deepEqual([r.status, r.stderr.trim(), s.item("lost").status], [1, "YouTube did not answer (ENOTFOUND). Nothing was changed; try again.", "pending"]);
  s.world({ offline: false });
  assert.match(queue("cancel", "lost.json"), /stays private/);
  assert.equal(s.read("world.json").videos.find((v) => v.title === "lost").publishAt, undefined);
});

test("a missed or failed post goes out after all with one tap, but not one that may be out already", (t) => {
  const s = setup(t, { offline: true });
  s.run("bin/phone-answers.mjs");
  s.add("a", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(-1) });
  s.add("yt", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: at(-1) });
  s.later(200);
  s.world({ offline: false });
  s.run("bin/phone-answers.mjs");
  s.later(1); // nobody hears a message that is sent during an outage; the next one comes with the summary
  assert.deepEqual([s.item("a").status, s.item("yt").status], ["missed", "missed"]);

  s.add("b", { platform: "threads", kind: "text", at: at(-200) });
  s.world({ minutes: 0 });
  s.run("bin/phone-answers.mjs"); s.run();
  const message = s.phone().findLast((p) => p.title === "Post missed");
  assert.deepEqual(message.actions.map((x) => x.label), ["Publish now"]);
  s.world({ pressed: [message.actions[0].body] });
  s.run("bin/phone-answers.mjs"); s.run(); s.run("bin/phone-answers.mjs"); s.run();
  assert.deepEqual([s.item("b").status, s.read("world.json").threads.posts.length], ["published", 1]);
  assert.equal(s.phone().filter((p) => p.title === "It goes out now").length, 1);

  s.world({ locked: true });
  s.add("c", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: at(2) });
  s.run(); s.world({ minutes: 40 }); s.run("bin/phone-answers.mjs"); s.run();
  const failed = s.phone().findLast((p) => p.title === "Post failed");
  assert.deepEqual(failed.actions.map((x) => x.label), ["Open"], "the video is there; sending it again would make a second one");
});

test("alt text and the AI label reach every platform, each in its own words", (t) => {
  const s = setup(t);
  const [photo, video] = ["photo.jpg", "video.mp4"].map((f) => join(s.home, f)), due = at(-1);
  s.add("1", { platform: "instagram", kind: "image", image: "photo.jpg", at: due, alt: ["A red cup"], aiLabel: true });
  s.add("2", { platform: "instagram", kind: "carousel", media: [photo, video, photo], at: due, alt: ["One", "A film", ""], aiLabel: true });
  s.add("3", { platform: "instagram", kind: "reel", trial: "manual", video: "video.mp4", at: due, aiLabel: true });
  s.add("4", { platform: "threads", kind: "video", video: "video.mp4", at: due, alt: "By hand", aiLabel: true });
  s.add("5", { platform: "threads", kind: "carousel", media: [photo, video], at: due, alt: ["One", "Two"], aiLabel: true });
  s.add("6", { platform: "instagram", kind: "image", image: "photo.jpg", at: due });
  s.add("7", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: due, aiLabel: true });
  s.add("8", { platform: "tiktok", kind: "video", video: "video.mp4", at: due, aiLabel: true });
  s.run();
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => s.item(String(n)).status), Array(8).fill("published"));
  const made = (call) => s.calls(call).filter((c) => !c.query.creation_id).map(({ query: q, body }) => [q.media_type || body?.media_type || "photo", q.alt_text, q.is_ai_generated ?? q.is_made_with_ai ?? body?.is_ai_generated]);
  // Meta refuses the label on the pictures of a carousel: it belongs to the whole post.
  assert.deepEqual(made("POST instagram.example/brand/media"), [
    ["photo", "A red cup", "true"], ["photo", "One", undefined], ["VIDEO", undefined, undefined], ["photo", undefined, undefined], ["CAROUSEL", undefined, "true"], ["REELS", undefined, true], ["photo", undefined, undefined]]);
  assert.deepEqual(made("POST threads.example/me/threads"), [["VIDEO", "By hand", "true"], ["IMAGE", "One", undefined], ["VIDEO", "Two", undefined], ["CAROUSEL", undefined, "true"]]);
  assert.equal(s.calls("POST www.googleapis.com/upload")[0].body.status.containsSyntheticMedia, true);
  assert.match(s.phone().find((p) => p.title === "TikTok draft is ready").message, /switch on "AI-generated content"/);
});

test("queue files of the version before go on", (t) => {
  const s = setup(t);
  s.add("a", { platform: "instagram", kind: "image", image: "photo.jpg", at: at(5) });
  s.run();
  const { ready, ...old } = s.item("a");
  assert.equal(ready, true);
  writeFileSync(join(s.home, "queue/a.json"), JSON.stringify(old));
  s.later(6);
  assert.equal(s.item("a").status, "published");
  assert.equal(s.read("world.json").instagram.made, 1);
});
