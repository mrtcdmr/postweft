// node parts.js [step] — looks every `step` seconds whether each character in the picture has all the parts of its list
// (F.skeleton): a stamp that is gone after a cut, a face without a mouth. Drawing nothing inside a part counts as missing.
const F = require("../picture/base"),
  film = require("../picture/film"),
  rig = require("../picture/lib/rig");
const { W, H } = F,
  STEP = +process.argv[2] || 0.1;
// only what is called counts, not what it looks like: on a stamp-sized canvas a frame takes a few milliseconds
const x = F.createCanvas(8, 8).getContext("2d");
let strokes = 0;
{
  const P = Object.getPrototypeOf(x);
  for (const n of ["fill", "stroke", "fillRect", "strokeRect", "fillText", "strokeText", "drawImage"]) {
    const own = P[n];
    if (own) P[n] = function (...a) { strokes++; return own.apply(this, a); };
  }
}
let now = 0,
  frame = new Map(); // who → { on screen?, parts it should have, parts that were drawn }
rig.listen(({ who, t, x, joints, due, part, paint }) => {
  if (Math.abs(t - now) > 0.2) return paint?.(); // a look back (F.past) or an echo
  if (!frame.has(who)) frame.set(who, { seen: false, due: new Set(), drawn: new Set() });
  const c = frame.get(who),
    m = x.getTransform();
  if (part) {
    const before = strokes;
    paint();
    if (strokes > before && x.globalAlpha > 0 && Math.abs(m.a * m.d - m.b * m.c) > 1e-9) c.drawn.add(part);
    return;
  }
  for (const n of due) c.due.add(n);
  const at = joints.length ? joints : [[0, 0]],
    X = at.map(([a, b]) => m.a * a + m.c * b + m.e),
    Y = at.map(([a, b]) => m.b * a + m.d * b + m.f);
  if (x.globalAlpha > 0 && Math.max(...X) > 0 && Math.min(...X) < W && Math.max(...Y) > 0 && Math.min(...Y) < H) c.seen = true;
});
(async () => {
  await F.load();
  const all = new Set(),
    list = []; // { who, part, from, to }
  for (let i = 0; i * STEP < F.film.seconds - 1e-6; i++) {
    const t = i * STEP;
    now = t;
    frame = new Map();
    F.reset(x);
    film.render(x, t);
    for (const [who, c] of frame) {
      if (!c.seen) continue;
      all.add(who);
      for (const part of c.due) {
        if (c.drawn.has(part)) continue;
        const q = list.findLast((q) => q.who === who && q.part === part);
        if (q && t - q.to < STEP * 1.5) q.to = t;
        else list.push({ who, part, from: t, to: t });
      }
    }
  }
  if (!all.size) return; // a film without such characters
  if (!list.length) console.log(`${"parts".padEnd(13)}${[...all].join(", ")}: complete whenever in the picture`);
  for (const q of list) console.log(`${"parts".padEnd(13)}${q.from.toFixed(2)}–${Math.min(q.to + STEP, F.film.seconds).toFixed(2)} s ${q.who} has no "${q.part}"  << it is on the list, but not drawn`);
})();
