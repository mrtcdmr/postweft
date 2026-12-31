// everything the scene is made of, drawn once: the table, the pages, the paper town
const F = require("./base");
const { M, T, rgba, rng, TAU } = F;
const cv = (w, h, f) => {
  const c = F.createCanvas(w, h);
  f(c.getContext("2d"));
  return c;
};
const wood = T.memo("wood", () =>
  cv(1500, 2300, (x) => {
    const r = rng(4);
    for (let i = 0; i < 5; i++) {
      const a = i * 300;
      x.fillStyle = ["#A97C54", "#A2744C", "#AF8259", "#9E7049", "#A87A51"][i];
      x.fillRect(a, 0, 300, 2300);
      for (let k = 0; k < 150; k++) {
        const X = a + r() * 300;
        x.strokeStyle = rgba(r() < 0.6 ? "#5E3C22" : "#D7AE82", 0.05 + r() * 0.14);
        x.lineWidth = 0.8 + r() * 3;
        x.beginPath();
        x.moveTo(X, 0);
        for (let y = 0; y <= 2300; y += 80) x.lineTo(X + M.fbm1(y * 0.0016 + k * 0.37, i * 9) * 46, y);
        x.stroke();
      }
      x.fillStyle = "rgba(40,22,10,.55)";
      x.fillRect(a, 0, 3, 2300);
      x.fillStyle = "rgba(255,220,170,.18)";
      x.fillRect(a + 3, 0, 2, 2300);
    }
    for (let i = 0; i < 26; i++) {
      const X = r() * 1500,
        Y = r() * 2300,
        a = r() * TAU,
        l = 40 + r() * 150;
      x.strokeStyle = rgba("#EBCDA4", 0.22);
      x.lineWidth = 1.2;
      x.beginPath();
      x.moveTo(X, Y);
      x.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l);
      x.stroke();
    }
    for (const [X, Y, R] of [
      [1080, 560, 96],
      [1010, 640, 96],
    ]) {
      x.strokeStyle = "rgba(70,34,12,.30)";
      x.lineWidth = 7;
      x.beginPath();
      x.arc(X, Y, R, 0.4, 5.6);
      x.stroke();
    }
  }),
);
const page = (o) =>
  cv(760, 1020, (x) => {
    x.fillStyle = "#EFE6D3";
    x.fillRect(0, 0, 760, 1020);
    x.globalAlpha = 0.8;
    x.globalCompositeOperation = "multiply";
    x.drawImage(T.paper(760, 1020, o.seed || 3, 1.6), 0, 0);
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
    o.draw(x);
  });
const lines = (x, X, Y, w, n) => {
  const r = rng(X * 7 + Y);
  x.fillStyle = "rgba(35,40,52,.42)";
  for (let i = 0; i < n; i++) x.fillRect(X, Y + i * 17, i === n - 1 ? w * 0.6 : w * (0.93 + r() * 0.07), 6);
};
const front = T.memo("front", () =>
  page({
    draw: (x) => {
      const Y = F.Y;
      x.fillStyle = "#1C2431";
      Y.text(x, "The Morning", 380, 150, Y.font("head", 112, 600), "#1C2431", { al: "center" });
      x.fillRect(40, 186, 680, 5);
      x.fillRect(40, 197, 680, 2);
      x.fillRect(40, 232, 420, 300);
      x.fillStyle = "#EFE6D3";
      x.beginPath();
      x.arc(250, 470, 96, Math.PI, 0);
      x.fill();
      x.fillStyle = "#1C2431";
      x.fillRect(40, 470, 420, 62);
      x.fillStyle = "#EFE6D3";
      for (let i = 0; i < 9; i++) {
        x.save();
        x.translate(250, 470);
        x.rotate(-Math.PI + (Math.PI * (i + 0.5)) / 9);
        x.fillRect(116, -4, 60, 8);
        x.restore();
      }
      lines(x, 490, 236, 230, 17);
      lines(x, 40, 570, 320, 24);
      lines(x, 400, 570, 320, 24);
    },
  }),
);
const inner = (seed) =>
  T.memo("inner" + seed, () =>
    page({
      seed,
      draw: (x) => {
        lines(x, 50, 70, 310, 52);
        lines(x, 400, 70, 310, 52);
      },
    }),
  );
// paper cut-outs with a white edge
const cut = (x, fill, path, edge = 7) => {
  x.save();
  x.shadowColor = "rgba(10,14,30,.45)";
  x.shadowBlur = 22;
  x.shadowOffsetY = 10;
  x.beginPath();
  path(x);
  x.fillStyle = "#FBF4E4";
  x.lineJoin = "round";
  x.strokeStyle = "#FBF4E4";
  x.lineWidth = edge * 2;
  x.stroke();
  x.fill();
  x.restore();
  x.beginPath();
  path(x);
  x.fillStyle = fill;
  x.fill();
};
const ridge = (x, base, amp, seed, f = 0.004, l = -900, r = 1980, b = 9000) => {
  x.moveTo(l, b);
  for (let X = l; X <= r; X += 12) x.lineTo(X, base + M.fbm1(X * f, seed, 4) * amp);
  x.lineTo(r, b);
  x.closePath();
};
const house = (x, X, Y, w, h, c, roof, lit) => {
  cut(
    x,
    c,
    (y) => {
      y.rect(X, Y - h, w, h);
    },
    5,
  );
  cut(
    x,
    roof,
    (y) => {
      y.moveTo(X - 14, Y - h + 4);
      y.lineTo(X + w / 2, Y - h - w * 0.55);
      y.lineTo(X + w + 14, Y - h + 4);
      y.closePath();
    },
    5,
  );
  const n = Math.max(1, Math.floor(w / 70)),
    m = Math.max(1, Math.floor(h / 95));
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      x.fillStyle = M.h3(i + X, j, 3) < lit ? "#FFD98A" : "#33445E";
      x.fillRect(X + ((i + 0.5) * w) / n - 15, Y - h + 26 + j * 92, 30, 46);
      x.fillStyle = "#FBF4E4";
      x.fillRect(X + ((i + 0.5) * w) / n - 1.5, Y - h + 26 + j * 92, 3, 46);
    }
};
const P = {
  sky: (x) => {
    const g = x.createLinearGradient(0, -800, 0, 1500);
    g.addColorStop(0, "#5E86AE");
    g.addColorStop(0.55, "#F2B98A");
    g.addColorStop(1, "#FFE3B0");
    x.fillStyle = g;
    x.fillRect(-3000, -3000, 7000, 8000);
  },
  sun: (x, u = 1) => {
    x.save();
    x.translate(540, 960);
    for (let i = 0; i < 24; i++) {
      x.rotate(TAU / 24);
      x.fillStyle = "rgba(255,240,205,.34)";
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(1800, -90);
      x.lineTo(1800, 90);
      x.fill();
    }
    x.restore();
    cut(x, "#FFF3D2", (y) => y.arc(540, 960, 250, 0, TAU), 9);
  },
  far: (x) => cut(x, "#7E9DB2", (y) => ridge(y, 1120, 430, 3, 0.0032)),
  hills: (x) => {
    cut(x, "#5E8A84", (y) => ridge(y, 1260, 360, 8, 0.0036));
    const r = rng(5);
    for (let i = 0; i < 26; i++) {
      const X = -700 + i * 98 + r() * 40,
        Y = 1260 + M.fbm1(X * 0.0036, 8, 4) * 360 + 16,
        h = 90 + r() * 80;
      cut(
        x,
        "#3F6A62",
        (y) => {
          y.moveTo(X - 28, Y);
          y.lineTo(X, Y - h);
          y.lineTo(X + 28, Y);
          y.closePath();
        },
        4,
      );
    }
  },
  town: (x, lit = 0.3) => {
    const r = rng(12);
    for (let i = 0; i < 13; i++) {
      const w = 130 + r() * 70,
        X = -760 + i * 205,
        h = 230 + r() * 330;
      if (X > 300 && X < 640) continue;
      house(x, X, 1500, w, h, ["#E8C9A0", "#D98F6C", "#C9D2C2", "#EADFC8"][i % 4], ["#A8483A", "#7C3B3B", "#35506B"][i % 3], lit);
    }
    cut(x, "#41605A", (y) => ridge(y, 1500, 60, 21, 0.006));
  },
  near: (x, lit = 0.5) => {
    house(x, -420, 1720, 430, 980, "#D98F6C", "#8E3D35", lit);
    house(x, 1010, 1720, 470, 860, "#E8C9A0", "#35506B", lit);
    cut(x, "#2F4B4B", (y) => ridge(y, 1730, 50, 31, 0.006));
  },
  tree: (x, t = 0) => {
    const sway = Math.sin(t * 1.3) * 0.012;
    for (const [X, Y, s, k] of [
      [-120, 2100, 1, 1],
      [1210, 2150, -1, 1.1],
    ]) {
      x.save();
      x.translate(X, Y);
      x.rotate(sway * s);
      x.scale(s * k, k);
      cut(
        x,
        "#3B2A26",
        (y) => {
          y.moveTo(-70, 300);
          y.quadraticCurveTo(-30, -700, 60, -1500);
          y.quadraticCurveTo(140, -1750, 420, -1900);
          y.quadraticCurveTo(160, -1690, 110, -1440);
          y.quadraticCurveTo(200, -1200, 470, -1230);
          y.quadraticCurveTo(210, -1130, 90, -1190);
          y.quadraticCurveTo(50, -500, 90, 300);
          y.closePath();
        },
        6,
      );
      const r = rng(9);
      for (let i = 0; i < 60; i++) {
        const u = r(),
          a = r() < 0.5,
          LX = a ? M.lerp(80, 440, u) : M.lerp(90, 470, u),
          LY = (a ? M.lerp(-1560, -1900, u) : M.lerp(-1200, -1235, u)) + (r() - 0.5) * 130;
        x.save();
        x.translate(LX, LY);
        x.rotate(r() * TAU + Math.sin(t * 2 + i) * 0.12);
        cut(x, ["#C2452D", "#D9763C", "#E3A24B"][i % 3], (y) => y.ellipse(0, 0, 34, 13, 0, 0, TAU), 2);
        x.restore();
      }
      x.restore();
    }
  },
};
const tea = (x, X, Y, k = 1) => {
  x.save();
  x.translate(X, Y);
  x.scale(k, k);
  x.shadowColor = "rgba(20,10,5,.5)";
  x.shadowBlur = 20;
  x.shadowOffsetY = 12;
  x.fillStyle = "#F4EEE2";
  x.beginPath();
  x.arc(0, 0, 128, 0, TAU);
  x.fill();
  x.shadowColor = "transparent";
  x.strokeStyle = "#B5432F";
  x.lineWidth = 5;
  x.beginPath();
  x.arc(0, 0, 114, 0, TAU);
  x.stroke();
  x.fillStyle = "rgba(60,40,25,.16)";
  x.beginPath();
  x.arc(4, 8, 80, 0, TAU);
  x.fill();
  x.fillStyle = "#E9F0EE";
  x.beginPath();
  x.arc(0, 0, 74, 0, TAU);
  x.fill();
  const g = x.createRadialGradient(-14, -18, 6, 0, 0, 68);
  g.addColorStop(0, "#D9702C");
  g.addColorStop(1, "#8E2F12");
  x.fillStyle = g;
  x.beginPath();
  x.arc(0, 0, 66, 0, TAU);
  x.fill();
  x.strokeStyle = "rgba(255,255,255,.75)";
  x.lineWidth = 5;
  x.beginPath();
  x.arc(0, 0, 57, 3.6, 4.6);
  x.stroke();
  x.save();
  x.rotate(0.7);
  x.fillStyle = "#C9CDD0";
  x.beginPath();
  x.roundRect(82, -5, 120, 10, 5);
  x.fill();
  x.beginPath();
  x.ellipse(84, 0, 24, 14, 0, 0, TAU);
  x.fill();
  x.restore();
  x.restore();
};
// a leaf of the tree in the paper town: ribs, a stalk, teeth along the edge; as a shadow only its outline
const blade = (y) => {
  const L = 74,
    edge = (u) => 33 * Math.sin(Math.PI * u ** 0.8) * (1 - 0.25 * u);
  y.moveTo(-L, 0);
  for (const side of [-1, 1])
    for (let i = 0; i <= 9; i++) {
      const u = (side < 0 ? i : 9 - i) / 9,
        v = Math.max(0, u - 0.05);
      if (side < 0) y.lineTo(-L + 2 * L * v, -edge(u) * 0.84);
      y.lineTo(-L + 2 * L * u, side * edge(u));
      if (side > 0) y.lineTo(-L + 2 * L * v, edge(u) * 0.84);
    }
  y.closePath();
};
const leaf = (x, shadow) => {
  if (shadow) {
    x.beginPath();
    blade(x);
    x.fill();
    return;
  }
  cut(x, "#C2452D", blade, 3);
  x.lineCap = "round";
  x.strokeStyle = "#8E2B1C";
  x.lineWidth = 5;
  x.beginPath();
  x.moveTo(-112, 9);
  x.quadraticCurveTo(-90, 0, -70, 0);
  x.lineTo(62, 0);
  x.stroke();
  x.lineWidth = 2.4;
  x.beginPath();
  for (let i = 0; i < 5; i++)
    for (const side of [-1, 1]) {
      x.moveTo(-50 + i * 22, 0);
      x.lineTo(-30 + i * 22, side * (20 - Math.abs(i - 1.4) * 3.6));
    }
  x.stroke();
};
module.exports = { wood, front, inner, P, tea, cut, cv, leaf };
