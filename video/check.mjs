// Post-render video quality check: streams, BT.709 color tags, audio loudness (LUFS/peak),
// single-frame visual glitches, near-black frames, frozen stretches, and flashing that can set off a seizure.
//   node video/check.mjs <file.mp4> [--json]
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

export function parseLoudness(stderr) {
  const idx = stderr.lastIndexOf("Summary:");
  const tail = idx >= 0 ? stderr.slice(idx) : stderr;
  const integrated = tail.match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/);
  const truePeak = tail.match(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/);
  return {
    lufs: integrated ? Number(integrated[1]) : null,
    truePeakDbtp: truePeak ? Number(truePeak[1]) : null,
  };
}

// More than three flashes within a second over a quarter of the picture are dangerous for people with photosensitive
// epilepsy (WCAG 2.3.1). A flash is a pair of changes, brighter and darker again: each by a tenth of full brightness or more,
// with the darker side below 0.8. Only changes that a quarter of the picture makes at the same time count: a fast camera
// changes every spot too, but one after the other. Returns [{ from, to, area }] in seconds and as a share of the picture.
export function findFlashing(raw, width, height, fps) {
  const linear = Float32Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const cols = Math.max(1, Math.floor(width / 10)), spots = cols * Math.max(1, Math.floor(height / 10));
  const frames = Math.floor(raw.length / (width * height * 3)), near = Math.floor(fps / 50), enough = spots / 4;
  const at = Array.from({ length: frames }, () => [0, 0]); // how many spots turn darker, brighter in this frame
  const changes = Array.from({ length: spots }, (_, spot) => {
    const list = [];
    let min = 1, max = 0, last = null;
    for (let frame = 0; frame < frames; frame++) {
      let light = 0;
      for (let y = 0; y < 10; y++) {
        let p = ((frame * height + Math.floor(spot / cols) * 10 + y) * width + (spot % cols) * 10) * 3;
        for (let x = 0; x < 10; x++, p += 3) light += 0.2126 * linear[raw[p]] + 0.7152 * linear[raw[p + 1]] + 0.0722 * linear[raw[p + 2]];
      }
      light /= 100;
      min = Math.min(min, light); max = Math.max(max, light);
      const up = last !== 1 && light - min >= 0.1 && min < 0.8 ? 1 : last !== 0 && max - light >= 0.1 && light < 0.8 ? 0 : null;
      if (up === null) continue;
      last = up; min = max = light;
      at[frame][up]++; list.push([frame, up]);
    }
    return list;
  });
  const together = (frame, up) => { let n = 0; for (let f = Math.max(0, frame - near); f <= Math.min(frames - 1, frame + near); f++) n += at[f][up]; return n >= enough; };
  const area = new Uint16Array(frames);
  for (const list of changes) {
    const turns = [];
    for (const [frame, up] of list) if (turns.at(-1)?.[1] !== up && together(frame, up)) turns.push([frame, up]);
    let done = -1; // a frame counts once for this spot
    for (let i = 6; i < turns.length; i++) {
      const [first, end] = [turns[i - 6][0], turns[i][0]];
      if (end - first < fps) for (let f = Math.max(first, done + 1); f <= end; f++) { area[f]++; done = f; }
    }
  }
  const found = [];
  for (let f = 0; f < frames; f++) {
    if (area[f] < enough) continue;
    const last = found.at(-1), share = area[f] / spots;
    if (last && last.end === f - 1) { last.end = f; last.share = Math.max(last.share, share); }
    else found.push({ start: f, end: f, share });
  }
  return found.map(({ start, end, share }) => ({ from: +(start / fps).toFixed(2), to: +(end / fps).toFixed(2), area: +share.toFixed(2) }));
}

export function analyzeFrames(raw, width, height, fps) {
  const frameSize = width * height * 3;
  const count = Math.floor(raw.length / frameSize);
  if (count < 2) {
    return { frameCount: count, glitches: [], blackFrames: 0, frozenFrom: [], hardCuts: [], flashing: [] };
  }

  const bx = Math.max(1, Math.floor(width / 10));
  const by = Math.max(1, Math.floor(height / 10));
  const blockMaxDiff = (idxA, idxB) => {
    const offA = idxA * frameSize;
    const offB = idxB * frameSize;
    let maxVal = 0;
    for (let gy = 0; gy < by; gy++) {
      for (let gx = 0; gx < bx; gx++) {
        let sum = 0;
        for (let dy = 0; dy < 10; dy++) {
          const row = (gy * 10 + dy) * width;
          for (let dx = 0; dx < 10; dx++) {
            const p = (row + gx * 10 + dx) * 3;
            sum += Math.abs(raw[offA + p] - raw[offB + p])
              + Math.abs(raw[offA + p + 1] - raw[offB + p + 1])
              + Math.abs(raw[offA + p + 2] - raw[offB + p + 2]);
          }
        }
        const mean = sum / 300;
        if (mean > maxVal) maxVal = mean;
      }
    }
    return maxVal;
  };

  const d1 = new Float32Array(count - 1);
  const frameMean = new Float32Array(count);
  const diffMean = new Float32Array(count - 1);

  for (let i = 0; i < count; i++) {
    const off = i * frameSize;
    let sum = 0;
    for (let p = 0; p < frameSize; p++) sum += raw[off + p];
    frameMean[i] = sum / frameSize;
    if (i > 0) {
      const prev = (i - 1) * frameSize;
      let dsum = 0;
      for (let p = 0; p < frameSize; p++) dsum += Math.abs(raw[off + p] - raw[prev + p]);
      diffMean[i - 1] = dsum / frameSize;
      d1[i - 1] = blockMaxDiff(i - 1, i);
    }
  }

  const glitches = [];
  for (let i = 0; i < count - 2; i++) {
    const minAdj = Math.min(d1[i], d1[i + 1]);
    if (minAdj > 14) {
      const d2 = blockMaxDiff(i, i + 2);
      if (d2 < 0.45 * minAdj) {
        glitches.push({ frame: i + 1, time: +((i + 1) / fps).toFixed(3), adj: Math.round(minAdj), skip: Math.round(d2) });
      }
    }
  }

  let blackFrames = 0;
  for (let i = 0; i < count; i++) if (frameMean[i] < 2.0) blackFrames++;

  const hardCuts = [];
  const frozenFrom = [];
  const freezeFrames = Math.max(15, Math.round(fps * 0.5));
  let run = 0;
  for (let i = 0; i < diffMean.length; i++) {
    if (diffMean[i] > 22) hardCuts.push(+((i + 1) / fps).toFixed(2));
    run = diffMean[i] < 0.02 ? run + 1 : 0;
    if (run === freezeFrames) frozenFrom.push(+((i - freezeFrames + 1) / fps).toFixed(2));
  }

  return { frameCount: count, glitches, blackFrames, frozenFrom, hardCuts, flashing: findFlashing(raw, width, height, fps) };
}

export function checkVideo(filePath, { ffmpeg = process.env.FFMPEG || "ffmpeg", ffprobe = process.env.FFPROBE } = {}) {
  const probeBin = ffprobe || (/(?:^|[\\/])ffmpeg(\.exe)?$/i.test(ffmpeg)
    ? ffmpeg.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1") : "ffprobe");
  const abs = resolve(filePath);

  const probed = spawnSync(probeBin, [
    "-v", "error", "-show_streams", "-show_format", "-of", "json", abs,
  ], { encoding: "utf8" });
  if (probed.status !== 0) throw new Error(`ffprobe failed: ${probed.stderr || probed.error?.message}`);
  const meta = JSON.parse(probed.stdout);
  const vStream = meta.streams.find((s) => s.codec_type === "video");
  const aStream = meta.streams.find((s) => s.codec_type === "audio");
  if (!vStream) throw new Error("No video stream found");

  const [num, den = 1] = String(vStream.r_frame_rate || "30/1").split("/").map(Number);
  const fps = den ? num / den : 30;
  const scanW = vStream.width > vStream.height ? 160 : 90;
  const scanH = vStream.width > vStream.height ? 90 : 160;

  const framesRes = spawnSync(ffmpeg, [
    "-v", "error", "-i", abs, "-an",
    "-vf", `scale=${scanW}:${scanH}:flags=area`,
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
  ], { maxBuffer: 256 * 1024 * 1024 });
  if (framesRes.status !== 0) throw new Error(`ffmpeg frame scan failed: ${framesRes.stderr?.toString()}`);
  const visual = analyzeFrames(framesRes.stdout, scanW, scanH, fps);

  let audio = { lufs: null, truePeakDbtp: null };
  if (aStream) {
    const loudRes = spawnSync(ffmpeg, [
      "-hide_banner", "-i", abs, "-vn",
      "-af", "ebur128=peak=true", "-f", "null", "-",
    ], { encoding: "utf8" });
    audio = parseLoudness(loudRes.stderr || "");
  }

  return {
    file: abs,
    sizeMb: +(Number(meta.format?.size || 0) / 1e6).toFixed(2),
    duration: +(Number(meta.format?.duration || 0)).toFixed(3),
    bitrateKbps: Math.round(Number(meta.format?.bit_rate || 0) / 1000),
    video: {
      codec: vStream.codec_name,
      profile: vStream.profile,
      width: vStream.width,
      height: vStream.height,
      fps: +fps.toFixed(2),
      pixFmt: vStream.pix_fmt,
      colorSpace: vStream.color_space || null,
      colorRange: vStream.color_range || null,
    },
    audio: aStream ? {
      codec: aStream.codec_name,
      sampleRate: Number(aStream.sample_rate || 0),
      channels: aStream.channels,
      ...audio,
    } : null,
    visual,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const args = process.argv.slice(2);
  const asJson = args.includes("--json");
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) { console.error("Usage: node video/check.mjs <file.mp4> [--json]"); process.exit(1); }
  let report;
  try { report = checkVideo(file); } catch (e) { console.error(e.message); process.exit(1); }
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const v = report.video;
    console.log(`file:     ${report.file}`);
    console.log(`video:    ${v.width}x${v.height} @ ${v.fps} fps, ${v.codec} (${v.pixFmt}, ${v.colorSpace || "untagged"}/${v.colorRange || "untagged"})`);
    console.log(`size:     ${report.sizeMb} MB, ${report.duration}s (${report.bitrateKbps} kbps)`);
    if (report.audio) {
      console.log(`audio:    ${report.audio.codec} ${report.audio.sampleRate} Hz ${report.audio.channels}ch | ${report.audio.lufs ?? "?"} LUFS | peak ${report.audio.truePeakDbtp ?? "?"} dBTP`);
    }
    console.log(`frames:   ${report.visual.frameCount} | glitches: ${report.visual.glitches.length} | near-black: ${report.visual.blackFrames} | frozen(>0.5s): ${report.visual.frozenFrom.length}`);
    if (report.visual.glitches.length) console.log(`glitches: ${JSON.stringify(report.visual.glitches)}`);
    if (report.visual.frozenFrom.length) console.log(`frozen:   ${report.visual.frozenFrom.join("s, ")}s`);
    for (const f of report.visual.flashing) console.log(`FLASHING: ${f.from}-${f.to}s, more than three flashes a second over ${Math.round(f.area * 100)}% of the picture. This can set off a seizure: slow it down, soften it or make it smaller`);
  }
}
