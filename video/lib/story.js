// Zero-dependency deterministic visual storytelling helpers for PostWeft HTML templates:
// hand-drawn SVG annotations (rough marker strokes), world/regional TopoJSON & GeoJSON maps,
// route arcs, virtual document camera keyframes, and tabular number counters.
// Load with <script src="/_lib/story.js"></script>; every visual helper is a pure function of time t.
(function (root) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const easeOutCubic = (x) => 1 - (1 - clamp(x, 0, 1)) ** 3;
  const prog = (t, s, d = 0.6) => clamp((t - s) / Math.max(1e-6, d), 0, 1);

  function seededRandom(seed = 42) {
    let state = (Number(seed) || 1) >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v != null) el.setAttribute(k, String(v));
    }
    return el;
  }

  function pathApproxLength(d) {
    const nums = String(d).match(/-?\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 4) return 120;
    let total = 0;
    for (let i = 2; i + 1 < nums.length; i += 2) {
      const dx = Number(nums[i]) - Number(nums[i - 2]);
      const dy = Number(nums[i + 1]) - Number(nums[i - 1]);
      total += Math.hypot(dx, dy);
    }
    return Math.max(24, total);
  }

  function addPaths(svg, pathsData, { stroke = "#c83e2b", strokeWidth = 5, fill = "none" } = {}) {
    const items = [];
    if (svg && typeof document !== "undefined") {
      const g = svgEl("g");
      for (const d of pathsData) {
        const p = svgEl("path", {
          d,
          fill,
          stroke,
          "stroke-width": strokeWidth,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        });
        g.appendChild(p);
        const len = typeof p.getTotalLength === "function" ? p.getTotalLength() : pathApproxLength(d);
        p.style.strokeDasharray = `${len} ${len}`;
        p.style.strokeDashoffset = `${len}`;
        items.push({ el: p, d, len });
      }
      svg.appendChild(g);
      return items;
    }
    for (const d of pathsData) {
      items.push({ el: null, d, len: pathApproxLength(d) });
    }
    return items;
  }

  function prepDraw(nodeOrEls) {
    const list = Array.isArray(nodeOrEls)
      ? nodeOrEls
      : (nodeOrEls?.matches?.("path,circle,ellipse,rect,line,polyline,polygon")
        ? [nodeOrEls]
        : [...(nodeOrEls?.querySelectorAll?.("path,circle,ellipse,rect,line,polyline,polygon") || [])]);
    return list.map((el) => {
      if (!el?.style) return el;
      const len = typeof el.getTotalLength === "function" ? el.getTotalLength() : pathApproxLength(el.getAttribute("d") || "");
      el.style.strokeDasharray = `${len} ${len}`;
      el.style.strokeDashoffset = `${len}`;
      el.style.strokeLinecap = "round";
      el.style.strokeLinejoin = "round";
      return { el, d: el.getAttribute("d") || "", len };
    });
  }

  function drawAt(handle, t, start = 0, duration = 0.6) {
    const list = Array.isArray(handle) ? handle : [handle];
    const k = easeOutCubic(prog(t, start, duration));
    for (const item of list) {
      if (!item?.el?.style) continue;
      item.el.style.strokeDashoffset = `${(item.len * (1 - k)).toFixed(2)}`;
      item.el.style.opacity = k > 0.01 ? "1" : "0";
    }
    return k;
  }

  function jitterLinePath(x1, y1, x2, y2, rnd, roughness, bow) {
    const mx = (x1 + x2) / 2 + (rnd() - 0.5) * roughness * 3;
    const my = (y1 + y2) / 2 + bow + (rnd() - 0.5) * roughness * 2.5;
    const sx = x1 + (rnd() - 0.5) * roughness;
    const sy = y1 + (rnd() - 0.5) * roughness;
    const ex = x2 + (rnd() - 0.5) * roughness;
    const ey = y2 + (rnd() - 0.5) * roughness;
    return `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  }

  function sketchUnderline(svg, x1, y1, x2, y2, { stroke = "#c83e2b", strokeWidth = 6, roughness = 2.2, seed = 101, passes = 2 } = {}) {
    const rnd = seededRandom(seed);
    const len = Math.hypot(x2 - x1, y2 - y1);
    const paths = [];
    for (let i = 0; i < passes; i++) {
      const bow = (i === 0 ? 1 : -0.6) * Math.min(8, len * 0.018);
      paths.push(jitterLinePath(x1, y1 + i * 2.2, x2, y2 + i * 2.2, rnd, roughness, bow));
    }
    return addPaths(svg, paths, { stroke, strokeWidth });
  }

  function sketchEllipse(svg, cx, cy, rx, ry, { stroke = "#c83e2b", strokeWidth = 5, roughness = 2.4, seed = 202, steps = 22 } = {}) {
    const rnd = seededRandom(seed);
    const pts = [];
    const totalAngle = Math.PI * 2.12; // subtle hand-drawn overlap
    const startAngle = -Math.PI * 0.65;
    for (let i = 0; i <= steps; i++) {
      const a = startAngle + (totalAngle * i) / steps;
      const jx = (rnd() - 0.5) * roughness * 2.2;
      const jy = (rnd() - 0.5) * roughness * 1.8;
      pts.push([
        cx + (rx + jx) * Math.cos(a),
        cy + (ry + jy) * Math.sin(a),
      ]);
    }
    let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += ` Q ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
    return addPaths(svg, [d], { stroke, strokeWidth });
  }

  function sketchBox(svg, x, y, w, h, { stroke = "#c83e2b", strokeWidth = 4.5, roughness = 1.8, seed = 250 } = {}) {
    const rnd = seededRandom(seed);
    const over = 4;
    const paths = [
      jitterLinePath(x - over, y, x + w + over, y, rnd, roughness, 1.5),
      jitterLinePath(x + w, y - over, x + w, y + h + over, rnd, roughness, -1.5),
      jitterLinePath(x + w + over, y + h, x - over, y + h, rnd, roughness, -1.5),
      jitterLinePath(x, y + h + over, x, y - over, rnd, roughness, 1.5),
    ];
    return addPaths(svg, paths, { stroke, strokeWidth });
  }

  function sketchBracket(svg, x, y1, y2, { side = "right", arm = 14, stroke = "#c83e2b", strokeWidth = 5, roughness = 1.5, seed = 303 } = {}) {
    const rnd = seededRandom(seed);
    const dir = side === "left" ? 1 : -1;
    const d = [
      `M ${(x + dir * arm).toFixed(1)} ${(y1 + (rnd() - 0.5) * roughness).toFixed(1)}`,
      `L ${x.toFixed(1)} ${y1.toFixed(1)}`,
      `L ${(x + (rnd() - 0.5) * roughness).toFixed(1)} ${((y1 + y2) / 2).toFixed(1)}`,
      `L ${x.toFixed(1)} ${y2.toFixed(1)}`,
      `L ${(x + dir * arm).toFixed(1)} ${(y2 + (rnd() - 0.5) * roughness).toFixed(1)}`,
    ].join(" ");
    return addPaths(svg, [d], { stroke, strokeWidth });
  }

  function sketchArrow(svg, x1, y1, x2, y2, { bend = 0.16, head = 18, stroke = "#c83e2b", strokeWidth = 5, seed = 404 } = {}) {
    const rnd = seededRandom(seed);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const cx = (x1 + x2) / 2 - dy * bend + (rnd() - 0.5) * 3;
    const cy = (y1 + y2) / 2 + dx * bend + (rnd() - 0.5) * 3;
    const angle = Math.atan2(y2 - cy, x2 - cx);
    const spread = Math.PI / 6.5;
    const ax1 = x2 - head * Math.cos(angle - spread);
    const ay1 = y2 - head * Math.sin(angle - spread);
    const ax2 = x2 - head * Math.cos(angle + spread);
    const ay2 = y2 - head * Math.sin(angle + spread);
    const shaft = `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    const tip = `M ${ax1.toFixed(1)} ${ay1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} L ${ax2.toFixed(1)} ${ay2.toFixed(1)}`;
    return addPaths(svg, [shaft, tip], { stroke, strokeWidth });
  }

  // ---- Lightweight TopoJSON + GeoJSON projections (Natural Earth I & Mercator) ----
  function decodeArc(topology, rawIndex) {
    const rev = rawIndex < 0;
    const idx = rev ? ~rawIndex : rawIndex;
    const arc = topology.arcs?.[idx] || [];
    const sx = topology.transform?.scale?.[0] ?? 1;
    const sy = topology.transform?.scale?.[1] ?? 1;
    const tx = topology.transform?.translate?.[0] ?? 0;
    const ty = topology.transform?.translate?.[1] ?? 0;
    const pts = [];
    let x = 0;
    let y = 0;
    for (let i = 0; i < arc.length; i++) {
      x += arc[i][0];
      y += arc[i][1];
      pts.push([x * sx + tx, y * sy + ty]);
    }
    return rev ? pts.reverse() : pts;
  }

  function decodeRing(topology, arcIndices) {
    const out = [];
    for (let i = 0; i < arcIndices.length; i++) {
      const pts = decodeArc(topology, arcIndices[i]);
      if (i > 0 && pts.length) out.push(...pts.slice(1));
      else out.push(...pts);
    }
    return out;
  }

  function topoFeatures(input, objectName = "countries") {
    if (!input) return { type: "FeatureCollection", features: [] };
    if (input.type === "FeatureCollection") return input;
    if (input.type === "Feature") return { type: "FeatureCollection", features: [input] };
    const obj = input.objects?.[objectName] || Object.values(input.objects || {})[0];
    if (!obj) return { type: "FeatureCollection", features: [] };
    const geoms = obj.type === "GeometryCollection" ? obj.geometries : [obj];
    const features = geoms.map((g) => {
      let geometry = null;
      if (g.type === "Polygon") {
        geometry = { type: "Polygon", coordinates: (g.arcs || []).map((r) => decodeRing(input, r)) };
      } else if (g.type === "MultiPolygon") {
        geometry = {
          type: "MultiPolygon",
          coordinates: (g.arcs || []).map((poly) => poly.map((r) => decodeRing(input, r))),
        };
      }
      return { type: "Feature", id: g.id, properties: g.properties || {}, geometry };
    });
    return { type: "FeatureCollection", features };
  }

  function rawNaturalEarth(lonDeg, latDeg) {
    const lon = (lonDeg * Math.PI) / 180;
    const lat = (clamp(latDeg, -89.9, 89.9) * Math.PI) / 180;
    const lat2 = lat * lat;
    const lat4 = lat2 * lat2;
    const x = lon * (0.8707 + lat2 * (-0.131979 + lat2 * (-0.013791 + lat4 * (0.003971 - 0.001529 * lat2))));
    const y = -(lat * (1.007226 + lat2 * (0.015085 + lat4 * (-0.044475 + lat2 * (0.028874 - 0.005916 * lat2)))));
    return [x, y];
  }

  function rawMercator(lonDeg, latDeg) {
    const lon = (lonDeg * Math.PI) / 180;
    const lat = (clamp(latDeg, -85, 85) * Math.PI) / 180;
    return [lon, -Math.log(Math.tan(Math.PI / 4 + lat / 2))];
  }

  function collectCoords(node, out) {
    if (!node) return;
    if (Array.isArray(node)) {
      if (typeof node[0] === "number" && typeof node[1] === "number") out.push(node);
      else for (const child of node) collectCoords(child, out);
      return;
    }
    if (node.type === "FeatureCollection") for (const f of node.features || []) collectCoords(f, out);
    else if (node.type === "Feature") collectCoords(node.geometry, out);
    else if (node.coordinates) collectCoords(node.coordinates, out);
  }

  function fitProjection(rawFn, collectionOrBox, extent = [[16, 16], [784, 384]]) {
    const pts = [];
    if (Array.isArray(collectionOrBox) && collectionOrBox.length === 4 && typeof collectionOrBox[0] === "number") {
      const [lonMin, latMin, lonMax, latMax] = collectionOrBox;
      pts.push([lonMin, latMin], [lonMax, latMin], [lonMax, latMax], [lonMin, latMax]);
    } else {
      collectCoords(collectionOrBox, pts);
    }
    if (!pts.length) pts.push([-175, -56], [175, 82]);

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [lon, lat] of pts) {
      const [rx, ry] = rawFn(lon, lat);
      if (rx < minX) minX = rx;
      if (rx > maxX) maxX = rx;
      if (ry < minY) minY = ry;
      if (ry > maxY) maxY = ry;
    }

    const [[x0, y0], [x1, y1]] = extent;
    const w = Math.max(1, x1 - x0);
    const h = Math.max(1, y1 - y0);
    const spanX = Math.max(1e-6, maxX - minX);
    const spanY = Math.max(1e-6, maxY - minY);
    const scale = Math.min(w / spanX, h / spanY);
    const tx = x0 + (w - spanX * scale) / 2 - minX * scale;
    const ty = y0 + (h - spanY * scale) / 2 - minY * scale;

    return (pt) => {
      const [rx, ry] = rawFn(pt[0], pt[1]);
      return [rx * scale + tx, ry * scale + ty];
    };
  }

  const fitNaturalEarth = (col, extent) => fitProjection(rawNaturalEarth, col, extent);
  const fitMercator = (col, extent) => fitProjection(rawMercator, col, extent);

  function ringPath(proj, pts, closeRing) {
    if (!pts || pts.length < 2) return "";
    let d = "";
    let prevLon = null;
    for (let i = 0; i < pts.length; i++) {
      const [lon, lat] = pts[i];
      const [x, y] = proj([lon, lat]);
      const jump = prevLon != null && Math.abs(lon - prevLon) > 180;
      d += `${i === 0 || jump ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      prevLon = lon;
    }
    return closeRing ? d + "Z" : d;
  }

  function geoSvgPath(proj, featureOrGeom) {
    const g = featureOrGeom?.type === "Feature" ? featureOrGeom.geometry : featureOrGeom;
    if (!g) return "";
    if (g.type === "Polygon") return (g.coordinates || []).map((r) => ringPath(proj, r, true)).join("");
    if (g.type === "MultiPolygon") {
      return (g.coordinates || []).map((poly) => poly.map((r) => ringPath(proj, r, true)).join("")).join("");
    }
    if (g.type === "LineString") return ringPath(proj, g.coordinates, false);
    if (g.type === "MultiLineString") return (g.coordinates || []).map((l) => ringPath(proj, l, false)).join("");
    return "";
  }

  function renderMap(svg, input, {
    objectName = "countries",
    projection = "naturalEarth",
    fit = null,
    extent = [[16, 16], [784, 384]],
    style = null,
  } = {}) {
    const col = topoFeatures(input, objectName);
    const proj = (projection === "mercator" ? fitMercator : fitNaturalEarth)(fit || col, extent);
    const paths = [];
    let group = null;

    if (svg && typeof document !== "undefined") {
      group = svgEl("g");
      for (const feat of col.features) {
        const d = geoSvgPath(proj, feat);
        if (!d) continue;
        const st = typeof style === "function" ? (style(feat) || {}) : {};
        const p = svgEl("path", {
          d,
          fill: st.fill || "#d4ccb8",
          stroke: st.stroke || "#7a7367",
          "stroke-width": st.strokeWidth ?? 1,
          "stroke-linejoin": "round",
        });
        group.appendChild(p);
        paths.push({ el: p, feature: feat, d });
      }
      svg.appendChild(group);
    } else {
      for (const feat of col.features) {
        const d = geoSvgPath(proj, feat);
        if (d) paths.push({ el: null, feature: feat, d });
      }
    }
    return { proj, collection: col, group, paths };
  }

  function routeArc(svg, fromPt, toPt, { lift = 0.28, stroke = "#c83e2b", strokeWidth = 5 } = {}) {
    const dx = toPt[0] - fromPt[0];
    const dy = toPt[1] - fromPt[1];
    const dist = Math.hypot(dx, dy);
    const mx = (fromPt[0] + toPt[0]) / 2;
    const my = Math.min(fromPt[1], toPt[1]) - dist * lift;
    const d = `M ${fromPt[0].toFixed(1)} ${fromPt[1].toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${toPt[0].toFixed(1)} ${toPt[1].toFixed(1)}`;
    return addPaths(svg, [d], { stroke, strokeWidth });
  }

  // ---- Deterministic virtual camera & numeric counter ----
  function cameraAt(el, t, keyframes = []) {
    if (!keyframes.length) return { x: 0, y: 0, s: 1, r: 0 };
    const sorted = [...keyframes].sort((a, b) => a.at - b.at);
    let cur = sorted[0];
    if (t >= sorted[sorted.length - 1].at) {
      cur = sorted[sorted.length - 1];
    } else if (t > sorted[0].at) {
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i], b = sorted[i + 1];
        if (t >= a.at && t <= b.at) {
          const k = easeOutCubic((t - a.at) / Math.max(1e-6, b.at - a.at));
          const lerp = (u, v) => (u ?? 0) + ((v ?? 0) - (u ?? 0)) * k;
          cur = {
            x: lerp(a.x, b.x),
            y: lerp(a.y, b.y),
            s: lerp(a.s ?? 1, b.s ?? 1),
            r: lerp(a.r, b.r),
          };
          break;
        }
      }
    }
    const st = { x: cur.x ?? 0, y: cur.y ?? 0, s: cur.s ?? 1, r: cur.r ?? 0 };
    if (el?.style) {
      el.style.transform = `translate(${st.x.toFixed(2)}px, ${st.y.toFixed(2)}px) rotate(${st.r.toFixed(2)}deg) scale(${st.s.toFixed(4)})`;
    }
    return st;
  }

  function countAt(target, t, start = 0, duration = 1.0, {
    from = 0,
    decimals = 0,
    sep = ",",
    dec = ".",
    prefix = "",
    suffix = "",
  } = {}) {
    const k = easeOutCubic(prog(t, start, duration));
    const val = Number(from) + (Number(target) - Number(from)) * k;
    const fixed = val.toFixed(decimals);
    const [intPart, fracPart] = fixed.split(".");
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
    return `${prefix}${grouped}${fracPart != null ? dec + fracPart : ""}${suffix}`;
  }

  root.Story = {
    seededRandom,
    prepDraw,
    drawAt,
    sketchUnderline,
    sketchEllipse,
    sketchBox,
    sketchBracket,
    sketchArrow,
    topoFeatures,
    fitNaturalEarth,
    fitMercator,
    geoSvgPath,
    renderMap,
    routeArc,
    cameraAt,
    countAt,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
