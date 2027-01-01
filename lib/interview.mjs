// Two-speaker interview & podcast editor:
//   - split: 9:16 top/bottom split-screen from two separate cameras or one wide two-person shot
//   - switch: automatic active-speaker camera switching driven by local audio RMS energy
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { probeVideo, resolveFfmpeg, resolveTargetSize, verifyOutput } from "./quick-edit.mjs";

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

export function measureAudioRmsWindows(filePath, { windowSec = 0.25, sampleRate = 16000 } = {}) {
  const res = spawnSync(
    resolveFfmpeg(),
    ["-hide_banner", "-loglevel", "error", "-i", filePath, "-vn", "-ac", "1", "-ar", String(sampleRate), "-f", "s16le", "-"],
    { maxBuffer: 64 * 1024 * 1024 }
  );
  if (res.status !== 0 || !res.stdout) {
    throw new Error(`Could not read audio track from ${filePath}`);
  }
  const buf = res.stdout;
  const samplesPerWin = Math.max(1, Math.round(sampleRate * windowSec));
  const totalSamples = Math.floor(buf.length / 2);
  const windows = [];
  for (let start = 0; start < totalSamples; start += samplesPerWin) {
    const end = Math.min(totalSamples, start + samplesPerWin);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = buf.readInt16LE(i * 2) / 32768;
      sumSq += s * s;
    }
    windows.push(Math.sqrt(sumSq / Math.max(1, end - start)));
  }
  return windows;
}

export function planSpeakerSwitches(rmsA, rmsB, { windowSec = 0.25, minHold = 1.5, marginRatio = 1.3, silenceFloor = 0.015 } = {}) {
  const count = Math.min(rmsA.length, rmsB.length);
  if (!count) return [];
  const holdWindows = Math.max(1, Math.round(minHold / windowSec));
  const picks = [];
  let current = (rmsB[0] || 0) > (rmsA[0] || 0) * marginRatio ? 1 : 0;
  let held = 0;

  for (let i = 0; i < count; i++) {
    const a = rmsA[i] || 0;
    const b = rmsB[i] || 0;
    let wanted = current;
    if (Math.max(a, b) >= silenceFloor) {
      if (current === 0 && b > a * marginRatio) wanted = 1;
      else if (current === 1 && a > b * marginRatio) wanted = 0;
    }
    if (wanted !== current && held >= holdWindows) {
      current = wanted;
      held = 1;
    } else {
      held++;
    }
    picks.push(current);
  }

  const segments = [];
  let startIdx = 0;
  for (let i = 1; i <= picks.length; i++) {
    if (i === picks.length || picks[i] !== picks[startIdx]) {
      segments.push({
        speaker: picks[startIdx],
        start: round3(startIdx * windowSec),
        end: round3(i * windowSec),
      });
      startIdx = i;
    }
  }
  return segments;
}

export function renderSplitScreen({
  inputA,
  inputB = null,
  out,
  width = 1080,
  height = 1920,
  clean = false,
  lufs = -14,
  preset = "medium",
  crf = 19,
} = {}) {
  const fileA = resolve(inputA);
  if (!existsSync(fileA)) throw new Error(`Video not found: ${fileA}`);
  const fileB = inputB ? resolve(inputB) : null;
  if (fileB && !existsSync(fileB)) throw new Error(`Second video not found: ${fileB}`);

  const infoA = probeVideo(fileA);
  const infoB = fileB ? probeVideo(fileB) : null;
  const halfH = Math.floor(height / 2 / 2) * 2;
  const fps = Math.min(60, Math.max(24, Math.round(infoA.fps)));
  const duration = infoB ? Math.min(infoA.duration, infoB.duration) : infoA.duration;
  const outPath = resolve(out || fileA.replace(/(\.[^.]+)$/, "_split.mp4"));

  const args = ["-hide_banner", "-loglevel", "error", "-y", "-i", fileA];
  if (fileB) args.push("-i", fileB);

  const filters = [];
  if (fileB) {
    filters.push(`[0:v]trim=0:${duration.toFixed(3)},setpts=PTS-STARTPTS,fps=${fps},scale=${width}:${halfH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${halfH},setsar=1[top]`);
    filters.push(`[1:v]trim=0:${duration.toFixed(3)},setpts=PTS-STARTPTS,fps=${fps},scale=${width}:${halfH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${halfH},setsar=1[bot]`);
  } else {
    // Single wide two-person shot: split left half (top) and right half (bottom)
    filters.push(`[0:v]fps=${fps},split=2[left][right]`);
    filters.push(`[left]crop=iw/2:ih:0:0,scale=${width}:${halfH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${halfH},setsar=1[top]`);
    filters.push(`[right]crop=iw/2:ih:iw/2:0,scale=${width}:${halfH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${halfH},setsar=1[bot]`);
  }
  filters.push(`[top][bot]vstack=inputs=2,format=yuv420p[vout]`);

  const hasAudio = infoA.hasAudio && (!infoB || infoB.hasAudio);
  const aPost = [];
  if (clean) aPost.push("highpass=f=80", "afftdn=nf=-25", "acompressor=threshold=-20dB:ratio=2.5");
  if (lufs != null) aPost.push(`loudnorm=I=${lufs}:TP=-1.5:LRA=11`);

  if (hasAudio) {
    if (fileB) {
      filters.push(`[0:a]atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo[a0]`);
      filters.push(`[1:a]atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo[a1]`);
      filters.push(`[a0][a1]amix=inputs=2:duration=shortest:normalize=0${aPost.length ? "," + aPost.join(",") : ""}[aout]`);
    } else {
      filters.push(`[0:a]aresample=48000,aformat=channel_layouts=stereo${aPost.length ? "," + aPost.join(",") : ""}[aout]`);
    }
  }

  args.push("-filter_complex", filters.join(";"), "-map", "[vout]");
  if (hasAudio) args.push("-map", "[aout]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000");
  else args.push("-an");
  args.push("-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", outPath);

  const ff = spawnSync(resolveFfmpeg(), args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (ff.status !== 0) throw new Error(`Split-screen render failed: ${(ff.stderr || "").slice(-400)}`);

  const verify = verifyOutput(outPath, { targetLufs: lufs, expectAudio: hasAudio });
  return { mode: "split", output: outPath, duration: verify.info.duration, verify };
}

export function renderActiveSpeaker({
  inputA,
  inputB,
  out,
  aspect = "9:16",
  minHold = 1.5,
  windowSec = 0.25,
  clean = false,
  lufs = -14,
  preset = "medium",
  crf = 19,
} = {}) {
  const fileA = resolve(inputA);
  const fileB = resolve(inputB);
  if (!existsSync(fileA)) throw new Error(`Video A not found: ${fileA}`);
  if (!existsSync(fileB)) throw new Error(`Video B not found: ${fileB}`);

  const infoA = probeVideo(fileA);
  const infoB = probeVideo(fileB);
  if (!infoA.hasAudio || !infoB.hasAudio) {
    throw new Error("Active-speaker switching requires audio tracks on both camera files.");
  }

  const rmsA = measureAudioRmsWindows(fileA, { windowSec });
  const rmsB = measureAudioRmsWindows(fileB, { windowSec });
  const switches = planSpeakerSwitches(rmsA, rmsB, { windowSec, minHold });
  if (!switches.length) throw new Error("Could not compute speaker switch timeline.");

  const { width, height } = resolveTargetSize(aspect, infoA.width, infoA.height);
  const fps = Math.min(60, Math.max(24, Math.round(infoA.fps)));
  const totalDur = Math.min(infoA.duration, infoB.duration, switches[switches.length - 1].end);
  const outPath = resolve(out || fileA.replace(/(\.[^.]+)$/, "_switched.mp4"));

  const filters = [];
  const vInputs = [];
  switches.forEach((seg, idx) => {
    const end = Math.min(totalDur, seg.end);
    if (end <= seg.start + 0.02) return;
    filters.push(
      `[${seg.speaker}:v]trim=start=${seg.start.toFixed(3)}:end=${end.toFixed(3)},setpts=PTS-STARTPTS,fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height},setsar=1[v${idx}]`
    );
    vInputs.push(`[v${idx}]`);
  });

  if (vInputs.length === 1) filters.push(`${vInputs[0]}format=yuv420p[vout]`);
  else filters.push(`${vInputs.join("")}concat=n=${vInputs.length}:v=1:a=0,format=yuv420p[vout]`);

  const aPost = [];
  if (clean) aPost.push("highpass=f=80", "afftdn=nf=-25", "acompressor=threshold=-20dB:ratio=2.5");
  if (lufs != null) aPost.push(`loudnorm=I=${lufs}:TP=-1.5:LRA=11`);
  filters.push(`[0:a]atrim=0:${totalDur.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo[a0]`);
  filters.push(`[1:a]atrim=0:${totalDur.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo[a1]`);
  filters.push(`[a0][a1]amix=inputs=2:duration=shortest:normalize=0${aPost.length ? "," + aPost.join(",") : ""}[aout]`);

  const args = [
    "-hide_banner", "-loglevel", "error", "-y",
    "-i", fileA, "-i", fileB,
    "-filter_complex", filters.join(";"),
    "-map", "[vout]", "-map", "[aout]",
    "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart",
    outPath,
  ];
  const ff = spawnSync(resolveFfmpeg(), args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (ff.status !== 0) throw new Error(`Active-speaker render failed: ${(ff.stderr || "").slice(-400)}`);

  const verify = verifyOutput(outPath, { targetLufs: lufs, expectAudio: true });
  return { mode: "switch", output: outPath, switches, duration: verify.info.duration, verify };
}
