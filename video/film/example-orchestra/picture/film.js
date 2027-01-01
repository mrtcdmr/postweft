// one idea falls out of its word, plays, and the whole orchestra follows; at the end it is the end of the thread in the logo
const F = require("./base");
const scenes = [
  { from: 0, to: "turn+0.7", draw: require("./scenes/fall") },
  { from: "turn", to: "turn+2", draw: require("./scenes/letters"), through: "PaperTear", over: 0.6, ease: F.E.outQ },
  { from: "turn+2", to: "turn+4", draw: require("./scenes/phone") },
  { from: "turn+4", to: "close", draw: require("./scenes/posts") },
  { from: "close", to: F.film.seconds, draw: require("./scenes/close") },
];
for (const s of scenes) [s.from, s.to] = [F.at(s.from), F.at(s.to)];
function render(x, t) {
  F.reset(x);
  x.fillStyle = F.C.paper;
  x.fillRect(0, 0, F.W, F.H);
  F.play(x, t, scenes);
  F.T.applyGrain(x, Math.floor(t * F.FPS + 1e-6), 0.04);
}
module.exports = { render, scenes };
