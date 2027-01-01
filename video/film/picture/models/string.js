// a string between two pegs: { model: "string", len: 400, thick: 9, col, at: 0 (where it is struck, −0.5…0.5), bend: 20 (px down there),
//   ring: 0 (px of the finer wave on it), peg: 18, pegs: true, a }
export default ({ T, paint, mesh, keep }) => {
  const N = 72,
    M = 12,
    g = new T.Group(),
    geo = new T.BufferGeometry(),
    p = new Float32Array((N + 1) * (M + 1) * 3),
    q = new Float32Array(p.length),
    uv = [],
    index = [];
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= M; j++) {
      uv.push(i / N, j / M);
      if (i < N && j < M) {
        const a = i * (M + 1) + j,
          b = a + M + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  geo.setAttribute("position", new T.BufferAttribute(p, 3));
  geo.setAttribute("normal", new T.BufferAttribute(q, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  // the twist of a cord: a slanted, soft band of shade, laid along it again and again
  const twist = keep("twist", () => {
    const n = 64,
      px = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (((x + y) / n) * 1) % 1,
          v = 255 * (0.5 + 0.5 * Math.pow(Math.sin(Math.PI * u), 0.55));
        px.set([v, v, v, 255], (y * n + x) * 4);
      }
    const t = new T.DataTexture(px, n, n, T.RGBAFormat);
    [t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.generateMipmaps, t.colorSpace, t.anisotropy, t.needsUpdate] = [T.RepeatWrapping, T.RepeatWrapping, T.LinearFilter, T.LinearMipmapLinearFilter, true, T.SRGBColorSpace, 8, true];
    return t;
  });
  const cord = mesh(geo, null, g);
  cord.frustumCulled = false;
  const head = keep("peg", () => {
    const line = [[0.62, -3.2], [0.62, -0.2], [0.72, 0.1], [1, 0.3], [1, 0.6], [0.86, 0.86], [0.6, 0.98], [0, 1]].map(([a, b]) => new T.Vector2(a, b));
    return new T.LatheGeometry(line, 40).rotateX(Math.PI / 2);
  });
  const ends = [mesh(head, null, g), mesh(head, null, g)];
  return {
    object: g,
    move({ len = 400, thick = 9, col = "#1E1713", at = 0, bend = 0, ring = 0, peg = 18, pegs = true, rough = 0.62, brass = "#C9963B" }) {
      const L = len / 2,
        c = at * len;
      for (let i = 0; i <= N; i++) {
        const x = -L + (len * i) / N,
          near = x < c ? (x + L) / (c + L || 1) : (L - x) / (L - c || 1), // 0 at a peg, 1 where it is struck
          y = -(bend * Math.sin((near * Math.PI) / 2) + ring * Math.sin(((x + L) / len) * Math.PI * 3)),
          k = -(bend * Math.cos((near * Math.PI) / 2) * (Math.PI / 2) * (x < c ? 1 / (c + L || 1) : -1 / (L - c || 1)) + ((ring * Math.PI * 3) / len) * Math.cos(((x + L) / len) * Math.PI * 3)),
          l = Math.hypot(1, k),
          [nx, ny] = [-k / l, 1 / l];
        for (let j = 0; j <= M; j++) {
          const w = (j / M) * Math.PI * 2,
            [e, f] = [Math.cos(w), Math.sin(w)],
            o = (i * (M + 1) + j) * 3;
          p[o] = x + nx * e * thick;
          p[o + 1] = y + ny * e * thick;
          p[o + 2] = f * thick;
          q[o] = nx * e;
          q[o + 1] = ny * e;
          q[o + 2] = f;
        }
      }
      geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
      const u = geo.attributes.uv,
        turns = len / (thick * 3.2);
      for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) u.setX(i * (M + 1) + j, (i / N) * turns);
      u.needsUpdate = true;
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      cord.material = paint({ col, map: twist, rough, both: true });
      ends.forEach((e, i) => {
        e.visible = pegs;
        e.position.set(i ? L : -L, 0, thick * 0.6);
        e.scale.setScalar(peg);
        e.material = paint({ col: brass, metal: 0.95, rough: 0.26 });
      });
    },
  };
};
