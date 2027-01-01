// what the scenes share: the way of the ball, the strings that stand in it, the camera, the wall, and the posts
const F = require("../base");
const { W, H, C, M, T, Y } = F;
const R = 34,
  G = 5200,
  WARP = [200, 540, 880];
// the first words stand on the wall; the dot of the "i" in "fikir" is the ball
const SIZE = 196,
  ROW1 = 590,
  ROW2 = 800;
const word = Y.outline("fikir at.", "head", SIZE, 700, { al: "center" }),
  dot = (() => {
    const parts = word.glyphs[1].d.split(/(?=M)/).map((d) => {
        const n = d.match(/-?\d+(\.\d+)?/g).map(Number),
          xs = n.filter((_, k) => k % 2 === 0),
          ys = n.filter((_, k) => k % 2);
        return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, r: (Math.max(...ys) - Math.min(...ys)) / 2, d };
      }),
      top = parts.reduce((a, b) => (b.y < a.y ? b : a));
    return { x: W / 2 + top.x, y: ROW2 + top.y, r: top.r, stem: new F.Path2D(parts.filter((q) => q !== top).map((q) => q.d).join("")) };
  })();
// every hit: second, x, y of the ball, what is there. The notes of the same seconds are in sound/music.py
const HITS = [
  [1, 400, 1190, "string"],
  [1.5, 690, 1430, "string"],
  [2, 385, 1690, "string"],
  [2.5, 700, 1940, "string"],
  [3, 420, 2180, "string"],
  [3.25, 575, 2310, "bar"],
  [3.5, 690, 2400, "bar"],
  [4, 350, 2700, "post"],
  [4.5, 700, 2940, "string"],
  [5, 690, 3300, "post"],
  [5.5, 390, 3560, "string"],
  [6, 350, 3920, "post"],
  [6.5, 700, 4190, "string"],
  [7, 400, 4440, "bar"],
  [7.25, 510, 4530, "bar"],
  [7.5, 630, 4630, "bar"],
  [7.75, 640, 4740, "bar"],
  [8, 540, 4880, "last"],
];
const HOP = 0.25;
const ball = F.bounce("ball", [[HOP, dot.x, dot.y], ...HITS], { r: R, gravity: G });
const hits = ball.stands.map((s, i) => ({ ...s, kind: s.id, bx: HITS[i][1], by: HITS[i][2] }));
// the camera travels down with the ball, a little late, so that the words at the top can be read
const cam = (t) => M.keys(t, [[0.3, 960], [1, 1050], [1.5, 1270], [2, 1570], [2.5, 1880], [3, 2170], [3.5, 2430], [4, 2740], [4.5, 3020], [5, 3340], [5.5, 3640], [6, 3960], [6.5, 4250], [7, 4500], [7.5, 4720], [8, 4880], [8.4, 4900]]);
// the wall and the three threads that run down it, at camera height cy
function wall(x, cy, { ground = C.paper, warp = "rgba(201,150,59,.42)", light = 1 } = {}) {
  x.fillStyle = ground;
  x.fillRect(0, 0, W, H);
  const p = T.paper(W, H, 5),
    top = cy - H / 2;
  x.save();
  x.globalCompositeOperation = "multiply";
  for (let k = Math.floor(top / H); k * H < top + H; k++) {
    x.save();
    x.translate(0, k * H - top);
    if (k & 1) x.transform(1, 0, 0, -1, 0, H); // every second sheet upside down, so that they meet without a seam
    x.drawImage(p, 0, 0);
    x.restore();
  }
  x.restore();
  const g = x.createRadialGradient(W * 0.32, H * 0.3, 100, W * 0.5, H * 0.5, H * 0.75);
  g.addColorStop(0, `rgba(255,250,238,${0.34 * light})`);
  g.addColorStop(0.55, "rgba(255,250,238,0)");
  g.addColorStop(1, `rgba(60,38,20,${0.2 * light})`);
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  if (warp) for (const X of WARP) thread(x, [[X, -10], [X, H + 10]], warp, 9);
}
// a thread on the wall with its little shadow: points or a function that lays the path
function thread(x, way, col, w = 6, shade = 0.16) {
  const lay = () => {
    x.beginPath();
    if (typeof way === "function") way(x);
    else way.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
  };
  x.save();
  x.lineCap = x.lineJoin = "round";
  x.lineWidth = w;
  if (shade) {
    x.save();
    x.translate(w * 0.7, w * 1.1);
    x.strokeStyle = `rgba(40,24,12,${shade})`;
    lay();
    x.stroke();
    x.restore();
  }
  x.strokeStyle = col;
  lay();
  x.stroke();
  x.restore();
}
// a cup in the middle of a square of side s; its steam are three waves like the threads of the logo
function cup(x, cx, cy, k, { body = C.paper, steam = C.glow, rim = "rgba(30,23,19,.16)", t = 0 } = {}) {
  x.save();
  x.translate(cx, cy);
  x.scale(k, k);
  x.lineCap = "round";
  x.fillStyle = "rgba(30,23,19,.18)";
  x.beginPath();
  x.ellipse(0, 158, 190, 26, 0, 0, M.TAU);
  x.fill();
  x.fillStyle = body;
  x.beginPath();
  x.ellipse(0, 146, 176, 24, 0, 0, M.TAU);
  x.fill();
  x.strokeStyle = body;
  x.lineWidth = 30;
  x.beginPath();
  x.ellipse(136, 30, 54, 50, 0, -1.5, 1.7);
  x.stroke();
  x.beginPath();
  x.moveTo(-140, -50);
  x.lineTo(140, -50);
  x.bezierCurveTo(140, 70, 96, 138, 40, 138);
  x.lineTo(-40, 138);
  x.bezierCurveTo(-96, 138, -140, 70, -140, -50);
  x.fill();
  x.fillStyle = rim;
  x.beginPath();
  x.ellipse(0, -50, 140, 26, 0, 0, M.TAU);
  x.fill();
  x.fillStyle = "#4A2C1A";
  x.beginPath();
  x.ellipse(0, -46, 124, 19, 0, 0, M.TAU);
  x.fill();
  x.strokeStyle = steam;
  x.lineWidth = 15;
  for (const [i, X] of [-62, 0, 62].entries()) {
    x.beginPath();
    for (let q = 0; q <= 30; q++) {
      const u = q / 30,
        y = -92 - u * (150 + 22 * (i === 1)),
        a = X + 17 * Math.sin(u * 6.4 - t * 5 + i * 0.9) * (0.35 + u);
      q ? x.lineTo(a, y) : x.moveTo(a, y);
    }
    x.stroke();
  }
  x.restore();
}
// a post: kind "text", "picture" or "video"; u: seconds since it is there
const PX = 720;
function post(name, kind, { ground, ink = C.ink, accent = C.red, body, steam, u = 9, lines = ["Pazar sabahı", "planımız belli:", "kahve."], h = PX } = {}) {
  const c = (cut[name + h] ||= F.createCanvas(PX, h)),
    x = c.getContext("2d"),
    k = PX / 720;
  x.fillStyle = ground;
  x.fillRect(0, 0, PX, h);
  if (kind === "text") {
    const all = lines.join("").length;
    let left = Math.floor(M.clamp((u - 0.18) / 0.55) * all);
    lines.forEach((l, i) => {
      const f = Y.font("head", i === lines.length - 1 ? 128 : 86, 700),
        part = [...l].slice(0, Math.max(0, left)).join("");
      left -= l.length;
      if (part) Y.text(x, part, 70, h / 2 - 96 + i * 122 + (i === lines.length - 1 ? 22 : 0), f, i === lines.length - 1 ? accent : ink);
    });
  } else {
    x.fillStyle = "rgba(255,255,255,.1)";
    x.beginPath();
    x.arc(PX / 2, h / 2 - 20, 262, 0, M.TAU);
    x.fill();
    cup(x, PX / 2, h / 2 + 66, 1.32 * k, { body, steam, t: kind === "video" ? u : 0.4 });
  }
  if (kind === "video") {
    const g = x.createLinearGradient(0, h - 190, 0, h);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,.45)");
    x.fillStyle = g;
    x.fillRect(0, h - 190, PX, 190);
    x.fillStyle = "rgba(255,255,255,.32)";
    x.beginPath();
    x.roundRect(56, h - 62, PX - 112, 12, 6);
    x.fill();
    x.fillStyle = C.glow;
    x.beginPath();
    x.roundRect(56, h - 62, 12 + (PX - 124) * M.clamp((u % 6) / 2.6), 12, 6);
    x.fill();
    x.fillStyle = "rgba(255,255,255,.95)";
    x.beginPath();
    x.arc(100, h - 118, 40, 0, M.TAU);
    x.fill();
    x.fillStyle = C.ink;
    x.beginPath();
    x.moveTo(88, h - 138);
    x.lineTo(88, h - 98);
    x.lineTo(121, h - 118);
    x.fill();
  }
  return c;
}
const cut = {};
// the back of the cards: a woven pattern, as on playing cards
const BACK = T.memo("card back", () => {
  const c = F.createCanvas(PX, PX),
    x = c.getContext("2d");
  x.fillStyle = C.ink;
  x.fillRect(0, 0, PX, PX);
  x.strokeStyle = "#C9963B";
  x.lineWidth = 7;
  x.beginPath();
  x.roundRect(46, 46, PX - 92, PX - 92, 30);
  x.stroke();
  x.save();
  x.clip();
  x.lineWidth = 11;
  for (let j = -1; j < 13; j++) {
    x.globalAlpha = [0.5, 0.3, 0.3][((j % 3) + 3) % 3];
    x.beginPath();
    for (let i = 0; i <= 60; i++) x[i ? "lineTo" : "moveTo"](i * 12, 40 + j * 56 + 17 * Math.sin(i * 0.33 + (j % 2) * Math.PI));
    x.stroke();
  }
  x.restore();
  return c;
});
const POSTS = {
  text: (u) => post("text", "text", { ground: "#FBF6EA", u }),
  picture: (u) => post("picture", "picture", { ground: C.red, body: "#F4E9D3", steam: C.glow, u }),
  video: (u) => post("video", "video", { ground: "#2A4A46", body: C.glow, steam: "#F4E9D3", u }),
};
// what a struck string does: it swings down and up again, less and less
const swing = (u, a = 30, f = 8.5, d = 4.2) => (u < 0 ? 0 : a * Math.exp(-d * u) * Math.sin(M.TAU * f * u));
module.exports = { R, G, HOP, WARP, SIZE, ROW1, ROW2, word, dot, ball, hits, cam, wall, thread, cup, post, POSTS, BACK, swing };
