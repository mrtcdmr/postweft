// a sounding bar of a glockenspiel: { model: "bar", w: 150, h: 34, d: 26, col, metal, rough, screw }
export default ({ T, paint, mesh, block, keep }, { w = 150, h = 34, d = 26 }) => {
  const g = new T.Group(),
    m = mesh(block(w, h, d, 9, 4), null, g),
    head = keep("screw", () => new T.SphereGeometry(1, 24, 16).scale(1, 1, 0.6)),
    s = [-1, 1].map((k) => mesh(head, null, g, k * w * 0.36, 0, d / 2));
  return {
    object: g,
    move({ col = "#A9731D", metal = 0.85, rough = 0.36, screw = "#6B4715" }) {
      m.material = paint({ col, metal, rough });
      for (const q of s) {
        q.scale.setScalar(8);
        q.material = paint({ col: screw, metal: 0.9, rough: 0.35 });
      }
    },
  };
};
