// what comes out of it: written, drawn, filmed, published. The feed moves on every beat, and every post gets its heart
const F = require("../base");
const { W, H, C, M, Y } = F;
const { wall, post, POSTS } = require("./world");
const { E } = M;
const T0 = F.at("turn+2");
const SW = 640,
  SH = 1366; // the screen of the phone
const WORDS = ["yazar,", "çizer,", "çeker,", "paylaşır."];
const FEED = [POSTS.text, POSTS.picture, POSTS.video, (u) => post("other", "picture", { ground: C.glow, body: C.red, steam: C.ink, u })];
const STEP = 0.5;
function screen(t) {
  const c = (screen.c ||= F.createCanvas(SW, SH)),
    x = c.getContext("2d"),
    u = t - T0,
    k = Math.min(3, Math.floor(u / STEP + 1e-6)),
    pos = k + E.outX(M.clamp((u - k * STEP) / 0.3)) - 1, // moves on at every beat
    ph = SW + 190;
  x.fillStyle = "#FBF6EA";
  x.fillRect(0, 0, SW, SH);
  for (let i = 0; i < 5; i++) {
    const y = 210 + (i - Math.max(0, pos)) * ph - (pos < 0 ? -120 * -pos : 0);
    if (y > SH || y < -ph) continue;
    const seen = u - i * STEP;
    // who posts: a round picture and a line, nobody in particular
    x.fillStyle = [C.red, C.brass, "#2A4A46"][i % 3];
    x.beginPath();
    x.arc(62, y - 44, 28, 0, M.TAU);
    x.fill();
    x.fillStyle = "rgba(30,23,19,.75)";
    x.beginPath();
    x.roundRect(108, y - 58, 170, 14, 7);
    x.fill();
    x.fillStyle = "rgba(30,23,19,.28)";
    x.beginPath();
    x.roundRect(108, y - 34, 110, 11, 6);
    x.fill();
    x.drawImage(FEED[i % 4](Math.max(0, seen + 0.55)), 0, y, SW, SW);
    x.fillStyle = "rgba(30,23,19,.3)";
    x.beginPath();
    x.roundRect(108, y + SW + 34, 300 - (i % 2) * 70, 13, 7);
    x.fill();
    // the heart under the post turns red when the big one has popped
    F.lottie(x, "heart.json", 9, 62, y + SW + 40, 74, { colors: { "#FF595E": seen > 0.22 ? C.red : "#CFC5B2" } });
    F.lottie(x, "heart.json", seen - 0.14, SW / 2, y + SW / 2, 470, { colors: { "#FF595E": i % 2 ? "#FBF1DD" : C.red } });
  }
  x.fillStyle = "#FBF6EA";
  x.fillRect(0, 0, SW, 96);
  x.fillStyle = "rgba(30,23,19,.12)";
  x.fillRect(0, 95, SW, 2);
  return c;
}
module.exports = (x, t) => {
  const u = t - T0;
  wall(x, 9000 - u * 90, { ground: C.brass, warp: "rgba(30,23,19,.16)", light: 0.9 });
  // four words, one on every beat; they stay
  const f = (s) => Y.font("head", s, 800),
    size = Y.fit("çeker, paylaşır.", f, 150, 930);
  [[0, 1], [2, 3]].forEach((row, j) => {
    const { r, W: w } = Y.wordsLine(row.map((i) => ({ w: WORDS[i] })), f(size), 1.05);
    r.forEach((q, i) => {
      const v = u - row[i] * STEP;
      if (v < 0) return;
      const e = E.outB(M.clamp(v / 0.2), 2.2);
      x.save();
      x.translate(W / 2 - w / 2 + q.x + q.wd / 2, 300 + j * size * 1.02);
      x.scale(0.7 + 0.3 * e, 0.7 + 0.3 * e);
      Y.text(x, q.w, 0, 0, f(size), C.ink, { al: "center", a: M.clamp(v / 0.05) });
      x.restore();
    });
  });
  const come = E.outB(M.clamp((u + 0.16) / 0.44), 1.1),
    beat = Math.exp(-7 * (u % STEP));
  F.three(x, { model: "phone", x: W / 2, y: M.lerp(2300, 1135, come), h: 1330, turn: M.lerp(-0.75, 0.42, E.ioQ(M.clamp(u / 2))) , tilt: 0.1 - 0.035 * beat, roll: M.lerp(0.09, -0.05, M.clamp(u / 2)), k: 1 + 0.018 * beat, screen: screen(t) }, { shadow: { wall: -190, a: 0.4, soft: 44, col: "#2B1703" }, light: [-0.6, 0.8, 1.1] });
};
