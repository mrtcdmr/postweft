// node render.js first last out.mp4 — draws frames [first, last) and pipes them into an almost lossless chunk
// FILM_DRAFT=1: about ten small frames a second, to judge the pace of the film before the full render
const { spawn } = require("child_process");
const F = require("./base"),
  film = require("./film");
const [first, last] = process.argv.slice(2, 4).map(Number),
  out = process.argv[4],
  { W, H, FPS } = F;
const draft = process.env.FILM_DRAFT === "1";
let skip = draft ? Math.max(1, Math.floor(FPS / 8)) : 1;
while (FPS % skip) skip--;
const words = (s) => s.trim().split(/\s+/);
(async () => {
  await F.load();
  const ff = spawn(
    "ffmpeg",
    [
      ...words(`-y -v error -f rawvideo -pix_fmt rgba -s ${W}x${H} -r ${FPS / skip} -i -`),
      "-vf",
      (draft ? `scale=${Math.round(W / 8) * 2}:${Math.round(H / 8) * 2}:flags=area,` : "") +
        "scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd,format=yuv420p",
      ...words("-c:v libx264 -preset ultrafast -tune fastdecode -crf 9 -threads 1"),
      ...words(`-x264-params keyint=${FPS}:scenecut=0:open_gop=0 -video_track_timescale ${FPS * 1000}`),
      ...words("-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv"),
      out,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const x = F.createCanvas(W, H).getContext("2d", { willReadFrequently: true }),
    t0 = Date.now();
  for (let i = first; i < last; i += skip) {
    film.render(x, i / FPS);
    F.reset(x);
    const d = x.getImageData(0, 0, W, H).data;
    if (!ff.stdin.write(Buffer.from(d.buffer, d.byteOffset, d.byteLength)))
      await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  ff.on("close", (c) => {
    console.log(
      `${(first / FPS).toFixed(0)}-${(last / FPS).toFixed(0)} s: ${(((Date.now() - t0) * skip) / (last - first)).toFixed(0)} ms per frame`,
    );
    process.exit(c);
  });
})();
