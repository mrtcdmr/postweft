# looks at every rendered frame: single odd frames, black or frozen stretches, hard cuts
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import FILM, LANG, ROOT, SHAPE

FPS, (W, H) = FILM["fps"], FILM["shapes"][SHAPE]
k = 320 / max(W, H)
w, h = int(W * k) // 20 * 20, int(H * k) // 20 * 20


def rd(f):
    c = ["ffmpeg", "-v", "error", "-threads", "1", "-i", str(f), "-vf", f"scale={w}:{h}:flags=area"]
    r = subprocess.run([*c, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(r, np.uint8).reshape(-1, h, w, 3).astype(np.int16)


def change(A, s):  # largest change of any block between frames that are s apart
    o = []
    for i in range(0, len(A) - s, 400):
        a = A[i : i + 400 + s]
        d = np.abs(a[s:] - a[:-s]).mean(-1).reshape(-1, h // 10, 10, w // 10, 10).mean((2, 4))
        o.append(d.reshape(len(d), -1).max(1))
    return np.concatenate(o)


files = sorted((ROOT / "build" / f"{LANG}-{SHAPE}" / "chunks").glob("[0-9][0-9][0-9].mp4"))
A = np.concatenate(list(ThreadPoolExecutor(os.cpu_count()).map(rd, files)))
want = round(FILM["seconds"] * FPS)
d1, d2 = change(A, 1), change(A, 2)
# a frame unlike both neighbours, while the neighbours resemble each other
odd = [i + 1 for i in range(len(d2)) if min(d1[i], d1[i + 1]) > 14 and d2[i] < 0.45 * min(d1[i], d1[i + 1])]
black = np.where(A.mean((1, 2, 3)) < 2.0)[0]
step = np.concatenate([np.abs(np.diff(A[i : i + 401], axis=0)).mean((1, 2, 3)) for i in range(0, len(A) - 1, 400)])
still, run = [], 0
for i, v in enumerate(step < 0.02):
    run = run + 1 if v else 0
    if run == FPS // 2:
        still.append((i + 1 - run) / FPS)
say = lambda v: " ".join(f"{q:.2f}" for q in v[:20]) or "none"
print(f"frames       {len(A)}" + ("" if len(A) == want else f"  << film.json asks for {want}; render all chunks"))
print(
    "odd frames  ",
    say([i / FPS for i in odd]),
    "(look at these; fast counters and shakes can be harmless)" if odd else "",
)
print(
    "black        " + (f"{len(black)} frames, {black[0] / FPS:.2f}–{black[-1] / FPS:.2f} s" if len(black) else "none")
)
print("frozen from ", say(still))
print("hard cuts   ", say([(i + 1) / FPS for i in np.where(step > 22)[0]]))
