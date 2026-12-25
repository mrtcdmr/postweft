// node same.js t1 t2 … — a fingerprint of the whole picture at each of these seconds, to compare two versions of the film
const F = require("../picture/base"),
  film = require("../picture/film"),
  { createHash } = require("crypto");
(async () => {
  await F.load();
  const x = F.createCanvas(F.W, F.H).getContext("2d", { willReadFrequently: true });
  for (const t of process.argv.slice(2).map(Number)) {
    F.reset(x);
    film.render(x, t);
    F.reset(x);
    const { data: d } = x.getImageData(0, 0, F.W, F.H);
    console.log(createHash("md5").update(Buffer.from(d.buffer, d.byteOffset, d.byteLength)).digest("hex"));
  }
})();
