// node parts.js [step] — looks every `step` seconds whether each character in the picture has all the parts of its list
// (F.skeleton): a stamp that is gone after a cut, a face without a mouth. Drawing nothing inside a part counts as missing.
// Of a recorded person (F.person) it finds the straight edge where the recording ends, if that lies inside the picture.
// node parts.js --faces 5.15 5.1667 … prints where a recorded face is at these seconds, for person.py: [x, y, height] or null
const F = require("../picture/base"),
  film = require("../picture/film"),
  rig = require("../picture/lib/rig"),
  recorded = require("../picture/lib/person");
F.gpu.off = true; // what a transition or a thing with depth looks like does not matter here
const { W, H } = F,
  FACES = process.argv[2] === "--faces" ? process.argv.slice(3).map(Number) : null,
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
const cut = []; // { side, from, to }
let shown = null;
recorded.listen(({ t, x, face, at, middle, sides, covered }) => {
  if (Math.abs(t - now) > 0.2 || x.globalAlpha <= 0.02) return;
  const m = x.getTransform(),
    put = (a, b) => [m.a * a + m.c * b + m.e, m.b * a + m.d * b + m.f];
  shown = [...put(face[0], face[1]), face[2] * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c))];
  if (covered || !at) return;
  const
    see = ([a, b]) => a > 2 && a < W - 2 && b > 2 && b < H - 2,
    low = at.up + (at.down - at.up) * 0.8;
  const wrong = [["lower", put(middle, at.down)], ["left", sides[0] > 0.25 && put(at.left, low)], ["right", sides[1] > 0.25 && put(at.right, low)]];
  for (const [side, p] of wrong) {
    if (!p || !see(p)) continue;
    const q = cut.findLast((q) => q.side === side);
    if (q && now - q.to < STEP * 1.5) q.to = now;
    else cut.push({ side, from: now, to: now });
  }
});
(async () => {
  await F.load();
  if (FACES) {
    const faces = FACES.map((t) => {
      [now, frame, shown] = [t, new Map(), null];
      F.reset(x);
      film.render(x, t);
      return shown;
    });
    return console.log(JSON.stringify(faces));
  }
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
  for (const q of cut) console.log(`${"person".padEnd(13)}${q.from.toFixed(2)}–${Math.min(q.to + STEP, F.film.seconds).toFixed(2)} s the ${q.side} edge of the recording is in the picture  << larger, lower, or behind something (then covered: true)`);
  if (!all.size) return; // a film without such characters
  if (!list.length) console.log(`${"parts".padEnd(13)}${[...all].join(", ")}: complete whenever in the picture`);
  for (const q of list) console.log(`${"parts".padEnd(13)}${q.from.toFixed(2)}–${Math.min(q.to + STEP, F.film.seconds).toFixed(2)} s ${q.who} has no "${q.part}"  << it is on the list, but not drawn`);
})();
