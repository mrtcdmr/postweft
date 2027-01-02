# the last picture before every cut next to the first one after it: cuts.py film.mp4 out.png
# What the hero carries on the left must still be there on the right: a stamp, a new part, its place, its mood. The sheet also
# shows cuts into an empty picture, shots that follow one another with the same framing, and grounds that end too early.
# With a plan.json it also names the cuts that nobody planned: either a shot is missing there, or something jumps in one frame.
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import ROOT, at

f, out = sys.argv[1], Path(sys.argv[2])
out.unlink(missing_ok=True)
q = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "csv=p=0", f]
W, H, rate = subprocess.run(q, capture_output=True, text=True, check=True).stdout.strip().split(",")[:3]
W, H, fps = int(W), int(H), int(rate.split("/")[0]) / int(rate.split("/")[1])


def read(w, h, pick, form, deep):
    c = ["ffmpeg", "-v", "error", "-i", f, "-vf", f"{pick}scale={w}:{h}:flags=area,format={form}"]
    r = subprocess.run([*c, "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(r, np.uint8).reshape(-1, h, w, *deep)


w, h = (108, 192) if H > W else (192, 108)
a = read(w, h, "", "gray", ())
d = [np.abs(np.diff(a[i : i + 401].astype(np.int16), axis=0)).mean((1, 2)) for i in range(0, len(a) - 1, 400)]
d = np.concatenate([[0, 0], *d, [0, 0]])  # d[i + 1]: from picture i - 1 to i
near = lambda i: max(d[i - 1], d[i], d[i + 2], d[i + 3], 0.05) * 4 if fps > 12 else max(d[i], d[i + 2], 0.05) * 1.5  # draft
large = lambda i: (np.abs(a[i].astype(np.int16) - a[i - 1]) > 8).mean() > 0.3  # a sheet of paper that lands is no cut
plan = json.loads((ROOT / "plan.json").read_text(encoding="utf-8")).get("shots", []) if (ROOT / "plan.json").exists() else []
known = [at(q.get("at", 0)) for q in plan] + [at(c) for q in plan for c in q.get("cuts", [])]
meant = lambda i, by: min((abs(i / fps - k) for k in known), default=9) <= by
cuts = [i for i in range(1, len(a)) if d[i + 1] > max(6, near(i))]
if fps <= 12:  # in a draft a button that goes down jumps as well: only what changes much of the picture, or is planned, is a cut
    cuts = [i for i in cuts if large(i) or meant(i, 1 / fps + 0.01)]
if not cuts:
    sys.exit(print("cuts         none"))
print(f"cuts         {len(cuts)}: " + " ".join(f"{i / fps:.1f}" for i in cuts))
if (ROOT / "plan.json").exists():
    if odd := [f"{i / fps:.2f}" for i in cuts if large(i) and not meant(i, 1.5 / fps + 0.05)]:
        print(f'  << {", ".join(odd)} s: no shot of plan.json begins here. Look at the two pictures: does something jump, go out or change its colour from one frame to the next? A cut that is meant belongs into the plan (a shot, or "cuts": [{odd[0]}] in the shot it is in)')
for w in (240, 210, 180, 160, 140, 120, 100, 80):  # as large as fits into one sheet that can still be read
    w = w if H > W else w * 3 // 2
    h, cols = w * H // W, 1800 // (2 * w + 14)
    if -(-len(cuts) // cols) * (h + 10) <= 1800:
        break
pick = "select='" + "+".join(f"eq(n,{i - 1})+eq(n,{i})" for i in cuts) + "',setpts=N/25/TB,fps=25,"  # an even rate, or ffmpeg drops some of them
im = read(w, h, pick, "rgb24", (3,))
order = sorted({n for i in cuts for n in (i - 1, i)})  # two cuts in a row share a picture
cols = min(cols, len(cuts))
o = Image.new("RGB", (cols * (2 * w + 14) - 12, -(-len(cuts) // cols) * (h + 10) - 10), "white")
draw, font = ImageDraw.Draw(o), ImageFont.load_default(14)
for k, i in enumerate(cuts):
    x, y = k % cols * (2 * w + 14), k // cols * (h + 10)
    for n, X in ((i - 1, x), (i, x + w + 2)):
        o.paste(Image.fromarray(im[order.index(n)]), (X, y))
    draw.rectangle((x + w + 2, y, x + w + 44, y + 18), fill="black")
    draw.text((x + w + 5, y + 1), f"{i / fps:.1f}", fill="white", font=font)
o.save(out)
