// draws frames for server.js: gets { t, full } and answers { picture } (a small JPEG, or the full size as PNG) or { error }
const F = require("../base"),
  film = require("../film");
F.load().then(() => {
  const every = Math.max(1, Math.round(F.FPS / 20)), // twenty pictures a second are enough to judge a movement
    w = Math.round(F.TALL ? 540 : 960),
    h = Math.round((w * F.H) / F.W),
    big = F.createCanvas(F.W, F.H),
    small = F.createCanvas(w, h),
    x = big.getContext("2d", { willReadFrequently: true }),
    y = small.getContext("2d");
  y.imageSmoothingQuality = "high";
  process.on("message", ({ t, full }) => {
    try {
      film.render(x, t);
      F.reset(x);
      if (full) return process.send({ picture: big.toBuffer("image/png") });
      y.drawImage(big, 0, 0, w, h);
      process.send({ picture: small.toBuffer("image/jpeg", 82) });
    } catch (e) {
      process.send({ error: `${t.toFixed(2)} s: ${e.stack || e}` });
    }
  });
  const lines = Object.values(F.L).map(({ t, end, words }) => ({ from: t, to: end, text: words.map((q) => q.w).join(" ") }));
  process.send({ film: { seconds: F.film.seconds, rate: F.FPS / every, W: F.W, H: F.H, marks: F.mk, lines, clear: F.TALL ? F.CLEAR : null } });
}).catch((e) => {
  console.error(e);
  process.exit(1);
});
