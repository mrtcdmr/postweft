// the film: which scene is on when. Shot list and reasons are in plan.json
const F = require("./base"),
  S = require("./scenes/morning");
const inside = (t) => t >= F.at("turn") && t < F.at("close");

function render(x, t) {
  F.reset(x);
  x.fillStyle = F.C.paper;
  x.fillRect(0, 0, F.W, F.H);
  x.save();
  (inside(t) ? S.world : S.table)(x, t);
  x.restore();
  F.T.applyGrain(x, Math.floor(t * F.FPS + 1e-6), 0.05);
}
module.exports = {
  render,
  scenes: [
    { from: 0, to: F.at("turn") },
    { from: F.at("turn"), to: F.at("close") },
    { from: F.at("close"), to: F.SEC },
  ],
};
