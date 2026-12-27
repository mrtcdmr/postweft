// the order of the scenes. from and to are seconds or marks from film.json ("turn+0.5").
// Scenes may overlap: later ones are drawn on top, so a scene can come in over the one before it, or through a transition:
// { from: "turn", to: "close", draw: require("./scenes/proof"), through: "JacquardWeave", over: 0.9 }
const F = require("./base");
const scenes = [{ from: 0, to: F.film.seconds, draw: require("./scenes/test_card") }];

for (const s of scenes) [s.from, s.to] = [F.at(s.from), F.at(s.to)];
// draws the film at time t. A frame may depend on t only: chunks are rendered apart and out of order.
function render(x, t) {
  F.reset(x);
  x.fillStyle = F.C.paper;
  x.fillRect(0, 0, F.W, F.H);
  F.play(x, t, scenes);
  F.T.applyGrain(x, Math.floor(t * F.FPS + 1e-6), 0.04);
}
module.exports = { render, scenes };
