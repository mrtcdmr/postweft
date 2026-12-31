// A table before dawn, a paper that is pushed into the picture, and the morning that is inside it. Shows F.light, F.hand, F.fold and
// F.depth at work together: things are drawn in plain colours, the light comes last, hands are drawn twice (themselves, their shadow)
const F = require("../base"),
  A = require("../art");
const { M, T, E, TAU } = F;
const OPEN = F.at("open"),
  TURN = F.at("turn"),
  CLOSE = F.at("close");
// how far a movement from second a to second b has come
const seg = (t, a, b, e = E.ioC) => e(M.inv(a, b, t));

const PW = 520,
  PH = 700,
  X0 = 290,
  Y0 = 760; // the paper when it lies there
// pieces of the pop-up, drawn once
const piece = (n, f, l, t, w, h, k) =>
  T.memo("piece" + n, () =>
    A.cv(Math.round(w * k), Math.round(h * k), (x) => {
      x.scale(k, k);
      x.translate(-l, -t);
      f(x);
    }),
  );
const steam = (x, t, X, Y) => {
  x.save();
  x.filter = "blur(9px)";
  x.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    x.strokeStyle = "rgba(255,250,240,.20)";
    x.lineWidth = 16;
    x.beginPath();
    for (let k = 0; k <= 20; k++) {
      const u = k / 20;
      x.lineTo(X + (i - 1) * 26 + Math.sin(u * 5 + t * 1.7 + i * 2) * 22 * u + u * 30, Y - u * 190);
    }
    x.stroke();
  }
  x.restore();
};
function table(x, t) {
  const c = F.shot(t, [
    { at: 0, x: 540, y: 1010, z: 1.1, to: { y: 1040, z: 1.16 } },
    { at: OPEN - 0.3, x: 560, y: 1090, z: 1.5, to: { z: 1.0, x: 300, y: 1010 }, ease: E.ioC },
    { at: OPEN + 1.25, x: 300, y: 1010, z: 1.0, to: { z: 3.4, x: 320, y: 960 }, ease: E.inC }, // into the town; a shot lasts until the next
    { at: TURN, x: 320, y: 960, z: 3.4 }, // (never seen: from here to "close" we are in the other world)
    { at: CLOSE, x: 470, y: 1050, z: 1.7, to: { x: 420, y: 1010, z: 1.12 }, ease: E.outC },
  ]);
  x.save();
  F.view(x, c);
  x.drawImage(A.wood, -500, -190);
  x.drawImage(A.wood, 1000, -190);
  const after = t >= CLOSE;
  A.tea(x, 850, 480, 1);
  steam(x, t, 850, 450);
  // the hand pushes the paper in, the film begins in the middle of that movement
  const push = seg(t, -0.35, 1.0, E.outC),
    px = after ? -24 : X0 + (1 - push) * 560,
    py = after ? Y0 : Y0 + (1 - push) * 900,
    pr = (1 - push) * 0.35;
  const open = after ? 0 : seg(t, OPEN, OPEN + 1.15, E.ioC);
  const shade = [];
  const paper = (y) => {
    y.save();
    y.translate(px + PW / 2, py + PH / 2);
    y.rotate(pr);
    y.translate(-PW / 2, -PH / 2);
    y.fillStyle = "#000";
    y.fillRect(0, 0, PW, PH);
    if (open > 0) y.fillRect(-PW * Math.max(0, -Math.cos(open * Math.PI)), 0, PW, PH);
    y.restore();
  };
  shade.push({ up: 12, a: 0.75, draw: paper });
  x.save();
  x.translate(px + PW / 2, py + PH / 2);
  x.rotate(pr);
  x.translate(-PW / 2, -PH / 2);
  x.fillStyle = "#CFC4AE";
  x.fillRect(4, 4, PW, PH);
  let edge = null;
  if (open <= 0) x.drawImage(A.front, 0, 0, PW, PH);
  else {
    x.drawImage(A.inner(7), 0, 0, PW, PH);
    edge = F.fold(x, A.front, {
      x: 0,
      y: 0,
      w: PW,
      h: PH,
      hinge: "left",
      a: 180 * open,
      curl: -46 * Math.sin(open * Math.PI),
      back: A.inner(4),
      vp: [PW * 0.5, PH * 0.45],
      eye: 1900,
      shade: 0.4,
    });
  }
  x.restore();
  // the morning stands up out of the page
  const rise = (d) => -88 * (1 - M.spring(t, OPEN + 0.65 + d, 1.5, 5));
  if (!after && t > OPEN + 0.65) {
    const cx = X0,
      l = X0 - PW,
      w = PW * 2;
    const eye = 1500,
      vp = [cx, 1500];
    const stand = (n, f, L, Tp, ww, hh, d, base, width) => {
      const k = width / ww,
        h = hh * k;
      F.fold(x, piece(n, f, L, Tp, ww, hh, k * 2.4), {
        x: cx - width / 2,
        y: base - h,
        w: width,
        h,
        hinge: "bottom",
        a: Math.min(12, rise(d)),
        eye,
        vp,
        shade: 0.6,
      });
    };
    stand(
      "sun",
      (y) => {
        y.beginPath();
        y.arc(540, 960, 348, 0, TAU);
        y.clip();
        A.P.sun(y);
      },
      190,
      610,
      700,
      700,
      0.0,
      1010,
      430,
    );
    stand(
      "hills",
      (y) => {
        y.beginPath();
        y.rect(-300, 700, 1700, 800);
        y.clip();
        A.P.hills(y);
      },
      -300,
      700,
      1700,
      800,
      0.14,
      1090,
      960,
    );
    stand(
      "town",
      (y) => {
        y.beginPath();
        y.rect(-420, 600, 1900, 910);
        y.clip();
        A.P.town(y);
      },
      -420,
      600,
      1900,
      910,
      0.28,
      1230,
      1000,
    );
  }
  const leafAt = (t) => {
    const u = M.inv(CLOSE + 0.15, CLOSE + 1.65, t),
      h = (1 - u) ** 1.5;
    return {
      x: 640 + Math.sin(u * 9) * 120 * (1 - u) + 30,
      y: 1120 - (1 - u) * 250,
      h,
      r: Math.sin(u * 8 + 1) * 1.3 * (1 - u) + 0.6,
      s: Math.cos(u * 13) * (1 - u),
    };
  };
  const leaf = (y, up) => {
    const L = leafAt(t);
    y.save();
    y.translate(L.x, L.y);
    y.rotate(L.r);
    y.scale((1 + L.h * 1.1) * 1.15, (1 + L.h * 1.1) * 1.15 * (1 - Math.abs(L.s) * 0.6));
    A.leaf(y, up);
    y.restore();
  };
  if (after && t > CLOSE + 0.15) {
    leaf(x);
    shade.push({ up: 20 + leafAt(t).h * 420, draw: (y) => leaf(y, true) });
  }
  // hands
  const hand = (y, solid) => {
    const o = solid ? { color: "#A9714E", sleeve: "#26364F" } : {};
    if (t < OPEN - 0.35) {
      const back = seg(t, 1.02, 1.75, E.inQ);
      F.hand(y, { x: px + PW * 0.62 + back * 420, y: py + PH * 0.62 + back * 980, k: 1.35, r: -0.32, pose: ["push", "open", M.ss(1, 1.3, t)], ...o });
    } else if (!after && t < OPEN + 1.55) {
      const a = open * Math.PI,
        cx = X0 + Math.cos(a) * PW * 0.96,
        lift = Math.sin(a);
      const go = seg(t, OPEN + 0.95, OPEN + 1.55, E.inQ),
        come = 1 - seg(t, OPEN - 0.3, OPEN - 0.05, E.outC);
      F.hand(y, {
        x: cx + come * 260 - go * 200,
        y: Y0 + PH * 0.86 - lift * 60 + come * 420 + go * 900,
        k: 1.35 * (1 + lift * 0.16),
        r: -0.25 + open * 0.45,
        pose: ["pinch", "open", M.ss(OPEN + 1, OPEN + 1.25, t)],
        ...o,
      });
    }
  };
  const lit = M.ss(OPEN + 0.05, OPEN + 1.25, t);
  const H0 = F.mood(t, [
    ["open", "night"],
    ["open+1.55", "dawn"],
    ["close", "morning"],
  ]);
  const lights = after
    ? [{ kind: "window", x: 600, y: 1010, w: 900, h: 1250, turn: -0.3, lean: 0.25, power: 1, soft: 12 }]
    : [
        { kind: "lamp", x: 820, y: 420, r: 1500, color: "#FFC98A", power: 1.7, fall: 1.7 },
        { kind: "window", x: 330, y: 1250, w: 560, h: 800, turn: -0.3, lean: 0.25, power: 0.5 },
      ];
  if (!after && lit > 0) {
    lights.push({ kind: "lamp", x: X0 + 30, y: 1000, r: 900 + 500 * lit, color: "#FFDFA6", power: 2.3 * lit, fall: 1.6, shade: true });
    lights.push({ kind: "beam", x: X0 + 20, y: 1080, to: [X0 + 40, 60], from: 160, width: 1500, color: "#FFD79A", power: 1.2 * lit });
  }
  shade.push({ up: 110, draw: (y) => hand(y, false) });
  hand(x, true);
  F.light(x, { ...H0, lights, shade, air: Math.max(H0.air, 0.34 * lit * (after ? 0 : 1)) });
  x.restore();
}
function world(x, t) {
  const cam = F.fly(t, [
    { at: "turn", x: 540, y: 900, z: -1650 },
    { at: TURN + 1.05, x: 500, y: 960, z: -250 },
    { at: TURN + 2.35, x: 610, y: 1000, z: 1050 },
    { at: "close", x: 540, y: 820, z: 2400 },
  ]);
  const lit = 1 - M.ss(TURN + 0.45, CLOSE - 1, t) * 0.75;
  F.depth(
    x,
    cam,
    [
      { z: Infinity, draw: A.P.sky },
      {
        z: 6200,
        draw: (y) => {
          y.translate(540, 960);
          y.scale(3.3, 3.3);
          y.translate(-540, -1010 + (t - TURN) * 18);
          A.P.sun(y);
        },
        haze: 0,
        blur: 0.3,
      },
      {
        z: 5000,
        draw: (y) => {
          y.translate(540, 1100);
          y.scale(2.6, 2.6);
          y.translate(-540, -1100);
          A.P.far(y);
        },
      },
      {
        z: 3600,
        draw: (y) => {
          y.translate(540, 1200);
          y.scale(1.9, 1.9);
          y.translate(-540, -1230);
          A.P.hills(y);
        },
      },
      {
        z: 2200,
        draw: (y) => {
          y.translate(540, 1300);
          y.scale(1.35, 1.35);
          y.translate(-540, -1300);
          A.P.town(y, lit);
        },
      },
      { z: 1000, draw: (y) => A.P.near(y, lit) },
      { z: -250, draw: (y) => A.P.tree(y, t), blur: 1.4 },
    ],
    { haze: "#F6CFA0", thick: 7000, blur: 7 },
  );
  F.light(x, {
    ...F.mood(t, [
      ["turn", "dawn"],
      ["close", "morning"],
    ]),
    lights: [{ kind: "lamp", x: 540, y: 880, r: 1500, power: 1.5, color: "#FFE2B0", fall: 1.3 }],
    air: 0.12,
  });
}
module.exports = { table, world };
