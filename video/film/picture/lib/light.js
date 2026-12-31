// light: the finished picture is dark, and only what a light reaches can be seen. It tells the hour, leads the eye and changes
// with the story, and whatever stands in its way throws a shadow. Call it last, over everything that is lit:
//   F.light(x, {
//     ...F.mood(t, [[0, "night"], ["open", "night"], ["open+1.2", "morning"]]),              // the hour: ambient and sun
//     lights: [
//       { kind: "window", x: 540, y: 700, w: 520, h: 760, turn: -0.3, lean: 0.35 },          // sun through a window on a table
//       { kind: "lamp", x: 300, y: 200, r: 900, color: "#FFC27A", power: 0.9 },
//       { kind: "beam", x: 540, y: 900, to: [540, 200], from: 60, width: 900 },              // out of a book, a door, a projector
//     ],
//     shade: [{ up: 40, draw: (y) => hand(y) }],   // what is `up` above the ground: the higher, the softer and farther its shadow
//   });
// Places and sizes are those of the coordinates that are set: after F.view the lights stand in the world and the camera moves past
// them. The hour (ambient) always fills the picture. A thing never throws its shadow on itself.
// picture = drawing x (ambient + lights that are not blocked) + a little of the light itself, which hangs in the air
const { createCanvas } = require("@napi-rs/canvas");
const M = require("./m");
const { W, H } = require("./frame");
const Q = 4, // the light is worked out on a sheet a quarter as large: it is soft anyway
  w = Math.ceil(W / Q),
  h = Math.ceil(H / Q);
const sum = new Float32Array(w * h * 3),
  hang = new Float32Array(w * h * 3);
const sheets = {};
const sheet = (name) => {
  const c = (sheets[name] ||= createCanvas(w, h)),
    x = c.getContext("2d");
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1;
  x.globalCompositeOperation = "source-over";
  x.filter = "none";
  x.clearRect(0, 0, w, h);
  return [c, x];
};
const rgb = (c) => {
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  if (!m) throw new Error(`light: "${c}" is not a colour like "#FFC27A"`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
};

// the hours of a day and some rooms: ambient is what the shadows look like, sun the colour of the light, air how much of it is seen
const HOURS = {
  night: { ambient: "#1C2A4A", sun: "#5F7FB8", power: 0.35, air: 0.05 },
  "blue hour": { ambient: "#3A4C74", sun: "#8FA9D6", power: 0.4, air: 0.06 },
  dawn: { ambient: "#5E5A78", sun: "#FFAE7A", power: 0.75, air: 0.16 },
  morning: { ambient: "#8E97AB", sun: "#FFE0AE", power: 0.8, air: 0.14 },
  noon: { ambient: "#C4CAD2", sun: "#FFFFFF", power: 0.5, air: 0.03 },
  afternoon: { ambient: "#9C907F", sun: "#FFD08A", power: 0.75, air: 0.1 },
  dusk: { ambient: "#4E3F5E", sun: "#FF8A5C", power: 0.7, air: 0.14 },
  lamp: { ambient: "#3B2A24", sun: "#FFBE73", power: 0.9, air: 0.1 },
  storm: { ambient: "#4A555C", sun: "#A9BCC4", power: 0.3, air: 0.04 },
  stage: { ambient: "#0E0C12", sun: "#FFF1D6", power: 1, air: 0.12 },
};
// the light as a part of the story: hours at seconds or marks; between two of them it changes gently
const mood = (at) => (t, list) => {
  const p = list.map(([s, m]) => {
    const v = typeof m === "string" ? HOURS[m] : m;
    if (!v) throw new Error(`F.mood knows no "${m}"; it has: ${Object.keys(HOURS).join(", ")}`);
    return [at(s), v];
  });
  let i = 0;
  while (i < p.length - 1 && t >= p[i + 1][0]) i++;
  const a = p[i],
    b = p[Math.min(i + 1, p.length - 1)],
    u = a === b ? 0 : M.ss(a[0], b[0], t),
    mix = (k) => "#" + rgb(a[1][k]).map((v, j) => Math.round(M.lerp(v, rgb(b[1][k])[j], u)).toString(16).padStart(2, "0")).join("");
  return { ambient: mix("ambient"), sun: mix("sun"), power: M.lerp(a[1].power, b[1].power, u), air: M.lerp(a[1].air, b[1].air, u) };
};

const DRAW = {
  // everywhere the same, like the sun on an open square; `shade` still cuts shadows out of it
  sun(y, l) {
    y.setTransform(1, 0, 0, 1, 0, 0);
    y.fillStyle = l.c;
    y.fillRect(0, 0, w, h);
  },
  lamp(y, l) {
    const r = l.r ?? W * 0.6,
      g = y.createRadialGradient(l.x, l.y, 0, l.x, l.y, r);
    for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, M.rgba(l.hex, (1 - i / 10) ** (l.fall ?? 2)));
    y.fillStyle = g;
    y.fillRect(l.x - r, l.y - r, 2 * r, 2 * r);
  },
  // light that came through a window: a slanting patch with the shadow of its bars
  window(y, l) {
    const { w: b = W * 0.5, h: d = b * 1.4, turn = -0.25, lean = 0.3, panes: [m, n] = [2, 3], bar = 0.035 } = l;
    y.translate(l.x, l.y);
    y.rotate(turn);
    y.transform(1, 0, lean, 1, 0, 0);
    y.fillStyle = l.c;
    const g = b * bar;
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) y.fillRect(-b / 2 + (i * b) / m + g, -d / 2 + (j * d) / n + g, b / m - 2 * g, d / n - 2 * g);
  },
  // from a gap that is `from` wide to a field that is `width` wide at `to`
  beam(y, l) {
    const [X, Y] = l.to,
      far = Math.hypot(X - l.x, Y - l.y) || 1,
      [nx, ny] = [-(Y - l.y) / far, (X - l.x) / far],
      a = (l.from ?? 40) / 2,
      b = (l.width ?? far * 0.8) / 2,
      g = y.createLinearGradient(l.x, l.y, X, Y);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, M.rgba(l.hex, (1 - i / 8) ** (l.fall ?? 1.2)));
    y.fillStyle = g;
    y.beginPath();
    y.moveTo(l.x + nx * a, l.y + ny * a);
    y.lineTo(X + nx * b, Y + ny * b);
    y.lineTo(X - nx * b, Y - ny * b);
    y.lineTo(l.x - nx * a, l.y - ny * a);
    y.fill();
  },
};
const SOFT = { sun: 0, lamp: 0, window: 14, beam: 26 };

function light(x, { ambient = HOURS.night.ambient, sun = "#FFFFFF", power = 1, air = 0.08, lights = [], shade = [] } = {}) {
  const base = rgb(ambient),
    m = x.getTransform(),
    size = Math.hypot(m.a, m.b),
    into = (y) => y.setTransform(m.a / Q, m.b / Q, m.c / Q, m.d / Q, m.e / Q, m.f / Q);
  for (let i = 0; i < sum.length; i++) sum[i] = base[i % 3];
  hang.fill(0);
  for (const l of lights) {
    if (!DRAW[l.kind]) throw new Error(`light: there is no kind "${l.kind}"; it has: ${Object.keys(DRAW).join(", ")}`);
    const p = (l.power ?? 1) * power;
    if (p <= 0) continue;
    const [one, y] = sheet("one"),
      hex = l.color || sun;
    y.save();
    into(y);
    DRAW[l.kind](y, { ...l, hex, c: hex });
    y.restore();
    // the way from the light to the ground: a shadow falls away from it, farther and softer the higher the thing is
    if (l.shade !== false)
      for (const { up = 0, draw, a: dark = 1 } of shade) {
        const [dim, z] = sheet("dim"),
          [cx, cy] = l.shadow || (l.kind === "lamp" || l.kind === "beam" ? [null, null] : [0.55, 0.8]);
        into(z);
        z.save();
        if (cx !== null) z.translate(cx * up, cy * up);
        else {
          const k = 1 + up / 900; // a lamp is near: the shadow grows away from it
          z.translate(l.x, l.y);
          z.scale(k, k);
          z.translate(-l.x, -l.y);
        }
        draw(z);
        z.restore();
        z.globalCompositeOperation = "destination-out"; // it lies on the ground, never on the thing that throws it
        draw(z);
        y.save();
        y.setTransform(1, 0, 0, 1, 0, 0);
        y.globalCompositeOperation = "destination-out";
        y.globalAlpha = dark;
        const soft = ((2 + up * 0.12) * size) / Q;
        if (soft > 0.3) y.filter = `blur(${soft}px)`;
        y.drawImage(dim, 0, 0);
        y.restore();
      }
    // lights add up as real numbers and are only then brought into what a picture can show, or a bright spot gets coloured rings
    const soft = ((l.soft ?? SOFT[l.kind]) * size) / Q;
    let from = y;
    if (soft > 0.2) {
      from = sheet("soft")[1];
      from.filter = `blur(${soft}px)`;
      from.drawImage(one, 0, 0);
    }
    const d = from.getImageData(0, 0, w, h).data,
      up = l.air ?? 1;
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) {
      if (!d[i + 3]) continue;
      const k = (p * d[i + 3]) / 255;
      for (let c = 0; c < 3; c++) {
        const v = d[i + c] * k;
        sum[j + c] += v;
        hang[j + c] += v * up;
      }
    }
  }
  const over = (data, name) => {
    const [c, y] = sheet(name),
      o = y.createImageData(w, h);
    for (let i = 0, j = 0; j < data.length; i += 4, j += 3) {
      const top = Math.max(data[j], data[j + 1], data[j + 2]),
        k = top > 190 ? (255 - 65 * Math.exp((190 - top) / 65)) / top : 1, // gently towards the brightest there is
        white = top > 255 ? Math.min(0.6, (top - 255) / 900) : 0;
      for (let c = 0; c < 3; c++) o.data[i + c] = M.lerp(data[j + c] * k, 255, white);
      o.data[i + 3] = 255;
    }
    y.putImageData(o, 0, 0);
    return c;
  };
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  x.globalAlpha = 1;
  x.globalCompositeOperation = "multiply";
  x.drawImage(over(sum, "sum"), 0, 0, w, h, 0, 0, w * Q, h * Q);
  if (air > 0 && lights.length) {
    x.globalCompositeOperation = "screen";
    x.globalAlpha = Math.min(1, air);
    x.filter = "none";
    x.drawImage(over(hang, "air"), 0, 0, w, h, 0, 0, w * Q, h * Q);
  }
  x.restore();
}
module.exports = { light, mood, HOURS };
