// Platforms with a way of their own: YouTube publishes by itself, TikTok gets a draft, Facebook works on a Reel after the request.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { at, setup } from "./publish-fake.mjs";

test("YouTube: when the answer to an upload gets lost, the video is found again", (t) => {
  const s = setup(t, { faults: [{ call: "PUT upload.example/up1", how: "lost" }] });
  s.add("a", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: at(30) });
  s.run();
  assert.equal(s.item("a").status, "pending");
  s.later(5); s.later(5);
  assert.deepEqual([s.item("a").status, s.item("a").link, s.item("a").session], ["prepared", "https://youtube.com/shorts/video1", undefined]);
  s.later(25);
  assert.equal(s.item("a").status, "published");
  assert.equal(s.read("world.json").videos.length, 1);
});

test("YouTube: a broken upload goes on where it stopped, and starts again when YouTube has forgotten it", (t) => {
  const s = setup(t, { cut: 30 });
  s.add("a", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: at(30) });
  s.run(); s.later(5);
  assert.equal(s.item("a").status, "prepared");
  assert.equal(s.read("world.json").sessions.up1.bytes, "0123456789".repeat(7), "only the missing seventy bytes");

  s.world({ cut: 50 });
  s.add("b", { platform: "youtube", kind: "video", video: "video.mp4", title: "Another", at: at(30) });
  s.run();
  const w = s.read("world.json"); w.sessions.up2.gone = true; s.world(w);
  s.later(5);
  assert.equal(s.item("b").status, "prepared");
  assert.deepEqual(s.read("world.json").videos.map((v) => v.title), ["A short", "Another"]);
});

test("YouTube: a video that stays private at its time is reported, not called published", (t) => {
  const s = setup(t, { locked: true });
  s.add("a", { platform: "youtube", kind: "video", video: "video.mp4", title: "A short", at: at(30) });
  s.run(); s.later(32);
  assert.deepEqual([s.item("a").status, s.phone()], ["prepared", []]);
  s.later(35); s.later(5);
  assert.equal(s.item("a").status, "failed");
  assert.deepEqual(s.phone().map((p) => p.title), ["Post failed"]);
  assert.match(s.phone()[0].message, /YouTube has not published it: the video is still private\. https:\/\/youtube\.com\/shorts\/video1/);
  assert.equal(s.read("world.json").videos.length, 1);
});

test("TikTok: a draft that has arrived is not sent twice", (t) => {
  const s = setup(t, { faults: [{ call: "PUT tiktok-upload.example/1", how: "lost" }] });
  s.add("a", { platform: "tiktok", kind: "video", video: "video.mp4", at: at(-1) });
  s.run(); s.later(5);
  assert.equal(s.item("a").status, "published");
  assert.equal(s.read("world.json").drafts.length, 1);
  assert.deepEqual(s.phone().map((p) => p.title), ["TikTok draft is ready"]);
});

const REEL = { platform: "facebook", kind: "reel", video: "video.mp4" };
test("Facebook: a Reel goes up early, straight from the disk, and is out when Facebook has processed it", (t) => {
  const s = setup(t, { busy: 40 });
  s.add("a", { ...REEL, at: at(20), aiLabel: true });
  s.run();
  assert.deepEqual([s.item("a").status, s.media()], ["prepared", []], "no public copy is needed");
  const { v1 } = s.read("world.json").facebook.videos;
  assert.deepEqual([v1.asked, v1.bytes, v1.size, v1.offset, v1.auth], [0, 100, "100", "0", "OAuth page-token"]);
  s.later(20);
  for (let i = 0; i < 3; i++) s.later(5);
  assert.deepEqual([s.item("a").status, s.item("a").accepted], ["prepared", true], "it is not called published before it is out");
  for (let i = 0; i < 6; i++) s.later(5);
  const { asked, state, text, label } = s.read("world.json").facebook.videos.v1;
  assert.deepEqual([asked, state, text, label], [1, "PUBLISHED", "Hello there", true]);
  const { status, link, mediaId, accepted, sentAt } = s.item("a");
  assert.deepEqual([status, link, mediaId, accepted, sentAt], ["published", "https://www.facebook.com/reel/v1", "v1", undefined, undefined]);
  assert.deepEqual(s.phone(), []);
});

test("Facebook: when the answer gets lost, a Reel stays one Reel", (t) => {
  for (const how of ["lost", "unreachable"]) for (const busy of [0, 6]) {
    const s = setup(t);
    s.add("a", { ...REEL, at: at(20) });
    s.run();
    s.world({ busy, faults: [{ call: "POST facebook.example/page/video_reels", how }] });
    s.later(21);
    assert.equal(s.item("a").status, "prepared");
    for (let i = 0; i < 4; i++) s.later(5);
    assert.deepEqual([s.item("a").status, s.item("a").link], ["published", "https://www.facebook.com/reel/v1"]);
    const videos = Object.values(s.read("world.json").facebook.videos);
    assert.deepEqual(videos.map((v) => v.asked), [1], `${how}, ${busy}`);
  }
});

test("Facebook: a Reel it cannot process is reported, and so is one that never comes out", (t) => {
  const s = setup(t, { broken: true });
  s.add("a", { ...REEL, at: at(-1) });
  s.run(); for (let i = 0; i < 6; i++) s.later(5);
  assert.deepEqual([s.item("a").status, s.item("a").error], ["failed", "processing failed: Resolution too low."]);
  assert.deepEqual(s.phone().map((p) => p.title), ["Post failed"]);

  const slow = setup(t, { busy: 1e6 });
  slow.add("a", { ...REEL, at: at(-1) });
  slow.run(); slow.later(30);
  assert.deepEqual([slow.item("a").status, slow.phone()], ["prepared", []]);
  slow.run("bin/phone-answers.mjs");
  slow.later(35);
  assert.equal(slow.item("a").status, "failed");
  assert.match(slow.phone()[0].message, /still being processed\. https:\/\/www\.facebook\.com\/reel\/v1/);
  assert.deepEqual(slow.phone()[0].actions?.map((x) => x.label) ?? [], [], "it may still come out by itself: sending it again could make a second one");
});

test("Facebook: pictures with alt text, a text with the preview of its link, and the AI label once they are out", (t) => {
  const s = setup(t);
  const photo = join(s.home, "photo.jpg"), due = at(-1);
  s.add("1", { platform: "facebook", kind: "image", image: "photo.jpg", at: due, caption: "One picture", alt: ["A red cup"], aiLabel: true });
  s.add("2", { platform: "facebook", kind: "carousel", media: [photo, "https://media.example/two.jpg"], at: due, caption: "Two pictures", alt: ["One", "Two"] });
  s.add("3", { platform: "facebook", kind: "text", at: due, caption: "Read it (https://example.com/a?b=1). #new" });
  s.run();
  const { posts, photos } = s.read("world.json").facebook;
  assert.deepEqual(photos.map((p) => [p.published, p.alt, p.file ?? p.url, p.size]), [["false", "A red cup", "photo.jpg", 5], ["false", "One", "photo.jpg", 5], ["false", "Two", "https://media.example/two.jpg", undefined]]);
  assert.deepEqual(posts.map((p) => [p.message, p.photos, p.link, p.label]).sort(), [
    ["One picture", ["p1"], undefined, true], ["Read it (https://example.com/a?b=1). #new", undefined, "https://example.com/a?b=1", undefined], ["Two pictures", ["p2", "p3"], undefined, undefined]]);
  for (const n of ["1", "2", "3"]) assert.deepEqual([s.item(n).status, s.item(n).link], ["published", `https://facebook.example/posts/${s.item(n).mediaId}`]);

  // The answer gets lost: the post is found again and gets its label all the same. When Facebook refuses the label, the phone hears it.
  s.world({ faults: [{ call: "POST facebook.example/page/feed", how: "lost" }] });
  s.add("4", { platform: "facebook", kind: "image", image: "photo.jpg", at: due, caption: "Lost and found", aiLabel: true });
  s.run(); s.later(5);
  const found = s.read("world.json").facebook.posts.filter((p) => p.message === "Lost and found");
  assert.deepEqual([s.item("4").status, found.length, found[0].label], ["published", 1, true]);
  s.world({ nolabel: true });
  s.add("5", { platform: "facebook", kind: "image", image: "photo.jpg", at: due, aiLabel: true });
  s.run();
  assert.equal(s.item("5").status, "published");
  assert.deepEqual(s.phone().map((p) => p.title), ["AI label is missing"]);
  assert.match(s.phone()[0].message, /The label is not available/);
});
