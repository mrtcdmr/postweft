// node still.js out.png t [t …] [--width=480] [--cols=4] [--crop=x,y,w,h]  — one time: the full frame; several: a sheet
// node still.js out.png --cover                                             — the cover
// node still.js --raw t [t …]                                              — the full frames as bytes (RGBA) on standard output
const fs = require("fs");
const F = require("./base"),
  film = require("./film");
const args = process.argv.slice(2),
  opt = Object.fromEntries(args.filter((a) => a.startsWith("--")).map((a) => a.slice(2).split("="))),
  words = args.filter((a) => !a.startsWith("--")),
  [out, ...times] = "raw" in opt ? ["", ...words] : words;
if ("raw" in opt) console.log = console.error; // what a scene prints must not get between the pictures
const frame = (t) => {
  const c = F.createCanvas(F.W, F.H),
    x = c.getContext("2d");
  if (t === undefined) require("./cover")(x);
  else film.render(x, t);
  return c;
};
(async () => {
  await F.load();
  const ts = times.map(F.at);
  if ("raw" in opt) {
    for (const t of ts) {
      const x = frame(t).getContext("2d");
      F.reset(x);
      const d = x.getImageData(0, 0, F.W, F.H).data;
      if (!process.stdout.write(Buffer.from(d.buffer, d.byteOffset, d.byteLength))) await new Promise((r) => process.stdout.once("drain", r));
    }
    return;
  }
  let o;
  if (ts.length < 2) {
    o = frame("cover" in opt ? undefined : ts[0]);
    if (opt.crop) {
      const [a, b, w, h] = opt.crop.split(",").map(Number),
        c = F.createCanvas(w, h);
      c.getContext("2d").drawImage(o, -a, -b);
      o = c;
    }
  } else {
    const w = +(opt.width || (F.TALL ? 270 : 480)),
      h = Math.round((w * F.H) / F.W),
      cols = Math.min(ts.length, +(opt.cols || (F.TALL ? 7 : 4)));
    o = F.createCanvas(w * cols, h * Math.ceil(ts.length / cols));
    const y = o.getContext("2d");
    y.imageSmoothingQuality = "high";
    ts.forEach((t, i) => {
      const a = (i % cols) * w,
        b = Math.floor(i / cols) * h;
      y.drawImage(frame(t), a, b, w, h);
      y.fillStyle = "#000c";
      y.fillRect(a, b, 58, 19);
      y.fillStyle = "#fff";
      y.font = F.Y.font("text", 14, F.Y.weights("text")[0]);
      y.fillText(t.toFixed(2), a + 5, b + 14);
    });
  }
  fs.writeFileSync(out, o.toBuffer("image/png"));
})();
