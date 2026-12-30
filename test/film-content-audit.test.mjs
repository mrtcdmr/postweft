import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const audit = require("../video/film/picture/lib/layout-audit.js");
const box = (s, x, y0, x1, y, clip) => ({ s, x, x1, y0, y, clip });

test("film layout finds overlapping labels but ignores clipped and touching boxes", () => {
  const header = box("Price", 100, 40, 240, 83);
  const collision = box("Make offer", 205, 51, 349, 90);
  const touching = box("Next", 240, 51, 340, 90);
  const clipped = { ...collision, clip: [240, 0, 400, 200] };
  assert.deepEqual(audit.textCollisions([header, collision]), [["Make offer", "Price"]]);
  assert.deepEqual(audit.textCollisions([header, touching]), []);
  assert.deepEqual(audit.textCollisions([header, clipped]), []);
});

test("film layout uses the camera scale for contact and width limits", () => {
  const scaled = { getTransform: () => ({ a: 2, b: 0, c: 0, d: 2 }) };
  audit.beginFrame();
  audit.contact(scaled, "standing", 98, 100);
  audit.contact(scaled, "hovering", 94, 100);
  audit.contact(scaled, "buried", 110, 100);
  audit.widthLimit(scaled, "small prop", 100, 220);
  audit.widthLimit(scaled, "large prop", 120, 220);
  assert.deepEqual(audit.endFrame(), [
    { row: "contact", name: "hovering", reason: "floats above its support" },
    { row: "contact", name: "buried", reason: "intersects its support" },
    { row: "layout", name: "large prop", reason: "exceeds its maximum on-screen width" },
  ]);
  audit.contact(scaled, "normal render", 0, 100);
  audit.beginFrame();
  assert.deepEqual(audit.endFrame(), []);
});

test("film score check finds competing audible leads, not quiet tails or adjacent cues", (t) => {
  const python = process.env.PYTHON || "python3";
  if (spawnSync(python, ["-c", "import numpy"]).status !== 0) return t.skip("requires NumPy");
  const sound = fileURLToPath(new URL("../video/film/sound", import.meta.url));
  const script = [
    "import sys",
    "sys.path.insert(0, sys.argv[1])",
    "import numpy as np",
    "from lead_check import LeadCheck",
    "def block(level, samples):",
    "    return np.full((2, samples), level)",
    "score = LeadCheck(1000, 2000)",
    "score.add('main', block(0.2, 600), 0)",
    "score.add('overlap', block(0.15, 400), 400)",
    "score.add('soft', block(0.002, 800), 0)",
    "score.add('adjacent', block(0.2, 300), 800)",
    "assert list(score.collisions()) == [('main', 'overlap', 0.4, 0.6)]",
    "score = LeadCheck(1000, 1000)",
    "score.add('motif', block(0.2, 220), -20)",
    "score.add('motif', block(0.2, 320), 80)",
    "score.add('click', block(0.4, 40), 240)",
    "assert list(score.collisions()) == []",
  ].join("\n");
  execFileSync(python, ["-B", "-c", script, sound]);
});
