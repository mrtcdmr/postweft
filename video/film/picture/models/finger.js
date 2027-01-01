// a forefinger that taps, seen as you see your own on a phone: { model: "finger", len: 1000, wide: 128, press: 0…1, col, nail }
// x, y is the TIP (not the middle), so put it where it touches. At roll 0 it comes from straight below; it leans away from the wall
export default ({ T, paint, mesh, keep }) => {
  const N = 72,
    M = 150,
    g = new T.Group(),
    bump = (s, at, w) => Math.exp(-(((s - at) / w) ** 2));
  const JOINTS = [0.24, 0.53];
  // half the width and half the depth at s (0 the tip, 1 the far end), the finger one wide
  const girth = (s) => {
    const end = Math.sqrt(1 - (1 - Math.min(1, s / 0.062)) ** 2),
      w = 0.5 * (0.86 + 0.26 * s + 0.05 * bump(s, JOINTS[0], 0.05) + 0.1 * bump(s, JOINTS[1], 0.075) - 0.045 * bump(s, 0.37, 0.08));
    return [w * end ** 0.9, w * 0.84 * end];
  };
  const skin = keep("finger skin", () => {
    const [w, h] = [256, 1024],
      px = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const s = y / (h - 1),
          a = (x / (w - 1)) * 2 - 1, // 0 is the back of the finger, where the creases are
          back = Math.max(0, 1 - Math.abs(a) * 2.7);
        let dark = 0,
          red = 0.5 * bump(s, 0, 0.13) + 0.3 * bump(s, JOINTS[0], 0.04) + 0.42 * bump(s, JOINTS[1], 0.055);
        for (const [j, n, gap] of [
          [JOINTS[0], 3, 0.011],
          [JOINTS[1], 5, 0.0125],
        ])
          for (let i = 0; i < n; i++) {
            const k = i - (n - 1) / 2,
              at = j + k * gap + Math.sign(k) * a * a * 0.05 + 0.0005 * Math.sin(a * 17 + i * 2);
            dark += bump(s, at, 0.0028) * back * (k ? 0.17 : 0.27);
          }
        const grain = 0.012 * Math.sin(x * 1.7 + y * 2.3) * Math.sin(x * 0.9 - y * 1.1),
          v = 1 - Math.min(0.4, dark) + grain;
        px.set([255 * Math.min(1, v), 255 * Math.min(1, v * (1 - 0.15 * red)), 255 * Math.min(1, v * (1 - 0.17 * red)), 255], (y * w + x) * 4);
      }
    const t = new T.DataTexture(px, w, h, T.RGBAFormat);
    [t.magFilter, t.minFilter, t.generateMipmaps, t.colorSpace, t.anisotropy, t.needsUpdate] = [
      T.LinearFilter,
      T.LinearMipmapLinearFilter,
      true,
      T.SRGBColorSpace,
      8,
      true,
    ];
    return t;
  });
  const sheet = (n, m) => {
    const q = new T.BufferGeometry(),
      uv = [],
      index = [];
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        uv.push(i / n, j / m);
        if (i < n && j < m) {
          const a = j * (n + 1) + i,
            b = a + n + 1;
          index.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    q.setAttribute("position", new T.BufferAttribute(new Float32Array((n + 1) * (m + 1) * 3), 3));
    q.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    q.setIndex(index);
    return q;
  };
  const [body, plate] = [sheet(N, M), sheet(28, 28)];
  const flesh = mesh(body, null, g),
    nail = mesh(plate, null, g);
  for (const m of [flesh, nail]) m.frustumCulled = false;
  return {
    object: g,
    move({ len = 1000, wide = 128, press = 0, lean = 0.5, col = "#E3AB86", nail: tint = "#F2C4B0" }) {
      // the line through the finger: from the tip away from the wall, bent at both joints; pressing bends the last one back
      const line = [[0, 0]],
        angle = (s) =>
          lean +
          0.34 -
          0.2 * press +
          (s > JOINTS[0] - 0.05 ? -0.3 * Math.min(1, (s - JOINTS[0] + 0.05) / 0.1) * (1 - press) : 0) -
          0.34 * Math.max(0, Math.min(1, (s - JOINTS[1] + 0.06) / 0.12));
      for (let j = 1; j <= M; j++) {
        const a = angle((j - 0.5) / M),
          [y, z] = line[j - 1];
        line.push([y - (Math.cos(a) * len) / M, z + (Math.sin(a) * len) / M]);
      }
      const at = (s, w, out = 1) => {
        const f = Math.min(M - 1, Math.floor(s * M)),
          k = s * M - f,
          [y, z] = [0, 1].map((i) => line[f][i] + (line[f + 1][i] - line[f][i]) * k),
          a = angle(s),
          [rx, rz] = girth(s),
          [c, d] = [Math.sin(w) * rx * wide * out, Math.cos(w) * rz * wide * out];
        return [c * (1 + 0.1 * press * bump(s, 0.03, 0.05)), y + d * Math.sin(a), z + d * Math.cos(a)];
      };
      const p = body.attributes.position.array,
        q = plate.attributes.position.array;
      let o = 0;
      for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++, o += 3) p.set(at(j / M, (i / N) * Math.PI * 2 - Math.PI), o);
      o = 0;
      for (let j = 0; j <= 28; j++)
        for (let i = 0; i <= 28; i++, o += 3) {
          // a rounded field on the back, a little proud of the skin in the middle and sunk into it at its rim
          const [u, v] = [(i / 28) * 2 - 1, (j / 28) * 2 - 1],
            x = u * (v > 0 ? Math.sqrt(1 - 0.72 * v * v) : 1 - 0.1 * v * v), // round where it grows out of the finger
            y = v > 0 ? v * (1 - 0.34 * u * u) : v * (1 - 0.14 * u * u),
            rim = Math.max(Math.abs(u), Math.abs(v)) ** 5;
          q.set(at(0.086 + y * 0.064, x * 0.92, 1.035 - 0.075 * rim), o);
        }
      for (const s of [body, plate]) {
        s.attributes.position.needsUpdate = true;
        s.computeVertexNormals();
      }
      // the seam below the finger: the same normal on both sides
      flesh.material = paint({ col, map: skin, rough: 0.56, both: true });
      nail.material = paint({ col: press > 0.5 ? "#F8DDCF" : tint, rough: 0.28, coat: 0.5, both: true }); // pressed, it goes pale
    },
  };
};
