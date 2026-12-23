// the order of the scenes. from and to are seconds or marks from film.json ("turn+0.5").
// Scenes may overlap: later ones are drawn on top, so a scene can come in over the one before it.
const F = require("./base");
const scenes = [{ from: 0, to: F.film.seconds, draw: require("./scenes/test_card") }];

for (const s of scenes) [s.from, s.to] = [F.at(s.from), F.at(s.to)];
// draws the film at time t. A frame may depend on t only: chunks are rendered apart and out of order.
function render(x, t) {
  F.reset(x);
  x.fillStyle = F.C.paper;
  x.fillRect(0, 0, F.W, F.H);
  for (const s of scenes)
    if (t >= s.from && t < s.to) {
      x.save();
      s.draw(x, t, (t - s.from) / (s.to - s.from));
      x.restore();
      F.reset(x);
    }
  F.T.applyGrain(x, Math.floor(t * F.FPS + 1e-6), 0.04);
}
module.exports = { render, scenes };
