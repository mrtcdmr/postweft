#!/usr/bin/env python3
"""Score sampled frames of a video for sharpness, exposure balance, and optional face/open-eye clarity.

Usage: python3 video/pick_cover.py input.mp4 [--samples 16] [--top 3]
Outputs JSON: { "duration": ..., "candidates": [{ "time": 2.4, "score": 84.2, "sharpness": ..., "luma": ..., "face": bool, "eyes": int }] }
"""
import argparse
import json
import os
import subprocess
import sys


def resolve_ffmpeg():
    return os.environ.get("FFMPEG") or "ffmpeg"


def resolve_ffprobe():
    ff = resolve_ffmpeg()
    if os.environ.get("FFPROBE"):
        return os.environ["FFPROBE"]
    if ff.endswith("ffmpeg") and os.path.exists(ff[:-6] + "ffprobe"):
        return ff[:-6] + "ffprobe"
    return "ffprobe"


def probe_video(path):
    r = subprocess.run(
        [resolve_ffprobe(), "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", path],
        capture_output=True, text=True, check=True,
    )
    d = json.loads(r.stdout)
    v = d["streams"][0]
    return int(v["width"]), int(v["height"]), float(d["format"].get("duration") or 0)


def score_frames_stdlib(path, width, height, duration, samples):
    sw = 240
    sh = max(2, int(round(height * sw / max(1, width))) // 2 * 2)
    fps = max(0.25, samples / max(0.5, duration))
    r = subprocess.run(
        [resolve_ffmpeg(), "-v", "error", "-i", path, "-an", "-vf", f"fps={fps:.4f},scale={sw}:{sh}:flags=area,format=gray", "-f", "rawvideo", "-"],
        capture_output=True,
    )
    if r.returncode != 0 or not r.stdout:
        return []
    frame_size = sw * sh
    count = len(r.stdout) // frame_size
    results = []
    for i in range(count):
        t = round(i / fps, 3)
        if duration > 2.0 and (t < duration * 0.04 or t > duration * 0.96):
            continue
        buf = r.stdout[i * frame_size : (i + 1) * frame_size]
        # Compute mean luma and gradient sharpness (Laplacian-like edge energy)
        total_luma = sum(buf)
        mean_luma = total_luma / frame_size
        grad_sum = 0
        grad_sq = 0
        n = 0
        for y in range(1, sh - 1, 2):
            row = y * sw
            up = (y - 1) * sw
            dn = (y + 1) * sw
            for x in range(1, sw - 1, 2):
                lap = abs(4 * buf[row + x] - buf[row + x - 1] - buf[row + x + 1] - buf[up + x] - buf[dn + x])
                grad_sum += lap
                grad_sq += lap * lap
                n += 1
        sharp = (grad_sq / max(1, n)) - (grad_sum / max(1, n)) ** 2
        # Exposure penalty: ideal luma 75-185
        exp_penalty = 0.0
        if mean_luma < 45:
            exp_penalty = (45 - mean_luma) * 1.5
        elif mean_luma > 220:
            exp_penalty = (mean_luma - 220) * 1.5
        score = round(max(0.0, sharp * 0.05 - exp_penalty), 2)
        results.append({"time": t, "score": score, "sharpness": round(sharp, 1), "luma": round(mean_luma, 1), "face": False, "eyes": 0})
    return results


def enhance_with_opencv(path, candidates):
    import cv2
    face_xml = os.path.join(cv2.data.haarcascades, "haarcascade_frontalface_default.xml")
    eye_xml = os.path.join(cv2.data.haarcascades, "haarcascade_eye.xml")
    if not os.path.exists(face_xml):
        return candidates
    face_clf = cv2.CascadeClassifier(face_xml)
    eye_clf = cv2.CascadeClassifier(eye_xml) if os.path.exists(eye_xml) else None
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        return candidates
    for c in candidates:
        cap.set(cv2.CAP_PROP_POS_MSEC, c["time"] * 1000.0)
        ok, frame = cap.read()
        if not ok:
            continue
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        faces = face_clf.detectMultiScale(gray, 1.15, 4, minSize=(32, 32))
        if len(faces):
            fx, fy, fw, fh = max(faces, key=lambda f: f[2] * f[3])
            c["face"] = True
            c["score"] = round(c["score"] + 25.0, 2)
            if eye_clf is not None:
                roi = gray[fy : fy + int(fh * 0.6), fx : fx + fw]
                eyes = eye_clf.detectMultiScale(roi, 1.1, 3, minSize=(10, 10))
                c["eyes"] = int(len(eyes))
                if len(eyes) >= 2:
                    c["score"] = round(c["score"] + 20.0, 2)
                elif len(eyes) == 1:
                    c["score"] = round(c["score"] + 8.0, 2)
    cap.release()
    return candidates


def pick_spaced(candidates, top_n, duration):
    ranked = sorted(candidates, key=lambda c: (-c["score"], c["time"]))
    min_gap = max(0.6, duration / max(4, top_n * 2.5))
    chosen = []
    for c in ranked:
        if all(abs(c["time"] - p["time"]) >= min_gap for p in chosen):
            chosen.append(c)
            if len(chosen) >= top_n:
                break
    if not chosen and ranked:
        chosen = ranked[:top_n]
    return chosen


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("--samples", type=int, default=16)
    ap.add_argument("--top", type=int, default=3)
    args = ap.parse_args()

    w, h, dur = probe_video(args.video)
    cands = score_frames_stdlib(args.video, w, h, dur, args.samples)
    try:
        cands = enhance_with_opencv(args.video, cands)
    except Exception:
        pass
    picked = pick_spaced(cands, args.top, dur)
    print(json.dumps({"duration": round(dur, 3), "candidates": picked}))


if __name__ == "__main__":
    main()
