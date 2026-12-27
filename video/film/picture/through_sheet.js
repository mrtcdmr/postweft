// node through_sheet.js out.png second [word …] — transitions on this cut of the film: the picture just before that second
// turns into the one after it. Words are names or tags (paper, ink, light, 3d …); without any, a mixed choice
const fs = require("fs");
const F = require("./base"),
  film = require("./film"),
  { catalog, find } = require("./lib/through");
const [out, when, ...words] = process.argv.slice(2),
  MOST = 24,
  MIX = "JacquardWeave PaperTear InkBleed BrushWipe Crumple Curtains PaperPlane Shatter BookFlip Doorway LiquidFill Halftone SplitFlap ComicPanels KeyholeWipe LensPush CrossWarp BurnThrough".split(" ");
(async () => {
  await F.load();
  const all = catalog(),
    t = F.at(when),
    own = fs.existsSync(`${__dirname}/transitions`) ? fs.readdirSync(`${__dirname}/transitions`).filter((f) => f.endsWith(".glsl")).map((f) => ({ name: f.slice(0, -5), tags: ["own"], textures: [] })) : [];
  if (!all.length && !own.length) throw new Error("there are no transitions yet: python3 make.py add transitions");
  const pool = [...own, ...all].filter((q) => !q.textures.length),
    fits = (q, w) => q.name.toLowerCase() === w.toLowerCase() || q.tags.includes(w.toLowerCase()),
    list = words.length ? pool.filter((q) => words.some((w) => fits(q, w))) : [...own, ...MIX.map((n) => pool.find((q) => q.name === n)).filter(Boolean)];
  if (!list.length) {
    const tags = {};
    for (const q of all) for (const g of q.tags) tags[g] = (tags[g] || 0) + 1;
    throw new Error(`nothing with ${words.join(", ")}. Words that find something: ${Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([g, n]) => `${g} ${n}`).join(", ")}`);
  }
  const w = 200,
    h = Math.round((w * F.H) / F.W),
    small = (s) => {
      const c = F.createCanvas(F.W, F.H),
        k = F.createCanvas(w * 2, h * 2);
      film.render(c.getContext("2d"), Math.min(F.film.seconds - 1 / F.FPS, Math.max(0, s)));
      k.getContext("2d").drawImage(c, 0, 0, w * 2, h * 2);
      return k;
    },
    [a, b] = [small(t - 1.5 / F.FPS), small(t + 1.2)],
    show = list.slice(0, MOST),
    cols = Math.min(show.length, F.TALL ? 4 : 3),
    c = F.createCanvas(cols * (3 * w + 14), Math.ceil(show.length / cols) * (h + 34)),
    x = c.getContext("2d");
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  show.forEach((q, i) => {
    const X = (i % cols) * (3 * w + 14),
      Y = Math.floor(i / cols) * (h + 34);
    x.fillStyle = "#111";
    x.font = F.Y.font("text", 17, F.Y.weights("text")[0]);
    x.fillText(q.name, X + 4, Y + 20);
    [0.25, 0.5, 0.75].forEach((u, k) => {
      const y = F.createCanvas(w * 2, h * 2);
      F.transition(y.getContext("2d"), q.name, a, b, u);
      x.drawImage(y, X + k * w, Y + 28, w - 2, h);
    });
  });
  fs.writeFileSync(out, c.toBuffer("image/png"));
  for (const q of show) console.log(`${q.name.padEnd(24)}${Object.entries(find(q.name).set).map(([n, s]) => `${n} ${s.value.map((v) => +v.toFixed(3)).join("/")}`).join(", ")}`);
  if (list.length > show.length) console.log(`and ${list.length - show.length} more: ${list.slice(MOST).map((q) => q.name).join(", ")}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
