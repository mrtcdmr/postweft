import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { downloadStockAssets, searchPixabay } from "../lib/stock.mjs";
import { brollCompositeFfmpegArgs, resolveBackgroundVideo } from "../lib/video.mjs";

const image = {
  id: 121, largeImageURL: "https://cdn.pixabay.com/image.jpg", previewURL: "https://cdn.pixabay.com/preview.jpg",
  imageWidth: 1600, imageHeight: 2400, tags: "rain, clouds", user: "sample", pageURL: "https://pixabay.com/photos/id-121/",
};
const video = {
  id: 122, duration: 8, tags: image.tags, user: image.user, pageURL: "https://pixabay.com/videos/id-122/",
  videos: {
    large: { url: "" },
    medium: { url: "https://cdn.pixabay.com/clip.mp4", width: 1080, height: 1920, thumbnail: image.previewURL },
  },
};

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "postweft-stock-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  return dir;
}

test("Pixabay image search encodes the query, filters orientation, and normalizes results", async () => {
  const results = await searchPixabay({
    query: "rain & clouds", apiKey: "test-key", perPage: 1,
    fetchImpl: async (url) => {
      assert.equal(url.origin + url.pathname, "https://pixabay.com/api/");
      assert.equal(url.searchParams.get("q"), "rain & clouds");
      assert.equal(url.searchParams.get("orientation"), "vertical");
      assert.equal(url.searchParams.get("per_page"), "3");
      assert.equal(url.searchParams.get("key"), "test-key");
      return Response.json({ hits: [image, { ...image, id: 123 }] });
    },
  });
  assert.deepEqual(results, [{
    id: 121, type: "image", url: image.largeImageURL, previewUrl: image.previewURL, width: 1600, height: 2400,
    duration: null, tags: image.tags, author: image.user, pageUrl: image.pageURL, license: "Pixabay Content License",
  }]);
});

test("Pixabay video search selects a working rendition and filters by its dimensions", async () => {
  const results = await searchPixabay({
    query: "clouds", type: "video", apiKey: "test-key", orientation: "vertical",
    fetchImpl: async (url) => {
      assert.equal(url.origin + url.pathname, "https://pixabay.com/api/videos/");
      assert.equal(url.searchParams.has("orientation"), false);
      return Response.json({ hits: [{
        ...video, id: 123, videos: { medium: { ...video.videos.medium, width: 1920, height: 1080 } },
      }, video] });
    },
  });
  assert.deepEqual(results, [{
    id: 122, type: "video", url: video.videos.medium.url, previewUrl: image.previewURL, width: 1080, height: 1920,
    duration: 8, tags: video.tags, author: video.user, pageUrl: video.pageURL, license: "Pixabay Content License",
  }]);
});

test("Pixabay reports a missing key and hides credentials on fetch errors", async () => {
  await assert.rejects(searchPixabay({
    query: "clouds", apiKey: "", fetchImpl: () => assert.fail("fetch should not be called"),
  }), /PIXABAY_API_KEY/);
  await assert.rejects(searchPixabay({
    query: "clouds", apiKey: "test-key", fetchImpl: (url) => { throw new Error(String(url)); },
  }), { message: "Pixabay search request failed" });
});

test("downloads save safe paths and merge credits across repeated and concurrent runs", async (t) => {
  const dir = tempDir(t);
  const imageAsset = { id: image.id, type: "image", url: image.largeImageURL, author: image.user, pageUrl: image.pageURL };
  const videoAsset = { id: video.id, type: "video", url: video.videos.medium.url, author: video.user, pageUrl: video.pageURL };
  const options = { fetchImpl: async (url) => new Response(url.pathname) };
  const [[jpg], [mp4]] = await Promise.all([
    downloadStockAssets([imageAsset], dir, options), downloadStockAssets([videoAsset], dir, options),
  ]);
  assert.equal(jpg, "assets/pixabay-image-121.jpg");
  assert.equal(mp4, "assets/pixabay-video-122.mp4");
  assert.equal(readFileSync(join(dir, jpg), "utf8"), "/image.jpg");
  assert.equal(readFileSync(join(dir, mp4), "utf8"), "/clip.mp4");

  await downloadStockAssets([{ ...imageAsset, author: "updated" }], dir, options);
  const credits = JSON.parse(readFileSync(join(dir, "assets/stock-credits.json"), "utf8"));
  assert.equal(credits.length, 2);
  assert.deepEqual(credits.find((entry) => entry.path === jpg), {
    path: jpg, id: 121, type: "image", author: "updated", pageUrl: image.pageURL, license: "Pixabay Content License",
  });
  assert.equal(credits.find((entry) => entry.path === mp4).pageUrl, video.pageURL);

  const noFetch = { fetchImpl: () => assert.fail("fetch should not be called") };
  await assert.rejects(downloadStockAssets([{ ...videoAsset, id: "../outside" }], dir, noFetch), /Invalid Pixabay/);
  const linkedDir = tempDir(t);
  symlinkSync(join(dir, "assets"), join(linkedDir, "assets"));
  await assert.rejects(downloadStockAssets([videoAsset], linkedDir, noFetch), /local assets directory/);
});

test("background video resolution rejects absolute paths, parent segments, and escaping symlinks", (t) => {
  const dir = tempDir(t);
  const outside = tempDir(t);
  mkdirSync(join(dir, "assets"));
  const clip = join(dir, "assets", "clip.mp4");
  writeFileSync(clip, "");
  writeFileSync(join(outside, "clip.mp4"), "");
  symlinkSync(join(outside, "clip.mp4"), join(dir, "escape.mp4"));
  assert.equal(resolveBackgroundVideo({}, dir), null);
  assert.equal(resolveBackgroundVideo({ BACKGROUND_VIDEO: "assets/clip.mp4" }, dir), clip);
  for (const path of [clip, "../clip.mp4", "assets/../clip.mp4", "assets\\..\\clip.mp4", "C:\\clip.mp4", "escape.mp4"]) {
    assert.throws(() => resolveBackgroundVideo({ BACKGROUND_VIDEO: path }, dir), /relative file path inside/);
  }
  assert.throws(() => resolveBackgroundVideo({ BACKGROUND_VIDEO: "missing.mp4" }, dir), /file not found/);
});

test("B-roll FFmpeg arguments loop and cover-crop the clip, overlay alpha frames, and map mixed audio", () => {
  const args = brollCompositeFfmpegArgs({
    bgVideoPath: "/tmp/a clip.mp4", framesPattern: "frames/%04d.png", audioPath: "audio.wav",
    outPath: "out.mp4", width: 1080, height: 1920, fps: 30, duration: 8.2,
  });
  assert.deepEqual(args.slice(args.indexOf("-stream_loop"), args.indexOf("-filter_complex")), [
    "-stream_loop", "-1", "-i", "/tmp/a clip.mp4", "-framerate", "30", "-start_number", "0", "-i", "frames/%04d.png",
    "-i", "audio.wav",
  ]);
  const filter = args[args.indexOf("-filter_complex") + 1];
  assert.match(filter, /fps=30,scale=1080:1920:force_original_aspect_ratio=increase.*crop=1080:1920/);
  assert.match(filter, /\[bg\]\[1:v\]overlay=.*alpha=straight\[out\]/);
  assert.deepEqual(args.filter((_, i) => args[i - 1] === "-map"), ["[out]", "2:a:0"]);
  assert.equal(args[args.indexOf("-t") + 1], "8.2");
  assert.equal(args.at(-1), "out.mp4");
});
