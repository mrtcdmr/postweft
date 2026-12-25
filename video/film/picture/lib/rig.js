// a character: joints, lengths that never change and the list of its parts. How the parts look is drawn by the film.
//   const hero = F.skeleton("hero", {
//     bones: { back: { len: 90, r: -1.57 }, arm: { on: "back", at: 0.9, len: 52, r: 2.2 }, hand: { on: "arm", len: 46, r: -0.4 } },
//     parts: { body: 0, mouth: 0, hand: 0, stamp: "turn" },   // since when it has them: seconds or a mark, [from, to] if it loses one
//   });
//   const at = { x: 540, y: 1300, k: 2.4 }, J = hero.pose({ back: 0.1 }, { hand: hero.local(at, [700, 900]) });
//   hero.draw(x, t, at, (part) => { part("body", () => …); part("hand", () => …J.hand.x, J.hand.y…); part("stamp", (u) => …); });
const M = require("./m");
let heard = null;
const listen = (fn) => (heard = fn); // checks/parts.js hears who is drawn, and which parts
const turn = (r, x, y) => [Math.cos(r) * x - Math.sin(r) * y, Math.sin(r) * x + Math.cos(r) * y];

// bones: { name: { on, at, len, r } } starts at `at` (0 … 1, normally its end) of the bone it is on, or at x, y of the character;
// r is its angle at rest, measured from that bone (0 is to the right, a positive angle turns clockwise)
function skeleton(name, { bones: list = {}, parts: owned = {} }, second = Number) {
  const bones = {};
  for (const [n, b] of Object.entries(list)) {
    if (b.on && !bones[b.on]) throw new Error(`${name}: "${n}" is on "${b.on}", which has to stand before it in the list`);
    if (!(b.len > 0)) throw new Error(`${name}: "${n}" needs a length`);
    bones[n] = Object.freeze({ at: 1, r: 0, x: 0, y: 0, ...b });
  }
  Object.freeze(bones);
  const parts = {};
  for (const [n, v] of Object.entries(owned)) {
    const [from, to = Infinity] = (Array.isArray(v) ? v : [v]).map(second);
    parts[n] = Object.freeze({ from, to });
  }
  Object.freeze(parts);
  // where every joint is, in units of the character: { arm: { x0, y0, x, y, r } } from its beginning to its end.
  // turns: { arm: 0.3 } turns a bone and everything on it. goals: { hand: [x, y] } or { hand: { to: [x, y], bend: -1 } } leads the
  // end of a bone there by turning it and the bone it is on. A limb never gets longer: what is too far away stays out of
  // reach, and `miss` says by how much, so let the character step closer. bend 1 or -1: the side the elbow points to
  function pose(turns = {}, goals = {}) {
    for (const n of [...Object.keys(turns), ...Object.keys(goals)]) if (!bones[n]) throw new Error(`${name} has no bone "${n}"; it has: ${Object.keys(bones).join(", ")}`);
    const J = {},
      led = {}, // angle that a goal asks for
      miss = {},
      upper = Object.fromEntries(Object.keys(goals).map((n) => [bones[n].on, n]));
    for (const [n, b] of Object.entries(bones)) {
      const p = J[b.on],
        x0 = p ? M.lerp(p.x0, p.x, b.at) : b.x,
        y0 = p ? M.lerp(p.y0, p.y, b.at) : b.y;
      let r = led[n] ?? (p ? p.r : 0) + b.r + (turns[n] || 0);
      if (goals[n] && !p) {
        // a single bone can only point to its goal
        const [X, Y] = goals[n].to || goals[n];
        r = Math.atan2(Y - y0, X - x0);
        miss[n] = Math.abs(Math.hypot(X - x0, Y - y0) - b.len);
      }
      const goal = upper[n] && goals[upper[n]];
      if (goal) {
        const { to = goal, bend = 1 } = Array.isArray(goal) ? {} : goal,
          low = bones[upper[n]],
          a = b.len * low.at,
          dx = to[0] - x0,
          dy = to[1] - y0,
          far = Math.hypot(dx, dy),
          d = M.clamp(far, Math.abs(a - low.len) + 1e-6, a + low.len - 1e-6),
          way = far > 1e-9 ? Math.atan2(dy, dx) : r;
        r = way + bend * Math.acos(M.clamp((a * a + d * d - low.len * low.len) / (2 * a * d), -1, 1));
        led[upper[n]] = Math.atan2(Math.sin(way) * d - Math.sin(r) * a, Math.cos(way) * d - Math.cos(r) * a);
        miss[upper[n]] = Math.abs(far - d) < 1e-5 ? 0 : Math.abs(far - d);
      }
      J[n] = { x0, y0, x: x0 + Math.cos(r) * b.len, y: y0 + Math.sin(r) * b.len, r, ...(n in miss ? { miss: miss[n] } : {}) };
    }
    return J;
  }
  // at: { x, y, k size, r tilt, flip looks the other way, squash -0.25 … 0.25 flat … tall with the same area,
  //       pose what pose() has returned, hide see draw, id if the same character is in the picture twice }
  const shape = ({ k = 1, flip = false, squash = 0 }) => {
    const q = 1 + M.clamp(squash, -0.25, 0.25);
    return [((flip ? -1 : 1) * k) / q, k * q];
  };
  // a point of the picture in units of the character, for goals, and back again
  const local = (at, [X, Y]) => {
    const [kx, ky] = shape(at),
      [x, y] = turn(-(at.r || 0), X - at.x, Y - at.y);
    return [x / kx, y / ky];
  };
  const world = (at, [a, b]) => {
    const [kx, ky] = shape(at),
      [x, y] = turn(at.r || 0, a * kx, b * ky);
    return [at.x + x, at.y + y];
  };
  // draws it. fn calls part(name, draw) for every part of the list, from back to front, in units of the character; draw gets
  // u, 0 … 1 in the first 0.3 s after the part has come. A part is only drawn while the character has it, in every shot and every
  // scene. To put something between its parts, draw the character twice in the same frame. hide: ["mouth"] says that
  // a part cannot be seen here on purpose (the character stands with its back to us)
  function draw(x, t, at, fn) {
    const hide = at.hide || [];
    for (const n of hide) if (!parts[n]) throw new Error(`${name} has no part "${n}"; it has: ${Object.keys(parts).join(", ")}`);
    x.save();
    x.translate(at.x, at.y);
    x.rotate(at.r || 0);
    x.scale(...shape(at));
    heard?.({ who: at.id || name, t, x, joints: Object.values(at.pose || pose()).flatMap((j) => [[j.x0, j.y0], [j.x, j.y]]), due: Object.keys(parts).filter((n) => t >= parts[n].from - 1e-6 && t < parts[n].to && !hide.includes(n)) });
    fn((n, paint) => {
      const p = parts[n];
      if (!p) throw new Error(`${name} has no part "${n}"; it has: ${Object.keys(parts).join(", ")}`);
      if (t < p.from - 1e-6 || t >= p.to || hide.includes(n)) return;
      x.save();
      const u = p.from > 0 ? M.E.outC(M.inv(p.from, p.from + 0.3, t + 1e-6)) : 1; // a little more than 0 in its first frame: it has come
      if (heard) heard({ who: at.id || name, t, x, part: n, paint: () => paint(u) });
      else paint(u);
      x.restore();
    });
    x.restore();
  }
  return Object.freeze({ name, bones, parts, pose, local, world, draw });
}
// a tail, a rope, a scarf: n pieces that are always `len` long together. angle(s) is its direction at s, 0 at the root … 1 at the tip
function chain(x, y, len, angle, n = 24) {
  const list = [{ x, y, r: angle(0) }];
  for (let i = 0; i < n; i++) {
    const r = angle((i + 0.5) / n);
    ((x += (Math.cos(r) * len) / n), (y += (Math.sin(r) * len) / n));
    list.push({ x, y, r });
  }
  return list;
}
module.exports = { skeleton, chain, listen };
