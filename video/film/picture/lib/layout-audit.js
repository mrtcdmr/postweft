"use strict";

let contacts;
function beginFrame() {
  contacts = [];
}

function contact(ctx, name, footY, surfaceY, tolerance = 8) {
  if (!contacts) return;
  // Foot and surface share the scene coordinates and current camera transform.
  const transform = ctx.getTransform();
  const gap = (surfaceY - footY) * Math.hypot(transform.c, transform.d);
  if (Math.abs(gap) > tolerance) {
    contacts.push({ row: "contact", name, reason: gap > 0 ? "floats above its support" : "intersects its support" });
  }
}

function widthLimit(ctx, name, width, maximum) {
  if (!contacts) return;
  const transform = ctx.getTransform();
  if (width * Math.hypot(transform.a, transform.b) > maximum)
    contacts.push({ row: "layout", name, reason: "exceeds its maximum on-screen width" });
}

function endFrame() {
  const findings = contacts;
  contacts = undefined;
  return findings;
}

function visibleBox({ x, y0, x1, y, clip = [-Infinity, -Infinity, Infinity, Infinity] }) {
  const [left, top, right, bottom] = clip;
  const bounds = [Math.max(x, left), Math.max(y0, top), Math.min(x1, right), Math.min(y, bottom)];
  return bounds;
}

function textCollisions(labels) {
  const boxes = labels.map(visibleBox);
  const pairs = [];
  for (let i = 0; i < boxes.length; i++) {
    const [ax, ay, ar, ab] = boxes[i];
    for (let j = i + 1; j < boxes.length; j++) {
      const [bx, by, br, bb] = boxes[j];
      const width = Math.min(ar, br) - Math.max(ax, bx);
      const height = Math.min(ab, bb) - Math.max(ay, by);
      if (width < 4 || height < 3) continue;
      const area = Math.min((ar - ax) * (ab - ay), (br - bx) * (bb - by));
      // Shadows and neighbouring letter bearings can touch by a few pixels.
      if (width * height >= area * 0.16) pairs.push([labels[i].s, labels[j].s].sort());
    }
  }
  return pairs;
}

module.exports = { beginFrame, contact, endFrame, textCollisions, widthLimit };
