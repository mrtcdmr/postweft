// { model: "ball", r: 34, col, metal, rough }
export default ({ T, paint, mesh, keep }) => {
  const g = new T.Group(),
    m = mesh(keep("sphere", () => new T.SphereGeometry(1, 48, 32)), null, g);
  return {
    object: g,
    move({ r = 34, col = "#C9963B", metal = 0.95, rough = 0.22, coat = 0 }) {
      m.scale.setScalar(r);
      m.material = paint({ col, metal, rough, coat });
    },
  };
};
