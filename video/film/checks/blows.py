# what happens at every mark of "sync", picture by picture: blows.py film.mp4 out.png
# A cut shows both of its sides; what is pressed, cut or struck happens in the middle of a shot, where nobody looks closely. One row
# for each mark: the whole picture with the place that changes, then that place shortly before, just before, at and after the blow.
# Does the finger touch the button, or stop above it? Does the thing that is struck answer at once? Did anything go before it was hit?
# A mark that is a cut has its two pictures on the sheet of the cuts.
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import FILM, at

f, out = sys.argv[1], Path(sys.argv[2])
out.unlink(missing_ok=True)
marks = [(at(m), m) for m in FILM.get("sync", [])][:16]
if not marks:
    sys.exit()
q = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "csv=p=0", f]
W, H, rate = subprocess.run(q, capture_output=True, text=True, check=True).stdout.strip().split(",")[:3]
W, H, fps = int(W), int(H), int(rate.split("/")[0]) / int(rate.split("/")[1])
steps = [-round(0.2 * fps), -max(1, round(0.07 * fps)), 0, max(1, round(0.07 * fps))]


def frames(t):  # only the few around this mark, in full size
    i = round(t * fps)
    a = max(0, i + steps[0])
    c = ["ffmpeg", "-v", "error", "-ss", f"{max(0, a / fps - 0.25 / fps):.4f}", "-i", f, "-frames:v", str(i + steps[-1] - a + 1), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    r = np.frombuffer(subprocess.run(c, capture_output=True, check=True).stdout, np.uint8).reshape(-1, H, W, 3)
    return [r[min(len(r) - 1, max(0, i + s - a))] for s in steps] if len(r) else None


def news(a, b):  # what is new in b when the camera's own movement is taken out: that is where it happens
    A, B = (np.fft.rfft2(v - v.mean()) for v in (a, b))
    X = np.conj(A) * B
    peak = np.fft.irfft2(X / (np.abs(X) + 1e-3), a.shape)
    dy, dx = np.unravel_index(peak.argmax(), a.shape)
    dy, dx = dy - a.shape[0] * (dy > a.shape[0] // 2), dx - a.shape[1] * (dx > a.shape[1] // 2)
    best = None
    for u, v in ((dy, dx), (0, 0)):
        near = [np.abs(np.roll(a, (u + i, v + j), (0, 1)) - b) for i in (-1, 0, 1) for j in (-1, 0, 1)]
        d = np.where(np.min(near, 0) > 10, np.min(near, 0), 0)
        for k, n in ((u, 0), (v, 1)):  # what came in at the edge is no news
            if k:
                d[(slice(None),) * n + (slice(0, k) if k > 0 else slice(k, None),)] = 0
        best = d if best is None or d.mean() < best.mean() else best
    return best


S = 260  # the side of a close picture
w = S * W // H
side = int(0.42 * min(W, H))
rows, font = [], ImageFont.load_default(14)
for t, name in marks:
    if (pics := frames(t)) is None:
        continue
    small = [np.asarray(Image.fromarray(p).convert("L").resize((W // 12, H // 12), Image.BOX)).astype(np.float32) for p in pics[1:]]
    change = [news(small[0], small[1]), news(small[1], small[2])]
    if max(c.mean() for c in change) > 25:
        continue
    change, n = sum(change), max(1, side // 12)
    sums = np.pad(change, ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    box = sums[n:, n:] - sums[:-n, n:] - sums[n:, :-n] + sums[:-n, :-n]
    r, c = np.unravel_index(box.argmax(), box.shape) if change.max() > 0 else ((H // 12 - n) // 2, (W // 12 - n) // 2)
    x0, y0 = min(W - side, int(c) * 12), min(H - side, int(r) * 12)
    o = Image.new("RGB", (w + 4 * (S + 4), S), "white")
    d, z = ImageDraw.Draw(o), S / H
    o.paste(Image.fromarray(pics[2]).resize((w, S)), (0, 0))
    d.rectangle((x0 * z, y0 * z, (x0 + side) * z, (y0 + side) * z), outline="#DC2626", width=2)
    for i, (p, s) in enumerate(zip(pics, steps)):
        x = w + 4 + i * (S + 4)
        o.paste(Image.fromarray(p[y0 : y0 + side, x0 : x0 + side]).resize((S, S)), (x, 0))
        text = f"{name} {t:.2f}" if s == 0 else f"{s / fps:+.2f}"
        d.rectangle((x, 0, x + 12 + 8 * len(text), 19), fill="#DC2626" if s == 0 else "black")
        d.text((x + 5, 1), text, fill="white", font=font)
    rows.append(o)
if rows:
    o = Image.new("RGB", (rows[0].width, len(rows) * (S + 8) - 8), "white")
    for k, r in enumerate(rows):
        o.paste(r, (0, k * (S + 8)))
    o.save(out)
