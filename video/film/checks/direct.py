# The film as a director looks at it: direct.py film.mp4 out.png
# Pace and words can be right and the film still leaves everybody cold: the same light from the first second to the last, a great
# moment that is no greater than the rest and then stands still, an opening that shows nothing. This measures exactly that and
# puts it into one picture: a strip of the film, its colours, its movement, its loudness, and the moment that is to be remembered.
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import FILM, MARKS, ROOT, at
from pace import drawn

FPS, RATE = 10, 8000
f, out = sys.argv[1], sys.argv[2]
q = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f]
W, H = map(int, subprocess.run(q, capture_output=True, text=True, check=True).stdout.strip().split(",")[:2])
w, h = (108, 192) if H > W else (192, 108)
c = ["ffmpeg", "-v", "error", "-i", f, "-vf", f"fps={FPS},scale={w}:{h}:flags=area,format=rgb24", "-f", "rawvideo", "-"]
rgb = np.frombuffer(subprocess.run(c, capture_output=True, check=True).stdout, np.uint8).reshape(-1, h, w, 3)
n, sec = len(rgb), len(rgb) / FPS
if sec < 3:
    sys.exit(print("directing    too short to judge"))
grey = (rgb @ np.array([0.299, 0.587, 0.114])).astype(np.int16)
pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True).stdout
snd = np.frombuffer(pcm, np.float32)
size = RATE // FPS
db = np.array([20 * np.log10(np.sqrt(np.mean(snd[i * size : (i + 1) * size] ** 2)) + 1e-4) if len(snd) > i * size else -80.0 for i in range(n)])
heard = db.max() > -60

move = np.concatenate([[0], (np.abs(np.diff(grey, axis=0)) > 8).mean((1, 2))])  # share of the picture that moves
plan = json.loads(p.read_text(encoding="utf-8")) if (p := ROOT / "plan.json").exists() else {}
moment = plan.get("moment") or ("turn" if "turn" in MARKS else None)
found = []
row = lambda name, text, bad="": found.append(f"  {name:22s} {text}" + (f"  << {bad}" if bad else ""))

# 1. the first picture, and how soon something happens
b = drawn(grey)
first = 100 * float(b[0].mean())
gone = [i for i in range(1, n) if (np.abs(grey[i] - grey[0]) > 12).mean() > 0.06]
begins = gone[0] / FPS if gone else sec
row("first picture", f"{first:.0f} % drawn, something happens after {begins:.1f} s", "begin in the middle of an event: whoever scrolls sees an empty picture" if first < 14 else "nobody waits that long: begin in the middle of a movement" if begins > 0.6 else "")

# 2. is there more than one place, one hour, one mood? The rim of the picture tells: how much of the film it has the same colour.
# Nine measured films: eight are at 27 to 51 %, or at 87 % because a stage was the idea; the one that looked like a draft at 100 %
rim = np.zeros((h, w), bool)
k = round(0.105 * min(w, h))
rim[:k], rim[-k:], rim[:, :k], rim[:, -k:] = True, True, True, True
edge = np.median(rgb[::5][:, rim], 1).astype(float)
same = 100 * float((np.sqrt(((edge[:, None] - edge[None]) ** 2).mean(-1)) < 14).mean(1).max())
row("ground and light", f"the same for {same:.0f} % of the film", "the picture never gets another hour or another place: let the light change with the story (F.mood, F.light)" if same > 70 else "")


# what is left of the difference between two pictures when the camera's own movement (nearer, farther, aside) is taken out
YY, XX = np.mgrid[0:h, 0:w]


def alive(a, b):
    a, b, best = a.astype(np.float32), b.astype(np.float32), 1.0
    B = np.fft.rfft2(b - b.mean())
    for z in np.linspace(0.93, 1.07, 15):
        yy = np.clip(((YY - h / 2) / z + h / 2).round().astype(int), 0, h - 1)
        xx = np.clip(((XX - w / 2) / z + w / 2).round().astype(int), 0, w - 1)
        r = a[yy, xx]
        c = np.fft.irfft2(np.conj(np.fft.rfft2(r - r.mean())) * B, (h, w))
        dy, dx = np.unravel_index(c.argmax(), c.shape)
        dy, dx = dy - h * (dy > h // 2), dx - w * (dx > w // 2)
        if abs(dy) > h // 6 or abs(dx) > w // 6:
            continue
        cut = (slice(max(0, dy) + 3, h + min(0, dy) - 3), slice(max(0, dx) + 3, w + min(0, dx) - 3))
        r, q = np.roll(r, (dy, dx), (0, 1))[cut], b[cut]
        near = [np.abs(np.roll(r, (u, v), (0, 1)) - q) for u in (-1, 0, 1) for v in (-1, 0, 1)]  # a line may lie one pixel aside
        best = min(best, float((np.min(near, 0) > 14).mean()))
    return best


# 3. the moment that is to be remembered: greater than everything before it, with a breath before and life after it
strong = np.convolve(move, np.ones(10) / 10, "valid")  # movement within one second
if moment and 0.5 < (m := at(moment)) < sec - 1:
    i = round(m * FPS)
    here = strong[max(0, i - 2) : i + 11].max()
    before = strong[: max(1, i - 10)].max()
    row("moment", f'"{moment}" at {m:.1f} s, {here / max(before, 0.01):.1f} times the movement before it', "something earlier is stronger: save the largest picture and the largest movement for it, or let it be the one great silence" if here < 0.5 * before else "")
    dead = most = 0
    for j in range(i + 4, min(n - 10, i + 70), 2):
        dead = dead + 0.2 if alive(grey[j], grey[j + 10]) < 0.15 else 0
        most = max(most, dead)
    row("after the moment", f"nothing but the camera moves for {most:.1f} s", "it opens and then hangs there like a poster: go into it, let things in it live" if most > 2.5 else "")
    if heard:
        calm, loud = float(np.median(db[max(0, i - 8) : max(1, i - 1)])), float(np.percentile(db[i : i + 12], 90))
        row("breath before it", f"{abs(loud - calm):.0f} dB between the breath and the moment", "no contrast: take the sound away just before it" if abs(loud - calm) < 8 else "")
else:
    row("moment", "not named", 'say in plan.json which mark is the moment to be remembered: "moment": "turn"')

# 4. does the picture lean to one side for long, with nothing on the other one?
x = (b.mean(1) * np.arange(b.shape[2])).sum(1) / np.maximum(b.mean(1).sum(1), 1e-6) / (b.shape[2] - 1)
side, i = [], 0
while i < n:
    j = i
    while j < n and b[j].any() and abs(x[j] - 0.5) > 0.2 and np.sign(x[j] - 0.5) == np.sign(x[i] - 0.5):
        j += 1
    if j - i > 1.5 * FPS:
        side.append(f"{'left' if x[i] < 0.5 else 'right'} {i / FPS:.1f}-{j / FPS:.1f} s")
    i = max(j, i + 1)
row("balance", ", ".join(side) or "fine", "everything on one side: is the emptiness on the other one meant, and does it look like it?" if side else "")

# 5. the last picture needs time
i = n - 1
while i > 0 and (np.abs(grey[i - 1] - grey[-1]) > 12).mean() < 0.05:
    i -= 1
rest = (n - i) / FPS
row("last picture", f"rests for {rest:.1f} s", "over before it has been seen" if rest < 0.8 else f"nothing happens in the last {100 * rest / sec:.0f} % of the film: end earlier, or let one thing in it live on" if rest > max(2.5, min(5, 0.17 * sec)) else "")
print("directing\n" + "\n".join(found))

# the picture
WD, LEFT, TOP = 1500, 92, 22
font, X = ImageFont.load_default(13), lambda s: LEFT + s / sec * WD
im = Image.new("RGB", (LEFT + WD + 8, TOP + 470), "white")
d = ImageDraw.Draw(im)
sh = 170 if H > W else 84
cols = max(1, WD // (sh * w // h))
for k in range(cols):
    t = min(n - 1, int((k + 0.5) / cols * n))
    im.paste(Image.fromarray(rgb[t]).resize((WD // cols, sh)), (LEFT + k * WD // cols, TOP))
y = TOP + 176
bar = rgb.reshape(n, h * w, 3)
bar = np.stack([np.percentile(bar, p, axis=1) for p in (85, 50, 15)])  # light, middle and shadow of every tenth of a second
im.paste(Image.fromarray(bar.astype(np.uint8)).resize((WD, 72), Image.NEAREST), (LEFT, y))
d.text((4, y + 28), "colours", fill="black", font=font)
for name, v, col, y0 in (("movement", move / max(move.max(), 0.05), "#0F766E", y + 160), ("loudness", np.clip((db + 60) / 54, 0, 1), "#6D28D9", y + 244)):
    d.text((4, y0 - 40), name, fill=col, font=font)
    for k in range(WD):
        d.line((LEFT + k, y0 - 72 * float(v[min(n - 1, k * n // WD)]), LEFT + k, y0), fill=col)
for name, s in MARKS.items():
    on = name == moment
    d.line((X(s), 18, X(s), y + 246), fill="#DC2626" if on else "#B9B9B9", width=3 if on else 1)
    d.text((X(s) + 3, 3), name, fill="#DC2626" if on else "#777777", font=font)
for s in range(0, int(sec) + 1, max(1, round(sec / 20))):
    d.text((X(s), y + 250), str(s), fill="black", font=font)
im.crop((0, 0, im.width, y + 268)).save(out)
