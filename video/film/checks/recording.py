# the first look at a recorded video, before any idea: recording.py file.mov out.png
# What is it, where was it cut before, where does somebody speak, where is it quiet, how clean is the sound? The sheet has one
# picture a second. Times are seconds of the recording, the same that "words", "from", "to" and "skip" use.
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

f, out = sys.argv[1], sys.argv[2]
run = lambda *c: subprocess.run([str(q) for q in c], capture_output=True).stdout
p = json.loads(run("ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", f))
v = next((s for s in p["streams"] if s["codec_type"] == "video"), None)
if not v:
    sys.exit(f"{f}: no picture in it")
turned = any(abs(int(d.get("rotation", 0))) % 180 == 90 for d in v.get("side_data_list", []))
W, H = (v["height"], v["width"]) if turned else (v["width"], v["height"])
a, b = v["avg_frame_rate"].split("/")
rate, long = float(a) / float(b), float(p["format"]["duration"])
hdr = v.get("color_transfer") in ("arib-std-b67", "smpte2084")
print(f"recording    {Path(f).name}: {W}x{H}, {rate:.5g} pictures a second, {long:.2f} s, {int(p['format']['size']) / 1e6:.0f} MB{', HDR' if hdr else ''}")
print(f"             a film with {round(rate) * (2 if rate < 40 else 1)} pictures a second suits it (\"fps\"), or its motion stutters")

w, h = (96, 170) if H > W else (170, 96)
raw = run("ffmpeg", "-v", "error", "-i", f, "-an", "-vf", f"fps=30:start_time=0,scale={w}:{h}:flags=area,format=gray", "-f", "rawvideo", "-")
A = np.frombuffer(raw, np.uint8).reshape(-1, h, w).astype(np.int16)
d = np.concatenate([np.abs(np.diff(A[i : i + 401], axis=0)).mean((1, 2)) for i in range(0, len(A) - 1, 400)])
near = np.array([np.median(np.concatenate([d[max(0, i - 8) : i], d[i + 1 : i + 9]])) for i in range(len(d))])
jump = [(i + 1) / 30 for i in range(len(d)) if d[i] > max(5, 5 * near[i])]
fast, i = [], 0  # an old transition (a slide, a zoom, a blur) is many quick pictures in a row
while i < len(d):
    j = i
    while j < len(d) and d[j] > max(6, 3.5 * np.median(d)):
        j += 1
    if j - i >= 4:
        fast.append(f"{i / 30:.2f}–{j / 30:.2f}")
    i = j + 1
print("cuts in it   " + (" ".join(f"{t:.2f}" for t in jump) + ' (leave them out with "skip": [[from, to]])' if jump else "none found"))
if fast:
    print("quick moves  " + "  ".join(fast[:14]) + " (old transitions, or the camera moved: look)")
# what never changes, in every take: a logo, a caption box, a frame that is burnt in
if len(A) > 60:
    s = A[:: max(1, len(A) // 60)].astype(float).std(0)
    edge = np.abs(np.gradient(A[:: max(1, len(A) // 60)].mean(0))[0]) + np.abs(np.gradient(A[:: max(1, len(A) // 60)].mean(0))[1])
    fixed = (s < 2.5) & (edge > 14)
    if jump and fixed.sum() > 12:
        r, c = np.where(fixed)
        print(f"burnt in?    something stands still through all cuts around x {c.min() * W // w}–{c.max() * W // w}, y {r.min() * H // h}–{r.max() * H // h}")

# are the colours right? The sheet shows some pictures as they are, and below them with "color": true
sys.path.insert(0, str(Path(__file__).parent.parent))
import clips
import color
from PIL import Image

P = color.pictures(f, 0, long, clips.rgb(v, H)[0], 12, 200)
m = color.measure(P)
c = color.correct(m)
shot = Path(out).with_name(Path(out).stem + "-color.png")
Image.fromarray((np.concatenate([np.concatenate(list(q[:: max(1, len(q) // 6)][:6]), 1) for q in (P, color.apply(P, c))]) * 255).astype(np.uint8)).save(shot)
print(f"colours      {color.words(m, c) + ' would help' if color.words(m, c) else 'nothing to correct'}: above as it is, below with \"color\": true: {shot}")

raw = run("ffmpeg", "-v", "error", "-i", f, "-vn", "-af", "aresample=async=1:first_pts=0", "-f", "f32le", "-ac", "1", "-ar", "48000", "-")
x = np.frombuffer(raw, np.float32).astype(float)
if not len(x) or np.abs(x).max() < 1e-4:
    sys.exit(print("sound        none"))
from scipy import signal

y = signal.sosfilt(signal.butter(2, [120, 6000], "band", fs=48000, output="sos"), x)
e = 10 * np.log10((y[: len(y) // 480 * 480].reshape(-1, 480) ** 2).mean(1) + 1e-10)
low, high = np.percentile(e, 10), np.percentile(e, 95)
say, quiet, i = e > low + 0.42 * (high - low), [], 0
while i < len(say):
    j = i
    while j < len(say) and not say[j]:
        j += 1
    if j - i >= 18:
        quiet.append(f"{i / 100:.2f}–{j / 100:.2f}")
    i = max(j, i + 1)
print(f"speech       {say.mean() * 100:.0f}% of the time; quiet, so that a cut can lie there: {'  '.join(quiet[:60]) or 'nowhere'}")
clip = int((np.abs(x) > 0.995).sum())
print(
    f"sound        voice {high:.0f} dB, noise under it {low:.0f} dB"
    + (f"  << only {high - low:.0f} dB apart: cleaning will be heard" if high - low < 25 else "")
    + (f"  << {clip} samples are clipped" if clip > 60 else "")
)
here = Path(__file__).with_name("sheet.py")
r = subprocess.run([sys.executable, "-B", str(here), f, out, str(max(1, round(long / 120)))], capture_output=True, text=True)
print(f"look at      {out}" if not r.returncode else r.stderr[-300:])
