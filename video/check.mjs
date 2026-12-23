// Post-render video quality check: streams, BT.709 color tags, audio loudness (LUFS/peak),
// single-frame visual glitches, near-black frames, and frozen stretches.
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

export function analyzeFrames(raw, width, height, fps) {
  const frameSize = width * height * 3;
  const count = Math.floor(raw.length / frameSize);
  if (count < 2) {
    return { frameCount: count, glitches: [], blackFrames: 0, frozenFrom: [], hardCuts: [] };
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

  return { frameCount: count, glitches, blackFrames, frozenFrom, hardCuts };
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
  const report = checkVideo(file);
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
  }
}
