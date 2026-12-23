// Deterministic motion, easing, spring physics, noise, color, texture, layout, and kinetic-caption helpers.
// Works both in browser templates (<script src="/_lib/motion.js"></script> -> window.PostWeftMotion)
// and in Node ESM tests (import * as Motion from "./video/lib/motion.js").
(function (root) {
  const TAU = Math.PI * 2;
  const D2R = Math.PI / 180;

  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const inv = (a, b, x) => (b === a ? (x >= b ? 1 : 0) : clamp((x - a) / (b - a)));
  const ss = (a, b, x) => { const t = inv(a, b, x); return t * t * (3 - 2 * t); };
  const sss = (a, b, x) => { const t = inv(a, b, x); return t * t * t * (t * (t * 6 - 15) + 10); };
  const map = (x, a, b, c, d) => c + (d - c) * inv(a, b, x);

  const E = {
    lin: (t) => t,
    inQ: (t) => t * t,
    outQ: (t) => 1 - (1 - t) * (1 - t),
    ioQ: (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)),
    inC: (t) => t * t * t,
    outC: (t) => 1 - Math.pow(1 - t, 3),
    ioC: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    out4: (t) => 1 - Math.pow(1 - t, 4),
    in4: (t) => t ** 4,
    out5: (t) => 1 - Math.pow(1 - t, 5),
    io5: (t) => (t < 0.5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2),
    outX: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    inX: (t) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
    ioX: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2),
    outB: (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
    inB: (t, s = 1.70158) => (s + 1) * t * t * t - s * t * t,
    outEl: (t, p = 0.32, a = 10) => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -a * t) * Math.sin(((t - p / 4) * TAU) / p) + 1),
  };

  // Tween value 0..1 between [a, b] using easing e
  const tw = (x, a, b, e = E.ioC) => e(inv(a, b, x));

  // Damped physical spring 0 -> 1 starting at time a
  const spring = (x, a, freq = 3, damp = 6) => {
    const t = x - a;
    if (t <= 0) return 0;
    const w = TAU * freq;
    return 1 - Math.exp(-damp * t) * (Math.cos(w * t) + (damp / w) * Math.sin(w * t));
  };

  // Window pulse: rises smoothly at a, holds, falls at b
  const win = (x, a, b, fadeIn = 0.3, fadeOut = 0.3) => ss(a, a + fadeIn, x) * (1 - ss(b - fadeOut, b, x));

  // Deterministic PRNG & value/fBm noise
  const rng = (seed) => {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const h1 = (n) => {
    let x = Math.imul(n ^ 0x27d4eb2d, 0x165667b1);
    x ^= x >>> 15;
    x = Math.imul(x, 0x85ebca6b);
    x ^= x >>> 13;
    x = Math.imul(x, 0xc2b2ae35);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  };
  const h2 = (a, b) => h1((a * 73856093) ^ (b * 19349663));
  const h3 = (a, b, c) => h1((a * 73856093) ^ (b * 19349663) ^ (c * 83492791));
  const n1 = (x, s = 0) => {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * f * (f * (f * 6 - 15) + 10);
    return lerp(h2(i, s), h2(i + 1, s), u) * 2 - 1;
  };
  const n2 = (x, y, s = 0) => {
    const i = Math.floor(x), j = Math.floor(y);
    const f = x - i, g = y - j;
    const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return lerp(lerp(h3(i, j, s), h3(i + 1, j, s), u), lerp(h3(i, j + 1, s), h3(i + 1, j + 1, s), u), v) * 2 - 1;
  };
  const fbm1 = (x, s = 0, octaves = 3) => {
    let a = 0.5, v = 0, f = 1;
    for (let i = 0; i < octaves; i++) { v += a * n1(x * f, s + i * 17); f *= 2.03; a *= 0.5; }
    return v;
  };
  const fbm2 = (x, y, s = 0, octaves = 4) => {
    let a = 0.5, v = 0, f = 1;
    for (let i = 0; i < octaves; i++) { v += a * n2(x * f, y * f, s + i * 17); f *= 2.03; a *= 0.5; }
    return v;
  };

  // Color helpers
  const hex = (h) => {
    const s = String(h).replace("#", "");
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  };
  const mix = (a, b, t) => {
    const A = typeof a === "string" ? hex(a) : a;
    const B = typeof b === "string" ? hex(b) : b;
    return [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
  };
  const rgba = (c, a = 1) => {
    const C = typeof c === "string" ? hex(c) : c;
    return `rgba(${C[0].toFixed(1)},${C[1].toFixed(1)},${C[2].toFixed(1)},${clamp(a).toFixed(4)})`;
  };
  const angLerp = (a, b, t) => {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return a + d * t;
  };

  // Multi-language and aspect-responsive layout helpers (inspired by tx / pick)
  const tx = (lang, mapOrTr, en) => {
    const code = String(lang || "en").toLowerCase().split(/[-_]/)[0];
    if (mapOrTr && typeof mapOrTr === "object") return mapOrTr[code] ?? mapOrTr.en ?? Object.values(mapOrTr)[0] ?? "";
    return code === "tr" ? mapOrTr : (en ?? mapOrTr);
  };
  const pick = (width, height, wideVal, tallVal, squareVal) => {
    if (squareVal !== undefined && Math.abs(width - height) <= 40) return squareVal;
    return height > width ? tallVal : wideVal;
  };

  // Smooth Catmull-Rom curve & arc-length growing polyline
  function smooth(pts, steps = 18) {
    if (!pts || pts.length < 2) return pts ? pts.slice() : [];
    const out = [];
    const P = (i) => pts[clamp(i, 0, pts.length - 1)];
    for (let i = 0; i < pts.length - 1; i++) {
      for (let j = 0; j < steps; j++) {
        const u = j / steps;
        const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
        const f = (k) => 0.5 * (2 * b[k] + (-a[k] + c[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * u * u * u);
        out.push([f(0), f(1)]);
      }
    }
    out.push(pts[pts.length - 1].slice());
    return out;
  }

  function poly(pts) {
    const L = [0];
    for (let i = 1; i < pts.length; i++) {
      L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    const T = L[L.length - 1];
    const at = (s) => {
      const d = clamp(s, 0, T);
      let i = 1;
      while (i < L.length - 1 && L[i] < d) i++;
      const u = (d - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1]);
      return [
        lerp(pts[i - 1][0], pts[i][0], u),
        lerp(pts[i - 1][1], pts[i][1], u),
        Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]),
      ];
    };
    const path = (s0, s1) => {
      if (typeof Path2D === "undefined") return null;
      const p = new Path2D();
      const a = at(s0);
      p.moveTo(a[0], a[1]);
      for (let i = 0; i < pts.length; i++) if (L[i] > s0 && L[i] < s1) p.lineTo(pts[i][0], pts[i][1]);
      const b = at(s1);
      p.lineTo(b[0], b[1]);
      return p;
    };
    return { pts, L, T, at, path };
  }

  // Canvas-only procedural textures & editorial drawing helpers (safe no-ops if no document)
  const _cache = Object.create(null);
  const memo = (k, fn) => (_cache[k] ?? (_cache[k] = fn()));
  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function grainSprite(idx = 0) {
    return memo("grain:" + idx, () => {
      const s = 512;
      const c = makeCanvas(s, s);
      const x = c.getContext("2d");
      const d = x.createImageData(s, s);
      const r = rng(991 + idx * 77);
      for (let k = 0; k < s * s; k++) {
        const v = (r() + r() + r()) / 3;
        const g = (clamp((v - 0.5) * 2.1 + 0.5) * 255) | 0;
        d.data[k * 4] = d.data[k * 4 + 1] = d.data[k * 4 + 2] = g;
        d.data[k * 4 + 3] = 255;
      }
      x.putImageData(d, 0, 0);
      return c;
    });
  }

  function applyGrain(ctx, frame, alpha = 0.055, width = ctx.canvas.width, height = ctx.canvas.height) {
    const g = grainSprite(frame % 6);
    const r = rng(frame * 7919 + 3);
    const ox = -((r() * 512) | 0);
    const oy = -((r() * 512) | 0);
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha *= alpha;
    for (let x = ox; x < width; x += 512) {
      for (let y = oy; y < height; y += 512) ctx.drawImage(g, x, y);
    }
    ctx.restore();
  }

  function paperCanvas(width, height, seed = 5, amt = 1) {
    return memo(`paper:${width}x${height}:${seed}:${amt}`, () => {
      const c = makeCanvas(width, height);
      const x = c.getContext("2d");
      const d = x.createImageData(width, height);
      const r = rng(seed);
      for (let j = 0; j < height; j++) {
        for (let i = 0; i < width; i++) {
          const k = (j * width + i) * 4;
          const f = fbm2(i * 0.012, j * 0.012, seed, 3) * 0.5 + fbm2(i * 0.11, j * 0.16, seed + 9, 2) * 0.35 + (r() - 0.5) * 0.5;
          const v = clamp(246 + f * 13 * amt - 3, 0, 255);
          d.data[k] = v;
          d.data[k + 1] = v - 1;
          d.data[k + 2] = v - 4;
          d.data[k + 3] = 255;
        }
      }
      x.putImageData(d, 0, 0);
      x.lineCap = "round";
      const fibres = Math.round((320 * width * height) / 2073600);
      for (let n = 0; n < fibres; n++) {
        const px = r() * width, py = r() * height, a = r() * TAU, len = 8 + r() * 32;
        x.strokeStyle = r() < 0.5 ? "rgba(120,96,70,.065)" : "rgba(255,255,255,.32)";
        x.lineWidth = 0.6 + r() * 0.7;
        x.beginPath();
        x.moveTo(px, py);
        x.quadraticCurveTo(px + Math.cos(a + 0.5) * len * 0.5, py + Math.sin(a + 0.5) * len * 0.5, px + Math.cos(a) * len, py + Math.sin(a) * len);
        x.stroke();
      }
      return c;
    });
  }

  function drawGlow(ctx, cx, cy, r, col, alpha = 1, power = 2) {
    const sprite = memo(`glow:${col}:${power}`, () => {
      const s = 256;
      const c = makeCanvas(s, s);
      const x = c.getContext("2d");
      const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        g.addColorStop(u, rgba(col, Math.pow(1 - u, power)));
      }
      x.fillStyle = g;
      x.fillRect(0, 0, s, s);
      return c;
    });
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.drawImage(sprite, cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  // Printed editorial card with optional offset accent plate
  function drawCard(ctx, cx, cy, w, h, o = {}) {
    const k = o.k ?? 1;
    if (k <= 0.001) return;
    ctx.save();
    ctx.globalAlpha *= o.a ?? 1;
    ctx.translate(cx, cy);
    if (o.rot) ctx.rotate(o.rot * D2R);
    ctx.scale(k, k);
    const r = o.r ?? 20;
    if (o.plate !== false && o.plateCol) {
      ctx.save();
      if (o.plateMode) ctx.globalCompositeOperation = o.plateMode;
      ctx.fillStyle = o.plateCol;
      rr(ctx, -w / 2 + (o.dx ?? 12), -h / 2 + (o.dy ?? 12), w, h, r);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = o.fill || "#FFFDF8";
    rr(ctx, -w / 2, -h / 2, w, h, r);
    ctx.fill();
    if (o.line !== false) {
      ctx.strokeStyle = o.line || "#12181E";
      ctx.lineWidth = o.lw ?? 2.5;
      rr(ctx, -w / 2, -h / 2, w, h, r);
      ctx.stroke();
    }
    if (o.draw) {
      ctx.save();
      ctx.translate(-w / 2, -h / 2);
      o.draw(ctx, w, h);
      ctx.restore();
    }
    ctx.restore();
  }

  // Balanced multi-row word wrapper for kinetic captions
  function wrapWords(ctx, words, font, maxW, sp = 1) {
    ctx.font = font;
    const space = ctx.measureText(" ").width * sp;
    const measure = (a, b) => {
      let total = 0;
      for (let i = a; i < b; i++) total += ctx.measureText(words[i].w).width + (i > a ? space : 0);
      return total;
    };
    const best = (from, rows) => {
      if (rows === 1) return { max: measure(from, words.length), cuts: [] };
      let res = { max: 1e9, cuts: [] };
      for (let i = from + 1; i <= words.length - rows + 1; i++) {
        const rest = best(i, rows - 1);
        const mx = Math.max(measure(from, i), rest.max);
        if (mx < res.max) res = { max: mx, cuts: [i, ...rest.cuts] };
      }
      return res;
    };
    for (let rows = 1; rows <= words.length; rows++) {
      const r = best(0, rows);
      if (r.max > maxW && rows < words.length) continue;
      const cuts = [0, ...r.cuts, words.length];
      return cuts.slice(1).map((c, i) => words.slice(cuts[i], c));
    }
    return [words];
  }

  // Kinetic word-by-word typography on Canvas (springy E.outB pop-in + keyword highlight + balanced wrap)
  function drawKineticLine(ctx, t, words, o = {}) {
    if (!words || !words.length) return;
    const size = o.size || 56;
    const font = o.font || `700 ${size}px sans-serif`;
    const out = o.outAt !== undefined ? 1 - ss(o.outAt, o.outAt + (o.outD || 0.2), t) : 1;
    if (out <= 0.001) return;
    const lang = o.lang || "en";
    const norm = (s) => String(s).toLocaleLowerCase(lang).replace(/[^\p{L}\p{N}]/gu, "");
    const hlSet = new Set((o.hl || []).map(norm));
    const maxW = o.maxW || ctx.canvas.width * 0.84;
    const rows = wrapWords(ctx, words, font, maxW, o.sp || 1);
    const lh = o.lh || size * 1.16;
    const cx = o.x ?? ctx.canvas.width / 2;
    const top = (o.y ?? ctx.canvas.height * 0.82) - ((rows.length - 1) / 2) * lh;
    ctx.font = font;
    const space = ctx.measureText(" ").width * (o.sp || 1);

    rows.forEach((row, j) => {
      let rowW = 0;
      const measured = row.map((w, idx) => {
        const wd = ctx.measureText(w.w).width;
        const x = rowW;
        rowW += wd + (idx < row.length - 1 ? space : 0);
        return { ...w, x, wd };
      });
      const x0 = o.align === "left" ? cx : cx - rowW / 2;
      const y = top + j * lh;
      for (const w of measured) {
        const u = (t - (w.a - (o.lead ?? 0.05))) / (o.pop || 0.22);
        if (u <= 0) continue;
        const e = E.outB(clamp(u), o.ov ?? 1.85);
        const isHl = w.hl || hlSet.has(norm(w.w));
        const wx = x0 + w.x + w.wd / 2;
        ctx.save();
        ctx.globalAlpha *= clamp(u * 3.4) * out;
        ctx.translate(wx, y + (1 - e) * size * 0.36);
        const sc = lerp(0.84, 1, e);
        ctx.scale(sc, sc);
        ctx.font = font;
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        if (o.halo) {
          ctx.strokeStyle = o.halo;
          ctx.lineWidth = size * (o.haloW ?? 0.22);
          ctx.lineJoin = "round";
          ctx.strokeText(w.w, 0, 0);
        }
        ctx.fillStyle = isHl ? (o.hlCol || "#F4C542") : (o.col || "#FFFFFF");
        ctx.fillText(w.w, 0, 0);
        ctx.restore();
      }
    });
  }

  // Organic ink-bleed wipe mask canvas (returns reusable low-res alpha mask canvas to composite over a layer)
  function bleedMask(cx, cy, p, width, height, seed = 3) {
    const nw = Math.max(64, Math.round(width / 3));
    const nh = Math.max(64, Math.round(height / 3));
    const n1Field = memo(`bleed1:${nw}x${nh}:${seed}`, () => {
      const a = new Float32Array(nw * nh);
      let mn = 9, mx = -9;
      for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) {
        const v = fbm2(i * 0.015, j * 0.015, seed, 4);
        a[j * nw + i] = v;
        if (v < mn) mn = v;
        if (v > mx) mx = v;
      }
      for (let k = 0; k < a.length; k++) a[k] = (a[k] - mn) / Math.max(1e-6, mx - mn);
      return a;
    });
    const mcv = memo(`bleedcv:${nw}x${nh}`, () => makeCanvas(nw, nh));
    const mx = mcv.getContext("2d");
    const img = memo(`bleedimg:${nw}x${nh}`, () => mx.createImageData(nw, nh));
    const d = img.data;
    const X = (cx / width) * nw, Y = (cy / height) * nh;
    const R = Math.hypot(Math.max(X, nw - X), Math.max(Y, nh - Y));
    const thresh = p * 1.24 - 0.03;
    const soft = 0.022;
    for (let j = 0; j < nh; j++) {
      for (let i = 0; i < nw; i++) {
        const k = j * nw + i;
        const dx = i - X, dy = j - Y;
        const r = Math.hypot(dx, dy) / R;
        const ang = Math.atan2(dy, dx);
        const fing = 0.06 * Math.sin(ang * 7 + n1Field[k] * 5.5) * Math.min(1, r * 3);
        const val = r * 0.86 + (n1Field[k] - 0.5) * 0.28 * Math.min(1, r * 4 + 0.15) + fing * 0.45;
        const a = clamp((thresh - val) / soft + 0.5);
        d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = 255;
        d[k * 4 + 3] = (a * 255) | 0;
      }
    }
    mx.putImageData(img, 0, 0);
    return mcv;
  }

  // Subtle architectural blueprint drafting grid + corner registration marks
  function drawBlueprintGrid(ctx, width, height, { step = 64, major = 4, color = "#FBF6ED", alpha = 0.075 } = {}) {
    ctx.save();
    for (let x = 0, i = 0; x <= width; x += step, i++) {
      ctx.strokeStyle = rgba(color, i % major === 0 ? alpha * 1.8 : alpha);
      ctx.lineWidth = i % major === 0 ? 1.2 : 0.7;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    for (let y = 0, j = 0; y <= height; y += step, j++) {
      ctx.strokeStyle = rgba(color, j % major === 0 ? alpha * 1.8 : alpha);
      ctx.lineWidth = j % major === 0 ? 1.2 : 0.7;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
    ctx.restore();
  }

  // Monospace typewriter line with blinking block cursor (world-integrated, no floating caption box)
  function drawTypeCursor(ctx, text, progress, x, y, t, {
    font = '500 34px monospace', color = '#FBF6ED', cursorColor = '#FBF6ED', maxWidth = 880, lineHeight = 48,
  } = {}) {
    const shown = text.slice(0, Math.round(clamp(progress) * text.length));
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    const words = shown.split(" ");
    const rows = [];
    let cur = "";
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(cand).width > maxWidth && cur) { rows.push(cur); cur = w; }
      else cur = cand;
    }
    if (cur || !rows.length) rows.push(cur);
    rows.forEach((row, idx) => ctx.fillText(row, x, y + idx * lineHeight));
    const blinkOn = Math.floor(t * 2.6) % 2 === 0 || progress < 0.99;
    if (blinkOn) {
      const last = rows[rows.length - 1] || "";
      const cx = x + ctx.measureText(last).width + 6;
      const cy = y + (rows.length - 1) * lineHeight;
      ctx.fillStyle = cursorColor;
      ctx.fillRect(cx, cy - lineHeight * 0.62, lineHeight * 0.36, lineHeight * 0.72);
    }
    ctx.restore();
  }

  const api = {
    TAU, D2R, clamp, lerp, inv, ss, sss, map, E, tw, spring, win,
    rng, h1, h2, h3, n1, n2, fbm1, fbm2,
    hex, mix, rgba, angLerp, tx, pick,
    smooth, poly, rr, applyGrain, paperCanvas, drawGlow, drawCard, wrapWords, drawKineticLine,
    bleedMask, drawBlueprintGrid, drawTypeCursor,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.PostWeftMotion = api;
})(typeof window !== "undefined" ? window : globalThis);
