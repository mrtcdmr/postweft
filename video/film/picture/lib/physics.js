// things that fall, bump into each other and pile up (python3 make.py add physics). It is all worked out before the first
// frame; the film then looks up where everything is, so a picture still depends on nothing but its time.
// At the top of a scene file, in pixels and seconds:
//   const coins = F.physics("coins", { from: "drop", seconds: 5, still: [{ x: 540, y: 1560, w: 1400, h: 80 }],
//     move: [{ x: 300, y: -80, r: 46, vx: 200, after: 0.2 }, { x: 700, y: -90, w: 120, h: 80, turn: 0.4, spin: 3 }] })
// and while drawing: for (const b of coins(t)) { x.save(); x.translate(b.x, b.y); x.rotate(b.turn); …; x.restore(); }
// Every b also has what was written for it, and i, its number. Moments when something hits are in the sound: hits("coins")
//   still, move: w and h (corner: how round), r, or points [[x, y], …] around its middle (their hull counts); still also
//     line: [[x, y], …], a ground that is not flat. bounce 0…1 (0.25), grip 0…1.5 (0.6), heavy 1
//   gravity 2600 (more: smaller things) or [to the right, down], push: [{ at: 1.2, x, y, reach: 600, speed: 1800 }] blows them
//     away from that point, back: true plays it backwards: what fell apart comes together and is complete at the end
const { clamp, lerp } = require("./m");
const HZ = 120,
  K = 100; // pixels in one metre of the engine
const all = new Map();
let engine = null;
function physics(name, spec) {
  if (all.has(name)) throw new Error(`physics: "${name}" is there twice`);
  const o = { spec, name };
  all.set(name, o);
  const look = (t) => {
    if (!o.way) throw new Error(`physics "${name}": set it up at the top of the scene file, not while drawing`);
    const n = o.steps - 1,
      s = clamp((spec.back ? spec.seconds - (t - o.from) : t - o.from) * HZ, 0, n),
      i = Math.min(n - 1, Math.floor(s)),
      u = s - i,
      out = [];
    spec.move.forEach((b, k) => {
      if (s < (b.after || 0) * HZ - 1e-6) return;
      const [p, q] = [(i * o.count + k) * 3, ((i + 1) * o.count + k) * 3].map((v) => o.way.subarray(v, v + 3));
      out.push({ ...b, i: k, x: lerp(p[0], q[0], u), y: lerp(p[1], q[1], u), turn: lerp(p[2], q[2], u) });
    });
    return out;
  };
  Object.defineProperty(look, "hits", { get: () => o.hits });
  return look;
}
function shape(R, b, name) {
  const d = R.ColliderDesc;
  let c;
  if (b.r) c = d.ball(b.r / K);
  else if (b.points) c = d.convexHull(Float32Array.from(b.points.flat().map((v) => v / K)));
  else if (b.line) c = d.polyline(Float32Array.from(b.line.flat().map((v) => v / K)));
  else if (b.w && b.h) {
    const r = Math.min(b.corner || 0, b.w / 2 - 0.5, b.h / 2 - 0.5) / K;
    c = r ? d.roundCuboid(b.w / 2 / K - r, b.h / 2 / K - r, r) : d.cuboid(b.w / 2 / K, b.h / 2 / K);
  }
  if (!c) throw new Error(`physics "${name}": a thing needs r, w and h, or points: ${JSON.stringify(b).slice(0, 90)}`);
  return c.setRestitution(b.bounce ?? 0.25).setFriction(b.grip ?? 0.6).setDensity(b.heavy ?? 1);
}
const size = (b) => b.r || (b.points ? Math.max(...b.points.map((p) => Math.hypot(...p))) : Math.hypot(b.w, b.h) / 2);
function work(o, at, R) {
  const { spec, name } = o,
    { still = [], move, seconds, gravity = 2600, push = [] } = spec;
  if (!(seconds > 0) || !move?.length) throw new Error(`physics "${name}" needs seconds and at least one thing in move`);
  o.from = at(spec.from ?? 0);
  const [gx, gy] = [].concat(gravity).length > 1 ? gravity : [0, gravity],
    world = new R.World({ x: gx / K, y: gy / K }),
    body = (d, b) => world.createRigidBody(d.setTranslation((b.x || 0) / K, (b.y || 0) / K).setRotation(b.turn || 0));
  world.timestep = 1 / HZ;
  for (const b of still) world.createCollider(shape(R, b, name), body(R.RigidBodyDesc.fixed(), b));
  const bodies = move.map((b) => {
    const d = R.RigidBodyDesc.dynamic().setLinvel((b.vx || 0) / K, (b.vy || 0) / K).setAngvel(b.spin || 0).setCcdEnabled(true),
      q = body(d, b);
    world.createCollider(shape(R, b, name), q);
    if (b.after) q.setEnabled(false);
    return q;
  });
  [o.count, o.steps] = [move.length, Math.round(seconds * HZ) + 1];
  o.way = new Float32Array(o.steps * o.count * 3);
  const turns = move.map((b) => b.turn || 0),
    knocks = [];
  let was = null;
  for (let s = 0; s < o.steps; s++) {
    const now = s / HZ;
    if (s) {
      move.forEach((b, k) => b.after && !bodies[k].isEnabled() && now >= b.after - 1e-9 && bodies[k].setEnabled(true));
      for (const p of push)
        if (Math.round(p.at * HZ) === s)
          bodies.forEach((q) => {
            const c = q.translation(),
              [dx, dy] = [c.x - p.x / K, c.y - p.y / K],
              d = Math.hypot(dx, dy) || 1e-6,
              v = ((p.speed ?? 1800) / K) * Math.max(0, 1 - (d * K) / (p.reach ?? 800));
            q.setLinvel({ x: q.linvel().x + (dx / d) * v, y: q.linvel().y + (dy / d) * v }, true);
          });
      was = bodies.map((q) => [q.linvel().x, q.linvel().y, q.angvel()]);
      world.step();
    }
    bodies.forEach((q, k) => {
      const c = q.translation(),
        v = q.linvel(),
        r = q.rotation();
      turns[k] += Math.atan2(Math.sin(r - turns[k]), Math.cos(r - turns[k])); // the engine starts again after half a turn
      o.way.set([c.x * K, c.y * K, turns[k]], (s * o.count + k) * 3);
      if (!s || !q.isEnabled()) return;
      // how much its speed changed beyond what gravity does to it: that is a hit
      const [ax, ay, w] = was[k],
        d = Math.hypot(v.x - ax - gx / K / HZ, v.y - ay - gy / K / HZ) * K + Math.abs(q.angvel() - w) * size(move[k]) * 0.4;
      if (d > 60 && c.y * K > -size(move[k])) knocks.push({ s, i: k, id: move[k].id, x: c.x * K, y: c.y * K, d });
    });
  }
  world.free();
  // what bumps into each other above the picture, before it comes in, is not heard. One sound for one hit: of two things that meet, and of one thing that trembles as it lands, the strongest moment counts
  const most = Math.max(1, ...knocks.map((h) => h.d)),
    near = (a, b) => a.i === b.i || Math.hypot(a.x - b.x, a.y - b.y) < (size(move[a.i]) + size(move[b.i])) * 1.15,
    kept = [];
  for (const h of knocks.sort((a, b) => b.d - a.d)) if (h.d > most * 0.03 && !kept.some((q) => Math.abs(q.s - h.s) < HZ * 0.06 && near(q, h))) kept.push(h);
  o.hits = kept
    .map(({ s, i, id, x, y, d }) => ({ t: o.from + (spec.back ? seconds - s / HZ : s / HZ), force: d / most, x, y, i, id }))
    .sort((a, b) => a.t - b.t);
}
async function ready(at) {
  if (!all.size) return;
  if (!engine) {
    try {
      engine = require("@dimforge/rapier2d-deterministic-compat");
    } catch {
      throw new Error("things that fall need their engine: python3 make.py add physics");
    }
    await engine.init();
  }
  for (const o of all.values()) if (!o.way) work(o, at, engine);
}
module.exports = { physics, ready, all };
