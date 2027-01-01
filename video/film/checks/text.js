// node text.js [step] — looks at the film as a viewer on a phone does, every `step` seconds, and finds
// words that are too small, cut by the edge, under the buttons of social apps, hidden, or half over another thing;
// titles that always stand in the same place; lines that are gone before they can be read; and a ground that ends inside the picture.
const layout = require("../picture/lib/layout-audit");
const F = require("../picture/base"),
  film = require("../picture/film");
const { W, H, TALL } = F,
  STEP = +process.argv[2] || 0.25,
  PHONE = 390 / W, // the film in the feed of a phone held upright
  SMALL = TALL ? 11 : 9, // smaller than this is hard to read there: 31 px in a tall film, 44 px in a wide one
  UI = F.CLEAR; // the part that the apps leave free
let t = 0,
  words = [], // the words of this frame
  grounds = [], // large pictures and rectangles that almost fill it
  sheets = []; // where every large picture lies: a ground can be laid from several sheets of the same one
const seen = [];
const note = (row, s, wrong, least = STEP) => {
  // Split disjoint occurrences into separate intervals instead of merging 5s and 35s into 5–35s!
  const q = seen.findLast((item) => item.row === row && item.wrong === wrong && item.s === s);
  if (q && t - q.to <= STEP * 1.5 + 1e-6) q.to = t;
  else seen.push({ row, wrong, s, from: t, to: t, least });
};
// Letters are heard but not drawn, so that the picture shows what lies behind them. Outlines are drawn: a halo helps.
const clips = new WeakMap();
const clipState = (x) => {
  let s = clips.get(x);
  if (!s) clips.set(x, (s = { stack: [], box: [0, 0, W, H], pend: null, pure: true }));
  return s;
};
const addClipRect = (x, a, b, w, h) => {
  const s = clipState(x);
  if (!s.pure) return;
  const m = x.getTransform(),
    at = (u, v) => [m.a * u + m.c * v + m.e, m.b * u + m.d * v + m.f],
    pts = [at(a, b), at(a + w, b), at(a, b + h), at(a + w, b + h)],
    box = [
      Math.min(...pts.map((p) => p[0])),
      Math.min(...pts.map((p) => p[1])),
      Math.max(...pts.map((p) => p[0])),
      Math.max(...pts.map((p) => p[1])),
    ];
  s.pend = s.pend
    ? [Math.min(s.pend[0], box[0]), Math.min(s.pend[1], box[1]), Math.max(s.pend[2], box[2]), Math.max(s.pend[3], box[3])]
    : box;
};
{
  const P = Object.getPrototypeOf(F.createCanvas(1, 1).getContext("2d")),
    { save, restore, beginPath, rect, roundRect, clip, moveTo, lineTo, arc, ellipse, fill, strokeText, fillRect, drawImage } = P;
  const word = (x, s, px, py, col, line) => {
    const w = x.measureText(s).width,
      back = x.textAlign === "center" ? w / 2 : x.textAlign === "right" ? w : 0;
    look(x, s, px - back, py, w, +/([\d.]+)px/.exec(x.font)[1], col, line);
  };
  P.save = function () {
    const s = clipState(this);
    s.stack.push([...s.box]);
    return save.call(this);
  };
  P.restore = function () {
    const s = clipState(this);
    if (s.stack.length) s.box = s.stack.pop();
    s.pend = null;
    s.pure = true;
    return restore.call(this);
  };
  P.beginPath = function () {
    const s = clipState(this);
    s.pend = null;
    s.pure = true;
    return beginPath.call(this);
  };
  P.rect = function (a, b, w, h) {
    addClipRect(this, a, b, w, h);
    return rect.call(this, a, b, w, h);
  };
  if (roundRect)
    P.roundRect = function (a, b, w, h, ...q) {
      addClipRect(this, a, b, w, h);
      return roundRect.call(this, a, b, w, h, ...q);
    };
  for (const [k, fn] of [["moveTo", moveTo], ["lineTo", lineTo], ["arc", arc], ["ellipse", ellipse]])
    if (fn)
      P[k] = function (...q) {
        const s = clipState(this);
        s.pure = false;
        s.pend = null;
        return fn.apply(this, q);
      };
  P.clip = function (...q) {
    const s = clipState(this);
    if (!q.length && s.pure && s.pend)
      s.box = [Math.max(s.box[0], s.pend[0]), Math.max(s.box[1], s.pend[1]), Math.min(s.box[2], s.pend[2]), Math.min(s.box[3], s.pend[3])];
    return clip.apply(this, q);
  };
  P.fillText = function (s, px, py) {
    word(this, String(s), px, py, this.fillStyle);
  };
  P.strokeText = function (s, px, py, ...q) {
    word(this, String(s), px, py, this.strokeStyle, true);
    return strokeText.call(this, s, px, py, ...q);
  };
  P.fill = function (p, ...q) {
    const g = F.Y.shapes.get(p); // letters drawn as shapes
    if (g) return look(this, g.s, g.x, 0, g.w, g.size, this.fillStyle);
    return p === undefined ? fill.call(this) : fill.call(this, p, ...q);
  };
  P.fillRect = function (a, b, w, h) {
    ground(this, a, b, w, h);
    return fillRect.call(this, a, b, w, h);
  };
  P.drawImage = function (c, ...q) {
    const [a, b, w = c.width, h = c.height] = q.length > 4 ? q.slice(4) : q;
    ground(this, a, b, w, h, c);
    return drawImage.call(this, c, ...q);
  };
}
const rgb = (c) => {
  const m = /^#(..)(..)(..)/.exec(c) || /^rgba?\((\d+), ?(\d+), ?(\d+)/.exec(c);
  return m && m.slice(1).map((v) => parseInt(v, c[0] === "#" ? 16 : 10));
};
const light = (c) => {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
};
function look(x, s, left, py, w, size, col, line) {
  const m = x.getTransform(),
    a = x.globalAlpha * (/^rgba/.test(col) ? +/([\d.]+)\)$/.exec(col)[1] : 1);
  if (a < 0.6 || !s.trim() || x.canvas.width !== W || x.canvas.height !== H) return; // the screen of a phone is a small canvas
  const at = (u, v) => [m.a * u + m.c * v + m.e, m.b * u + m.d * v + m.f],
    box = [at(left, py - size * 0.7), at(left + w, py - size * 0.7), at(left, py), at(left + w, py)],
    X = box.map((p) => p[0]),
    Y = box.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)];
  const cb = x.canvas.width === W && x.canvas.height === H ? clipState(x).box : [0, 0, W, H];
  if (x1 <= Math.max(0, cb[0]) + 1 || x0 >= Math.min(W, cb[2]) - 1 || y1 <= Math.max(0, cb[1]) + 1 || y0 >= Math.min(H, cb[3]) - 1) return;
  const px = size * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)),
    k = px * PHONE;
  const p = {
    s,
    x: x0,
    x1,
    y0,
    y: y1,
    w: x1 - x0,
    px,
    k,
    col,
    clip: [...cb],
    line: !!line,
    caption: F.K.captions.on,
    spot: (u, v) => at(left + w * u, py - size * (0.04 + 0.62 * v)),
  };
  const twin = words.findIndex((q) => q.s === s && Math.hypot(q.x - x0, q.y - y1) < px * 0.2); // a shadow, drawn first
  if (twin < 0) words.push(p);
  else words[twin] = { ...p, line: words[twin].line && p.line };
}
// Merge per-letter draws on the same baseline into readable words/lines before checking bounds & contrast
function groupWords(list) {
  const sorted = [...list].sort((a, b) => a.y - b.y || a.x - b.x);
  const out = [];
  for (const p of sorted) {
    const prev = out[out.length - 1];
    const sameClip = !prev?.clip || !p.clip || prev.clip.every((v, i) => Math.abs(v - p.clip[i]) < 2);
    const sameRow =
      prev &&
      sameClip &&
      Math.abs(p.y - prev.y) < Math.min(p.px, prev.px) * 0.35 &&
      Math.abs(p.px - prev.px) / Math.max(p.px, prev.px) < 0.2;
    const gap = prev ? p.x - prev.x1 : Infinity;
    const canJoin = sameRow && gap > -p.px * 0.4 && gap < p.px * 1.4 && (prev.s.length <= 2 || p.s.length <= 2 || prev._joined);
    if (canJoin) {
      const sep = gap > p.px * 0.18 ? " " : ""; // a space is about a quarter of the size, letters stand closer
      prev.s += sep + p.s;
      prev.x1 = Math.max(prev.x1, p.x1);
      prev.y0 = Math.min(prev.y0, p.y0);
      prev.y = Math.max(prev.y, p.y);
      prev.w = prev.x1 - prev.x;
      prev.px = Math.min(prev.px, p.px);
      prev.k = Math.min(prev.k, p.k);
      prev.line = prev.line && p.line;
      prev._joined = true;
      const [bx0, by0, bw, bh] = [prev.x, prev.y0, prev.w, prev.y - prev.y0];
      prev.spot = (u, v) => [bx0 + bw * u, by0 + bh * (1 - v)];
    } else {
      out.push({ ...p });
    }
  }
  return out;
}
function checkBounds(p) {
  const cb = p.clip || [0, 0, W, H];
  const wrong =
    p.x < Math.max(0, cb[0]) - 2 || p.x1 > Math.min(W, cb[2]) + 2 || p.y0 < Math.max(0, cb[1]) - 2 || p.y > Math.min(H, cb[3]) + 2
      ? "cut by the edge"
      : p.k < SMALL
        ? `only ${p.k.toFixed(0)} px high on a phone`
        : TALL &&
            (p.y0 < H * UI.top ||
              p.y > H * UI.bottom ||
              (UI.side && (p.x < W * UI.side || p.x1 > W * (1 - UI.side))) ||
              (p.y > H * 0.45 && p.x1 > W * 0.88 && p.w < W * 0.8))
          ? `may lie under the ${UI.side ? "caption and button of the ad" : "buttons of social apps"}`
          : "";
  if (wrong) note("text", `"${p.s}"`, wrong);
}
// do the words lie on one calm surface that is lighter or darker than they are?
function behind(p, d) {
  const c = rgb(p.col),
    n = Math.max(8, Math.min(90, Math.round((p.w / p.px) * 6))),
    dots = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 6; j++) {
      const [u, v] = p.spot((i + 0.5) / n, (j + 0.5) / 6).map(Math.round);
      if (u < 0 || v < 0 || u >= W || v >= H) continue;
      const k = (v * W + u) * 4;
      dots.push([d[k], d[k + 1], d[k + 2]]);
    }
  if (!c || !dots.length) return;
  const L = light(c),
    share = (f) => dots.filter(f).length / dots.length,
    mid = [0, 1, 2].map((i) => dots.map((q) => q[i]).sort((a, b) => a - b)[dots.length >> 1]);
  const near = (k) => share((q) => Math.max(L, light(q)) / Math.min(L, light(q)) < k),
    other = share((q) => Math.max(...q.map((v, i) => Math.abs(v - mid[i]))) > 70);
  if (near(1.7) > 0.12)
    note("text", `"${p.s}"`, `is ${near(1.7) > 0.6 ? "" : "partly "}hidden: covered, or as light or dark as its ground`, 0.5);
  else if (other > 0.2 && near(2.6) > 0.12) note("text", `"${p.s}"`, "lies half over another thing", 0.5);
}
// a ground that nearly fills the picture but not quite: the world ends there
function ground(x, a, b, w, h, image) {
  if (x.canvas.width !== W || x.canvas.height !== H || x.globalAlpha < 0.9) return;
  const m = x.getTransform(),
    d = m.a * m.d - m.b * m.c;
  if (Math.abs(w * h * d) < W * H * 0.7) return;
  if (image) {
    const at = [[a, b], [a + w, b], [a, b + h], [a + w, b + h]].map(([u, v]) => [m.a * u + m.c * v + m.e, m.b * u + m.d * v + m.f]),
      [X, Y] = [0, 1].map((k) => at.map((p) => p[k]));
    sheets.push({ image, l: Math.min(...X), r: Math.max(...X), t: Math.min(...Y), b: Math.max(...Y) });
  }
  const gap = { left: 0, right: 0, top: 0, bottom: 0 };
  for (let i = 0; i <= 4; i++)
    for (const [side, u, v] of [["left", 0, (H * i) / 4], ["right", W, (H * i) / 4], ["top", (W * i) / 4, 0], ["bottom", (W * i) / 4, H]]) {
      const p = (m.d * (u - m.e) - m.c * (v - m.f)) / d,
        q = (m.a * (v - m.f) - m.b * (u - m.e)) / d,
        [l, r, o, n] = [Math.min(a, a + w), Math.max(a, a + w), Math.min(b, b + h), Math.max(b, b + h)];
      const far = Math.max(l - p, p - r, o - q, q - n) * Math.sqrt(Math.abs(d)); // how far that point is outside
      gap[side] = Math.max(gap[side], far);
    }
  const max = Math.max(...Object.values(gap));
  if (max > 2 && max < Math.max(W, H) * 0.08) grounds.push({ gap, image });
}
function edges({ gap, image }, d) {
  const goes = (u, v) => sheets.some((s) => s.image === image && u >= s.l && u <= s.r && v >= s.t && v <= s.b), // on with the next sheet
    middle = { left: [1, H / 2], right: [W - 1, H / 2], top: [W / 2, 1], bottom: [W / 2, H - 1] };
  const pixel = (u, v) => {
    const k = (Math.min(H - 1, Math.max(0, Math.round(v))) * W + Math.min(W - 1, Math.max(0, Math.round(u)))) * 4;
    return [d[k], d[k + 1], d[k + 2]];
  };
  const open = Object.keys(gap).filter((side) => {
    if (gap[side] <= 2 || (image && goes(...middle[side]))) return false;
    let n = 0; // is there really a border to be seen? Something in front may hide it
    for (let i = 1; i < 24; i++) {
      const s = i / 24,
        go = gap[side] + W * 0.03,
        [o, q] = {
          left: [pixel(1, H * s), pixel(go, H * s)],
          right: [pixel(W - 2, H * s), pixel(W - go, H * s)],
          top: [pixel(W * s, 1), pixel(W * s, go)],
          bottom: [pixel(W * s, H - 2), pixel(W * s, H - go)],
        }[side];
      if (Math.max(...o.map((v, j) => Math.abs(v - q[j]))) > 8) n++;
    }
    return n > 12;
  });
  if (open.length) note("ground", "", `ends inside the picture (${open.join(", ")})`, 0);
}
// the title of a frame is its largest line; words that pop in one by one belong together
const titles = [];
function title() {
  const top = words.filter((p) => p.k >= SMALL * 1.3 && !p.caption).sort((a, b) => b.px - a.px)[0];
  if (!top) return;
  const row = words
      .filter((p) => Math.abs(p.y - top.y) < top.px * 0.35 && p.px > top.px * 0.8)
      .sort((a, b) => a.x - b.x)
      .map((p) => p.s)
      .join(" "),
    q = titles[titles.length - 1];
  if (q && (row.startsWith(q.s) || q.s.startsWith(row))) Object.assign(q, { to: t }, row.length > q.s.length && { s: row, y: top.y, px: top.px });
  else titles.push({ s: row, y: top.y, px: top.px, from: t, to: t });
}
// Is there time to read? Every line of three words or more, from its first word until it goes. The lines of one title are
// read one after the other. What is spoken at the same moment is heard as well and needs no time of its own.
const lines = [];
function read() {
  for (const p of words) {
    if (p.caption || p.k < SMALL * 1.3) continue;
    const s = p.s.trim(),
      q = lines.findLast((l) => t - l.to < STEP * 1.5 + 0.1 && (l.s.startsWith(s) || s.startsWith(l.s)) && l.to < t);
    if (q) Object.assign(q, { to: t }, s.length > q.s.length && { s, y: p.y, px: p.px, loose: p._joined });
    else if (!lines.some((l) => l.s === s && l.to === t)) lines.push({ s, from: t, to: t, y: p.y, px: p.px, loose: p._joined });
  }
}
function unread() {
  const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean),
    spoken = (q) => {
      const said = new Set(Object.values(F.L).filter((l) => l.voice && l.t < q.to + 1 && l.end > q.from - 1).flatMap((l) => plain(l.text ?? l.words.map((w) => w.w).join(" ")))),
        w = plain(q.s);
      return w.filter((v) => said.has(v)).length > w.length * 0.6;
    };
  const blocks = [],
    tight = (v) => plain(v).join(""),
    script = new Set(Object.values(F.L).flatMap((l) => plain(l.words.map((w) => w.w).join(" "))));
  // letters drawn one by one are a line when the script knows its words; while they fly about, they spell nothing
  for (const q of lines.filter((l) => tight(l.s).length > 1 && (!l.loose || plain(l.s).every((w) => script.has(w))))) {
    const b = blocks.findLast((v) => Math.abs(v.to - q.to) < 0.3 && q.from - v.last < 1.2 && Math.abs(q.px / v.px - 1) < 0.1 && Math.abs(q.y - v.y) < 1.5 * q.px);
    if (b) Object.assign(b, { s: q.y < b.y ? `${q.s} ${b.s}` : `${b.s} ${q.s}`, last: q.from, to: Math.max(b.to, q.to), y: q.y });
    else blocks.push({ ...q, last: q.from });
  }
  const shard = (b) => blocks.some((v) => v.to - v.from > b.to - b.from && tight(v.s).includes(tight(b.s))); // a name that is being put together
  for (const b of blocks) {
    const has = Math.min(b.to + STEP, F.film.seconds) - b.from,
      need = 1 + 0.045 * [...b.s].length;
    const w = plain(b.s);
    if (w.length > 2 && has < need * 0.7 && !shard(b) && !spoken(b))
      seen.push({ row: "reading", s: `"${b.s}"`, from: b.from, to: b.to, least: 0, wrong: `there for ${has.toFixed(1)} s, a first reader needs about ${need.toFixed(1)} s: fewer words or more time` });
  }
}
(async () => {
  await F.load();
  const x = F.createCanvas(W, H).getContext("2d", { willReadFrequently: true });
  for (; t < F.film.seconds; t += STEP) {
    [words, grounds, sheets] = [[], [], []];
    clips.delete(x);
    layout.beginFrame();
    film.render(x, t);
    const contacts = layout.endFrame();
    F.reset(x);
    if (F.play.changing) continue; // in the middle of a transition
    for (const { row, name, reason } of contacts)
      note(row, name, reason, STEP);
    if (words.length || grounds.length) {
      words = groupWords(words);
      for (const [a, b] of layout.textCollisions(words))
        note("text", `"${a}" / "${b}"`, "overlapping text", STEP);
      const d = x.getImageData(0, 0, W, H).data;
      for (const p of words) {
        checkBounds(p);
        if (!p.line) behind(p, d);
      }
      for (const g of grounds) edges(g, d);
      title();
      read();
    }
  }
  unread();
  const sec = (a, b) => `${a.toFixed(2)}–${Math.min(b + STEP, F.film.seconds).toFixed(2)} s`;
  const list = seen.filter((q) => q.to - q.from >= q.least);
  const print = (row, fine) => {
    const own = list.filter((q) => q.row === row);
    if (!own.length) console.log(row.padEnd(13) + fine);
    for (const q of own.slice(0, 20)) console.log(row.padEnd(13) + [sec(q.from, q.to), q.s].join(" ").trim() + "  << " + q.wrong);
  };
  print("text", "all of it is large enough, in view and on a calm ground");
  const long = titles.filter((q) => q.to - q.from >= 0.5);
  for (let i = 0, j; i < long.length; i = j) {
    for (j = i + 1; j < long.length; j++)
      if (Math.abs(long[j].y - long[i].y) > H * 0.03 || Math.abs(Math.log(long[j].px / long[i].px)) > 0.25) break;
    if (j - i < 4) continue;
    console.log(`text         ${sec(long[i].from, long[j - 1].to)} ${j - i} titles in a row stand at the same height and size  << let the words change with the shot`);
  }
  print("reading", "there is time to read every line");
  print("ground", "reaches past the frame everywhere");
  for (const row of ["contact", "layout"])
    if (list.some((q) => q.row === row)) print(row, "");
})();
