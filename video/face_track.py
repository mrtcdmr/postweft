#!/usr/bin/env python3
"""Lightweight local face/subject tracker for automatic vertical reframing.

Usage: python3 video/face_track.py input.mp4 [--fps 2] [--max-keys 24]
Outputs JSON: { "method": "haar" | "motion" | "center", "keyframes": [{ "t": 0.0, "x": 0.5, "y": 0.42 }, ...] }
"""
import argparse
import json
import os
import subprocess
import sys


def resolve_ffmpeg():
    return os.environ.get("FFMPEG") or "ffmpeg"


def probe_size(path):
    ff = resolve_ffmpeg()
    probe = os.environ.get("FFPROBE") or (ff[:-6] + "ffprobe" if ff.endswith("ffmpeg") and os.path.exists(ff[:-6] + "ffprobe") else "ffprobe")
    r = subprocess.run(
        [probe, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", path],
        capture_output=True, text=True, check=True,
    )
    d = json.loads(r.stdout)
    v = d["streams"][0]
    return int(v["width"]), int(v["height"]), float(d["format"].get("duration") or 0)


def detect_with_opencv(path, sample_fps):
    import cv2
    cascade_path = os.path.join(cv2.data.haarcascades, "haarcascade_frontalface_default.xml")
    if not os.path.exists(cascade_path):
        return None
    clf = cv2.CascadeClassifier(cascade_path)
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        return None
    native_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    step = max(1, round(native_fps / sample_fps))
    points, idx = [], 0
    last = (0.5, 0.42)
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if idx % step == 0:
            h, w = frame.shape[:2]
            scale = min(1.0, 400.0 / max(1, w))
            small = cv2.resize(frame, (max(1, int(w * scale)), max(1, int(h * scale))))
            gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
            faces = clf.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=4, minSize=(24, 24))
            if len(faces):
                # Pick the largest face in frame
                fx, fy, fw, fh = max(faces, key=lambda f: f[2] * f[3])
                sh, sw = gray.shape[:2]
                last = ((fx + fw * 0.5) / sw, (fy + fh * 0.45) / sh)
            points.append({"t": round(idx / native_fps, 3), "x": round(last[0], 4), "y": round(last[1], 4)})
        idx += 1
    cap.release()
    return points if points else None


def detect_with_ffmpeg_motion(path, sample_fps):
    w, h, _ = probe_size(path)
    sw = 160
    sh = max(2, int(round(h * sw / max(1, w))) // 2 * 2)
    cmd = [
        resolve_ffmpeg(), "-v", "error", "-i", path, "-an",
        "-vf", f"fps={sample_fps},scale={sw}:{sh}:flags=area,format=gray",
        "-f", "rawvideo", "-",
    ]
    r = subprocess.run(cmd, capture_output=True)
    if r.returncode != 0 or not r.stdout:
        return [{"t": 0.0, "x": 0.5, "y": 0.42}]
    frame_size = sw * sh
    buf = r.stdout
    count = len(buf) // frame_size
    if count <= 1:
        return [{"t": 0.0, "x": 0.5, "y": 0.42}]

    points = []
    last_x = 0.5
    prev = buf[:frame_size]
    points.append({"t": 0.0, "x": 0.5, "y": 0.42})
    # Focus on upper-middle band where a speaker's head/shoulders usually sit
    y0, y1 = int(sh * 0.1), int(sh * 0.75)
    for i in range(1, count):
        cur = buf[i * frame_size : (i + 1) * frame_size]
        col_w = [0] * sw
        total = 0
        for y in range(y0, y1):
            row = y * sw
            for x in range(sw):
                d = abs(cur[row + x] - prev[row + x])
                if d > 12:
                    col_w[x] += d
                    total += d
        if total > sw * 8:
            cx = sum(x * col_w[x] for x in range(sw)) / (total * sw)
            last_x = max(0.15, min(0.85, cx))
        points.append({"t": round(i / sample_fps, 3), "x": round(last_x, 4), "y": 0.42})
        prev = cur
    return points


def smooth_and_simplify(points, alpha=0.35, deadband=0.04, max_keys=24):
    if not points:
        return [{"t": 0.0, "x": 0.5, "y": 0.42}]
    smoothed = [dict(points[0])]
    sx, sy = points[0]["x"], points[0]["y"]
    for p in points[1:]:
        nx = p["x"] if abs(p["x"] - sx) > deadband else sx
        ny = p["y"] if abs(p["y"] - sy) > deadband else sy
        sx = sx + alpha * (nx - sx)
        sy = sy + alpha * (ny - sy)
        smoothed.append({"t": p["t"], "x": round(sx, 4), "y": round(sy, 4)})

    if len(smoothed) <= 2:
        return smoothed
    # Keep first, last, and points where x/y shifts noticeably
    kept = [smoothed[0]]
    for p in smoothed[1:-1]:
        if abs(p["x"] - kept[-1]["x"]) >= 0.025 or abs(p["y"] - kept[-1]["y"]) >= 0.025:
            kept.append(p)
    kept.append(smoothed[-1])
    if len(kept) > max_keys:
        step = (len(kept) - 1) / (max_keys - 1)
        kept = [kept[round(i * step)] for i in range(max_keys)]
    return kept


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("--fps", type=float, default=2.0)
    ap.add_argument("--max-keys", type=int, default=24)
    args = ap.parse_args()

    method = "haar"
    pts = None
    try:
        pts = detect_with_opencv(args.video, args.fps)
    except Exception:
        pts = None
    if not pts:
        method = "motion"
        pts = detect_with_ffmpeg_motion(args.video, args.fps)
    keys = smooth_and_simplify(pts, max_keys=args.max_keys)
    print(json.dumps({"method": method, "keyframes": keys}))


if __name__ == "__main__":
    main()
