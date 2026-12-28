// writes build/<work>/hits.json for the sound: when the things of F.physics() and F.bounce() hit something, how hard, and where.
// make.py calls it before the sound if a scene uses one of them; with --check it says where picture and sound differ
const fs = require("fs"),
  path = require("path");
const F = require("./base");
require("./film");
F.load()
  .then(() => {
    const out = {};
    for (const [name, { hits }] of F.physics.all) out[name] = hits.map((h) => ({ t: +h.t.toFixed(4), force: +h.force.toFixed(3), pan: +F.M.clamp((h.x / F.W) * 2 - 1, -1, 1).toFixed(2), x: Math.round(h.x), y: Math.round(h.y), i: h.i, id: h.id }));
    const file = path.join(F.ROOT, "build", F.WORK, "hits.json");
    if (process.argv[2] === "--check") {
      const was = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
      for (const [n, h] of Object.entries(out)) {
        const off = h.filter((q) => q.force > 0.25 && !(was[n] || []).some((p) => Math.abs(p.t - q.t) < 0.03));
        if (off.length) console.log(`<< ${n}: here something lands at ${off.slice(0, 4).map((q) => q.t.toFixed(2)).join(", ")} s, in the sound it does not. One sound serves every shape: use the same numbers for all of them and move the drawing instead, then make the sound again`);
      }
    } else {
      fs.writeFileSync(file, JSON.stringify(out));
      for (const [n, h] of Object.entries(out)) console.log(`${n}: ${h.length} hits from ${h[0]?.t ?? "-"} to ${h.at(-1)?.t ?? "-"} s`);
    }
    process.exit(0);
  })
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
