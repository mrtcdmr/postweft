// runs in the browser: things with depth, in the pixels of the film. x, y is the middle of a thing in the picture, z how far
// it stands in front of it; turn > 0 faces right, tilt > 0 faces up, roll > 0 turns clockwise. See solid.js for the film side
import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.VSMShadowMap;
const room = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const kept = new Map(); // shapes, surfaces and pictures that stay the same from frame to frame
const keep = (key, make) => {
  if (!kept.has(key)) kept.set(key, make());
  return kept.get(key);
};
// a surface: col, metal 0…1, rough 0…1, or a picture instead of the colour. In the "flat" look every side has one even tone
let flat = false;
function paint({ col = "#ffffff", metal = 0, rough = 0.55, map = null, both = false, coat = 0, a = 1 } = {}) {
  const m = keep(["paint", flat, col, metal, rough, map && map.uuid, both, coat, a].join("|"), () =>
    flat
      ? new T.MeshLambertMaterial({ color: col, map })
      : new T.MeshPhysicalMaterial({ color: col, map, metalness: metal, roughness: rough, envMap: room, envMapIntensity: metal ? 1 : 0.235, clearcoat: coat, clearcoatRoughness: 0.12 }),
  );
  m.side = both ? T.DoubleSide : T.FrontSide;
  [m.transparent, m.opacity] = [a < 1, a];
  return m;
}
const light = ({ map, col = "#ffffff" }) => keep(["light", map?.uuid, col].join("|"), () => new T.MeshBasicMaterial({ map, color: col, toneMapped: false })); // shines by itself: a screen
let pictures = [];
const sheets = [];
// a canvas of the film as a surface: picture({ pic: 0 }, 0.47) covers a face of that shape (width : height)
function picture({ pic }, ratio) {
  const { w, h, px } = pictures[pic],
    old = sheets[pic];
  const t = old && old.image.width === w && old.image.height === h ? old : (sheets[pic] = new T.DataTexture(px, w, h, T.RGBAFormat));
  if (t !== old) {
    old?.dispose();
    [t.colorSpace, t.magFilter, t.minFilter, t.generateMipmaps, t.anisotropy] = [T.SRGBColorSpace, T.LinearFilter, T.LinearMipmapLinearFilter, true, 8];
  }
  t.image.data = px;
  t.needsUpdate = true;
  const k = ratio ? w / h / ratio : 1; // cut off what is too wide or too high; its first row is the top
  t.repeat.set(k > 1 ? 1 / k : 1, -(k < 1 ? k : 1));
  t.offset.set((1 - t.repeat.x) / 2, (1 - t.repeat.y) / 2);
  return t;
}
const isPicture = (v) => v && typeof v === "object" && "pic" in v;
const face = (v, ratio, o = {}) => paint(isPicture(v) ? { ...o, map: picture(v, ratio) } : { ...o, col: v });
function mesh(geometry, material, parent, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent?.add(m);
  return m;
}
const round = (w, h, r) => {
  const s = new T.Shape(),
    [a, b] = [w / 2, h / 2];
  r = Math.min(r, a, b);
  s.moveTo(-a + r, -b).lineTo(a - r, -b).absarc(a - r, -b + r, r, -Math.PI / 2, 0).lineTo(a, b - r).absarc(a - r, b - r, r, 0, Math.PI / 2);
  return s.lineTo(-a + r, b).absarc(-a + r, b - r, r, Math.PI / 2, Math.PI).lineTo(-a, -b + r).absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5);
};
// a flat piece with round corners whose picture reaches from edge to edge
const plate = (w, h, r) =>
  keep(["plate", w, h, r].join("|"), () => {
    const g = new T.ShapeGeometry(round(w, h, r), 16),
      [p, u] = [g.attributes.position, g.attributes.uv];
    for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
    return g;
  });
const block = (w, h, d, r, b) =>
  keep(["block", w, h, d, r, b].join("|"), () => {
    const g = new T.ExtrudeGeometry(round(w - 2 * b, h - 2 * b, r - b), { depth: d - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 6, curveSegments: 20 });
    return g.translate(0, 0, -d / 2 + b);
  });
const kit = { T, paint, light, picture, isPicture, face, mesh, plate, block, round, keep };

// every model: how it is built (once for the settings named in `fixed`) and how a frame moves it. Its height is 1
const MODELS = {
  // { model: "phone", h: 1100, screen: canvas (0.47 : 1), col }
  phone: {
    fixed: ["col", "flat"],
    build({ col = "#1c2126" }) {
      const g = new T.Group(),
        [w, h, d] = [0.486, 1, 0.052],
        metal = { metal: 0.85, rough: 0.28 };
      mesh(block(w, h, d, 0.076, 0.017), paint({ col, ...metal }), g);
      mesh(plate(w - 0.012, h - 0.012, 0.071), light({ col: "#07090a" }), g, 0, 0, d / 2 + 0.0006); // the black rim must not mirror a lamp
      const screen = mesh(plate(0.453, 0.967, 0.057), light({ col: "#050607" }), g, 0, 0, d / 2 + 0.0012);
      mesh(keep("dot", () => new T.CircleGeometry(0.0105, 32)), light({ col: "#040506" }), g, 0, 0.449, d / 2 + 0.0018);
      let sheen = null; // the light of a window that glides over the glass as the phone turns; the screen stays readable
      if (!flat) {
        const row = Uint8Array.from({ length: 1024 }, (_, i) => (i % 4 === 3 ? 255 : 255 * (Math.exp(-(((i >> 2) / 256 - 0.5) ** 2) / 0.0035) + 0.5 * Math.exp(-(((i >> 2) / 256 - 0.68) ** 2) / 0.0006))));
        sheen = new T.DataTexture(row, 256, 1, T.RGBAFormat);
        [sheen.wrapS, sheen.wrapT, sheen.magFilter, sheen.minFilter, sheen.needsUpdate] = [T.RepeatWrapping, T.RepeatWrapping, T.LinearFilter, T.LinearFilter, true];
        [sheen.rotation, sheen.repeat.x] = [0.45, 0.5];
        const glass = new T.MeshBasicMaterial({ map: sheen, transparent: true, opacity: 0.13, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
        mesh(plate(0.453, 0.967, 0.057), glass, g, 0, 0, d / 2 + 0.0022).castShadow = false;
      }
      for (const [x, y, l] of [[w / 2, 0.17, 0.1], [-w / 2, 0.22, 0.07], [-w / 2, 0.13, 0.07]]) mesh(block(0.008, l, 0.017, 0.004, 0.0035), paint({ col, ...metal }), g, x, y);
      const back = mesh(block(0.19, 0.19, 0.014, 0.045, 0.005), paint({ col, metal: 0.5, rough: 0.35 }), g, -0.125, 0.375, -d / 2 - 0.004);
      for (const [x, y] of [[-0.04, 0.04], [0.04, -0.04]]) {
        const ring = keep("ring", () => new T.CylinderGeometry(0.034, 0.034, 0.012, 48).rotateX(Math.PI / 2)),
          eye = keep("eye", () => new T.CylinderGeometry(0.026, 0.026, 0.014, 48).rotateX(Math.PI / 2));
        mesh(ring, paint({ col, ...metal }), back, x, y, -0.009);
        mesh(eye, paint({ col: "#07090b", rough: 0.08, coat: 1 }), back, x, y, -0.01);
      }
      return { object: g, screen, sheen };
    },
    move(m, { screen, turn = 0, tilt = 0 }) {
      if (m.sheen) m.sheen.offset.x = 0.62 + turn * 0.8 + tilt * 0.4;
      m.screen.material = isPicture(screen) ? light({ map: picture(screen, 0.453 / 0.967) }) : light({ col: screen || "#0b0d10" });
    },
  },
  // { model: "box", w: 600, h: 420, d: 420, col, front, back, left, right, top, bottom: canvas or colour, open: 0…1 }
  box: {
    fixed: ["w", "h", "d", "flat"],
    build({ w = 1, h, d = w }) {
      const g = new T.Group(),
        [W, H, D] = [w / h, 1, d / h],
        t = 0.012,
        side = {},
        panel = (name, a, b, at, turn, parent = g) => {
          const hold = new T.Group();
          hold.position.set(...at);
          hold.rotation.set(...turn);
          parent.add(hold);
          const wall = keep(["wall", a, b, t].join("|"), () => new T.BoxGeometry(a, b, t));
          side[name] = { mesh: mesh(wall, null, hold), ratio: a / b };
          return hold;
        },
        q = Math.PI / 2;
      panel("front", W, H, [0, 0, D / 2 - t / 2], [0, 0, 0]);
      panel("back", W, H, [0, 0, -D / 2 + t / 2], [0, Math.PI, 0]);
      panel("right", D - 2 * t, H, [W / 2 - t / 2, 0, 0], [0, q, 0]);
      panel("left", D - 2 * t, H, [-W / 2 + t / 2, 0, 0], [0, -q, 0]);
      panel("bottom", W, D, [0, -H / 2, 0], [q, 0, 0]);
      const flaps = [[0, D / 2, 0, W, D / 2, 0], [0, -D / 2, Math.PI, W, D / 2, 0], [W / 2, 0, q, D, Math.min(W, D) / 2, 1], [-W / 2, 0, -q, D, Math.min(W, D) / 2, 1]].map(([x, z, r, a, b, small], i) => {
        const hinge = new T.Group();
        hinge.position.set(x, H / 2 - (small ? t : 0), z);
        hinge.rotation.y = r;
        g.add(hinge);
        const flap = mesh(new T.BoxGeometry(a, t, b), null, hinge, 0, t / 2, -b / 2);
        side[`flap${i}`] = { mesh: flap, ratio: a / b, half: i };
        const arm = new T.Group();
        hinge.add(arm);
        arm.add(flap);
        return { arm, small };
      });
      return { object: g, side, flaps };
    },
    move(m, s) {
      const col = s.col || "#c79a6b",
        dark = "#" + new T.Color(col).multiplyScalar(0.72).getHexString();
      for (const [name, { mesh: p, ratio, half }] of Object.entries(m.side)) {
        const plain = paint({ col, rough: 0.85 }),
          inside = paint({ col: dark, rough: 0.95 });
        if (half === undefined) {
          const out = name === "bottom" ? 5 : 4; // which of its six sides looks out
          p.material = [plain, plain, plain, plain, inside, inside].map((v, i) => (i === (name === "bottom" ? 4 : out) ? face(s[name] ?? col, ratio, { rough: 0.85 }) : v));
        } else p.material = [plain, plain, half < 2 && !isPicture(s.top) && s.top ? face(s.top, ratio, { rough: 0.85 }) : plain, inside, plain, plain];
      }
      const u = Math.min(1, Math.max(0, s.open || 0));
      for (const { arm, small } of m.flaps) { // the two large flaps lie on top, so they go first
        const v = small ? Math.min(1, Math.max(0, u * 1.6 - 0.6)) : Math.min(1, u * 1.25);
        arm.rotation.x = v * (small ? 2.3 : 3.6);
      }
    },
  },
  // { model: "card", w: 860, h: 540, r: 40 (corner), thick: 8, front, back: canvas or colour, side, bend, curl: −1…1 }
  card: {
    fixed: ["w", "h", "r", "thick"],
    build({ w, h, r = 0, thick = 4 }) {
      const [W, R, D] = [w / h, r / h, thick / h],
        [N, M] = [56, 40],
        g = new T.Group(),
        flatOne = [],
        half = (x) => (Math.abs(x) > W / 2 - R ? 0.5 - R + Math.sqrt(Math.max(0, R * R - (Math.abs(x) - W / 2 + R) ** 2)) : 0.5);
      const columns = Array.from({ length: N + 1 }, (_, i) => {
        const u = (i / N) * 2 - 1; // closer together where the corners are
        return (W / 2) * (R ? Math.sign(u) * (1 - (1 - Math.abs(u)) ** 1.5) : u);
      });
      const sheet = (z, back) => {
        const p = [],
          uv = [],
          index = [];
        columns.forEach((x, i) => {
          for (let j = 0; j <= M; j++) {
            const y = half(x) * ((j / M) * 2 - 1);
            p.push(x, y, z);
            uv.push(back ? 0.5 - x / W : x / W + 0.5, y + 0.5);
            if (i < N && j < M) {
              const [a, b] = [i * (M + 1) + j, (i + 1) * (M + 1) + j];
              index.push(...(back ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1]));
            }
          }
        });
        return geometry(p, uv, index);
      };
      const geometry = (p, uv, index) => {
        const q = new T.BufferGeometry();
        q.setAttribute("position", new T.Float32BufferAttribute(p, 3));
        q.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
        q.setIndex(index);
        q.computeVertexNormals();
        return q;
      };
      const rim = [];
      columns.forEach((x) => rim.push([x, -half(x)]));
      if (!R) for (let j = 1; j < M; j++) rim.push([W / 2, j / M - 0.5]);
      [...columns].reverse().forEach((x) => rim.push([x, half(x)]));
      if (!R) for (let j = M - 1; j > 0; j--) rim.push([-W / 2, j / M - 0.5]);
      const p = [],
        index = [];
      rim.forEach(([x, y], i) => {
        const n = (i + 1) % rim.length;
        p.push(x, y, D / 2, x, y, -D / 2);
        index.push(2 * i, 2 * i + 1, 2 * n, 2 * n, 2 * i + 1, 2 * n + 1);
      });
      const parts = { front: sheet(D / 2, false), back: sheet(-D / 2, true), side: geometry(p, p.map(() => 0).slice(0, (p.length / 3) * 2), index) },
        out = {};
      for (const [n, q] of Object.entries(parts)) {
        out[n] = mesh(q, null, g);
        flatOne.push([q, Float32Array.from(q.attributes.position.array)]);
      }
      return { object: g, parts: out, flatOne, W, bent: "" };
    },
    move(m, s) {
      const look = { rough: s.rough ?? 0.5, metal: s.metal || 0, coat: s.coat || 0 };
      m.parts.front.material = face(s.front || "#ffffff", m.W, look);
      m.parts.back.material = face(s.back || s.front || "#ffffff", m.W, look);
      m.parts.side.material = paint({ col: s.side || "#e9e4d8", rough: 0.7, both: true });
      const key = `${s.bend || 0} ${s.curl || 0}`;
      if (key === m.bent) return;
      m.bent = key;
      const roll = (v, z, a, long) => { // lays a line of that length on a circle: its middle stays, its ends come forward
        if (Math.abs(a) < 1e-4) return [v, z];
        const r = long / (a * Math.PI),
          q = v / r;
        return [Math.sin(q) * (r - z), r - Math.cos(q) * (r - z)];
      };
      for (const [q, was] of m.flatOne) {
        const p = q.attributes.position;
        for (let i = 0; i < p.count; i++) {
          let [x, y, z] = [was[3 * i], was[3 * i + 1], was[3 * i + 2]];
          [x, z] = roll(x, z, s.bend || 0, m.W);
          [y, z] = roll(y, z, s.curl || 0, 1);
          p.setXYZ(i, x, y, z);
        }
        p.needsUpdate = true;
        q.computeVertexNormals();
        q.computeBoundingBox();
        q.computeBoundingSphere();
      }
    },
  },
  // letters and logos: { shapes: [{ d: "M…", col }], middle, depth: 60, bevel: 4, col, side, metal, rough,
  //   each: [{ x, y, z, turn, tilt, roll, k }, …] moves every letter or part about its own middle }
  solid: {
    fixed: ["key"],
    async build({ shapes, middle, depth = 40, bevel = 3 }) {
      const { SVGLoader } = await import("three/addons/loaders/SVGLoader.js"),
        g = new T.Group();
      const parts = shapes.map(({ d, rule }) => {
        const hold = new T.Group(),
          { paths } = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="${rule || "nonzero"}" d="${d}"/></svg>`),
          form = paths.flatMap((p) => SVGLoader.createShapes(p)),
          b = Math.min(bevel, depth / 2),
          body = new T.ExtrudeGeometry(form, { depth: depth - 2 * b, bevelEnabled: b > 0, bevelSize: b * 0.8, bevelOffset: -b * 0.8, bevelThickness: b, bevelSegments: 4, curveSegments: 14 });
        body.computeBoundingBox();
        const { x, y } = body.boundingBox.getCenter(new T.Vector3());
        body.translate(-x, -y, -depth / 2 + b).rotateX(Math.PI); // drawings count downwards
        g.add(hold);
        return { hold, mesh: mesh(body, null, hold), x: x - middle[0], y: y - middle[1] };
      });
      return { object: g, parts };
    },
    move(m, s) {
      const o = { metal: s.metal || 0, rough: s.rough ?? (s.metal ? 0.25 : 0.5), coat: s.coat || 0 };
      m.parts.forEach((p, i) => {
        const e = s.each?.[i] || {},
          col = s.shapes[i].col || s.col || "#ffffff";
        p.mesh.material = [paint({ col, ...o }), paint({ col: s.side || col, ...o })];
        p.hold.position.set(p.x + (e.x || 0), -p.y - (e.y || 0), e.z || 0);
        pose(p.hold, e, e.k ?? 1);
      });
    },
  },
  // { model: "file", file: "shoe.glb", h: 900 }: a real model of the product in assets/
  file: {
    fixed: ["file"],
    async build({ file }) {
      const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js"),
        { DRACOLoader } = await import("three/addons/loaders/DRACOLoader.js"),
        { MeshoptDecoder } = await import("three/addons/libs/meshopt_decoder.module.js");
      const load = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath("three/examples/jsm/libs/draco/")).setMeshoptDecoder(MeshoptDecoder),
        { scene } = await load.loadAsync(`assets/${file}`).catch((e) => {
          throw new Error(`assets/${file} cannot be read: ${e.message || e}`);
        });
      const size = new T.Box3().setFromObject(scene),
        g = new T.Group(),
        k = 1 / (size.max.y - size.min.y);
      size.getCenter(scene.position).multiplyScalar(-k);
      scene.scale.setScalar(k);
      scene.traverse((q) => {
        if (!q.isMesh) return;
        q.castShadow = q.receiveShadow = true;
        for (const p of [].concat(q.material)) [p.envMap, p.envMapIntensity] = [room, p.metalness > 0.5 ? 0.9 : 0.3];
      });
      g.add(scene);
      return { object: g };
    },
    move() {},
  },
};
function pose(g, s, k) {
  g.rotation.set(-(s.tilt || 0), s.turn || 0, -(s.roll || 0), "ZXY");
  g.scale.setScalar(k);
}
const made = new Map();
async function thing(s, n, own) {
  const name = s.model;
  let m = MODELS[name];
  if (own.includes(name)) {
    const { default: make } = await import(`../film/models/${name}.js`);
    m = { fixed: ["model"], build: (q) => make(kit, q), move: (q, v) => q.move?.(v) };
  }
  const key = [name, n, ...m.fixed.map((f) => (f === "flat" ? flat : JSON.stringify(s[f])))].join("|");
  if (!made.has(key)) made.set(key, await m.build(s));
  const it = made.get(key);
  await m.move(it, s);
  it.object.position.set(s.x - view.W / 2, view.H / 2 - s.y, s.z || 0);
  pose(it.object, s, (s.k ?? 1) * (own.includes(name) || name === "solid" ? 1 : s.h));
  return it.object;
}
let view = {};
const corners = ({ min, max }) => [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new T.Vector3(x, y, z))));
export async function draw({ things, o, own, w: W, h: H }, pics) {
  view = { W, H };
  pictures = pics;
  flat = o.look === "flat";
  const scene = new T.Scene(),
    fov = o.fov || 26, // small: things look far away and calm; large: close and dramatic
    far = H / 2 / Math.tan((fov / 360) * Math.PI),
    camera = new T.PerspectiveCamera(fov, W / H, far / 20, far * 4),
    big = Math.max(W, H);
  camera.position.z = far;
  camera.updateMatrixWorld();
  const count = {},
    size = new T.Box3();
  for (const s of things) {
    const g = await thing(s, (count[s.model] = (count[s.model] || 0) + 1), own);
    scene.add(g);
    size.expandByObject(g);
  }
  // a side that looks at the viewer has the colour it was given, one that looks at the light is a little brighter
  renderer.toneMapping = flat ? T.NoToneMapping : T.NeutralToneMapping;
  scene.add(new T.AmbientLight("#ffffff", flat ? 1.6 : 0.35));
  const sun = new T.DirectionalLight(o.sun || "#ffffff", flat ? 1.96 : 2),
    { gap = big * 0.03, wall, floor, col = "#000000", a = 0.28, soft = 26 } = o.shadow || {},
    edges = corners(size);
  size.getCenter(sun.target.position);
  sun.position.set(...(o.light || [-0.5, 0.8, 1.2])).normalize().multiplyScalar(big * 2).add(sun.target.position);
  scene.add(sun, sun.target);
  if (o.shadow !== null) {
    // the map covers no more than the things, seen from the light: their shadows fall straight behind them from there
    const S = sun.shadow,
      from = new T.Matrix4().lookAt(sun.position, sun.target.position, new T.Vector3(0, 1, 0)).setPosition(sun.position).invert(),
      seen = size.clone().applyMatrix4(from),
      edge = soft * 1.5,
      wide = Math.max(seen.max.x - seen.min.x, seen.max.y - seen.min.y) + 2 * edge;
    sun.castShadow = true;
    Object.assign(S.camera, { left: seen.min.x - edge, right: seen.max.x + edge, top: seen.max.y + edge, bottom: seen.min.y - edge, near: big * 0.1, far: big * 6 });
    S.mapSize.set(1024, 1024);
    Object.assign(S, { radius: Math.min(24, (soft / wide) * 1024), blurSamples: 12, bias: -0.0004, normalBias: big * 0.0008 });
    const ground = new T.Mesh(keep("ground", () => new T.PlaneGeometry(1, 1)), keep(["shade", col, a].join("|"), () => new T.ShadowMaterial({ color: col, opacity: a })));
    ground.scale.setScalar(big * 4);
    ground.receiveShadow = true;
    if (floor !== undefined) {
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = H / 2 - floor;
    } else ground.position.z = wall ?? size.min.z - gap; // a wall behind everything
    scene.add(ground);
    const ray = sun.target.position.clone().sub(sun.position).normalize(),
      n = floor !== undefined ? "y" : "z";
    for (const p of corners(size)) edges.push(p.addScaledVector(ray, (ground.position[n] - p[n]) / ray[n]));
  }
  // only the part of the picture where something is
  for (const p of edges) p.project(camera);
  const pad = o.shadow === null ? 3 : soft * 1.5,
    [X, Y] = [Math.min(...edges.map((p) => p.x)) * W / 2 + W / 2, H / 2 - Math.max(...edges.map((p) => p.y)) * H / 2].map((v) => Math.max(0, Math.floor(v - pad))),
    w = Math.min(W, Math.ceil(Math.max(...edges.map((p) => p.x)) * W / 2 + W / 2 + pad)) - X,
    h = Math.min(H, Math.ceil(H / 2 - Math.min(...edges.map((p) => p.y)) * H / 2 + pad)) - Y;
  if (!(w > 0 && h > 0)) return { px: new Uint8Array(4), area: [0, 0, 1, 1] };
  renderer.setSize(w, h, false);
  camera.setViewOffset(W, H, X, Y, w, h);
  renderer.setClearColor(0, 0);
  renderer.render(scene, camera);
  const gl = renderer.getContext(),
    raw = new Uint8Array(w * h * 4),
    px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
  for (let y = 0; y < h; y++) {
    let i = (h - 1 - y) * w * 4,
      k = y * w * 4;
    for (let x = 0; x < w; x++, i += 4, k += 4) {
      const q = raw[i + 3];
      if (!q) continue; // colours come multiplied by how solid they are; a canvas wants them plain
      const v = q === 255 ? 1 : 255 / q;
      px[k] = raw[i] * v;
      px[k + 1] = raw[i + 1] * v;
      px[k + 2] = raw[i + 2] * v;
      px[k + 3] = q;
    }
  }
  sun.dispose();
  return { px, area: [X, Y, w, h] };
}
