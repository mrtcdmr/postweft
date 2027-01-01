// Automatic best cover-frame picker: scores frames for sharpness, exposure, and face/eye clarity,
// extracts the top frame as cover.jpg, and writes a side-by-side candidate contact sheet.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveFfmpeg, resolveFfprobe } from "./quick-edit.mjs";

export function pickCover({ video, out = null, sheet = null, top = 3, samples = 16 } = {}) {
  const input = resolve(video);
  if (!existsSync(input)) throw new Error(`Video not found: ${input}`);
  const script = fileURLToPath(new URL("../video/pick_cover.py", import.meta.url));
  const python = process.env.PYTHON || "python3";
  const res = spawnSync(python, ["-B", script, input, "--samples", String(samples), "--top", String(top)], {
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, FFMPEG: resolveFfmpeg(), FFPROBE: resolveFfprobe() },
  });
  if (res.status !== 0) {
    throw new Error(`Cover scoring failed: ${(res.stderr || res.stdout || "").slice(-300)}`);
  }
  const data = JSON.parse(res.stdout);
  const candidates = data.candidates || [];
  if (!candidates.length) throw new Error("No cover candidates could be extracted.");

  const outPath = resolve(out || input.replace(/(\.[^.]+)$/, "-cover.jpg"));
  const sheetPath = sheet === false ? null : resolve(sheet || input.replace(/(\.[^.]+)$/, "-cover-candidates.png"));
  const ff = resolveFfmpeg();

  // Extract the #1 winning frame at full resolution
  const best = candidates[0];
  const ex = spawnSync(
    ff,
    ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(best.time), "-i", input, "-frames:v", "1", "-q:v", "2", outPath],
    { encoding: "utf8" }
  );
  if (ex.status !== 0) throw new Error(`Failed to extract cover frame: ${(ex.stderr || "").slice(-300)}`);

  let writtenSheet = null;
  if (sheetPath && candidates.length >= 1) {
    const tmp = mkdtempSync(join(tmpdir(), "postweft-cover-"));
    try {
      const files = [];
      for (let i = 0; i < candidates.length; i++) {
        const f = join(tmp, `c${i}.jpg`);
        const r = spawnSync(
          ff,
          ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(candidates[i].time), "-i", input, "-frames:v", "1", "-q:v", "3", f],
          { encoding: "utf8" }
        );
        if (r.status === 0 && existsSync(f)) files.push(f);
      }
      if (files.length) {
        const args = ["-hide_banner", "-loglevel", "error", "-y"];
        for (const f of files) args.push("-i", f);
        const scaled = files.map((_, i) => `[${i}:v]scale=360:360:force_original_aspect_ratio=decrease,pad=360:360:(ow-iw)/2:(oh-ih)/2:color=#141416[s${i}]`);
        const stack = files.length === 1 ? `[s0]null[out]` : `${files.map((_, i) => `[s${i}]`).join("")}hstack=inputs=${files.length}[out]`;
        args.push("-filter_complex", `${scaled.join(";")};${stack}`, "-map", "[out]", "-frames:v", "1", sheetPath);
        const sh = spawnSync(ff, args, { encoding: "utf8" });
        if (sh.status === 0 && existsSync(sheetPath)) writtenSheet = sheetPath;
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  return {
    video: input,
    cover: outPath,
    sheet: writtenSheet,
    best,
    candidates,
  };
}
