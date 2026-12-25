# a recorded person in the finished film: does the picture jump in plain sight, and do the lips fit the words? person.py film.mp4
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sound"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dsp import *
from config import SHAPE
import clips

f, FPS = sys.argv[1], FILM["fps"]
S = json.loads((BUILD / "speech.json").read_text(encoding="utf-8"))
q = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,avg_frame_rate", "-of", "csv=p=0", f]
W, H, rate = subprocess.run(q, capture_output=True, text=True, check=True).stdout.strip().split(",")[:3]
W, H, rate = int(W), int(H), float(rate.split("/")[0]) / float(rate.split("/")[1])
FILM_W, FILM_H = FILM["shapes"][SHAPE]


# A jump is covered by a cut (the face is a quarter larger or smaller, or somewhere else), by other surroundings, by something
# in front of it, or because nobody is in the picture. It is naked when the same face can be seen on both sides, equally large
# and in the same place, while everything around it stays
def gray(t, n):  # n pictures of the film from second t on
    c = ["ffmpeg", "-v", "error", "-ss", f"{max(0, t - 0.3 / rate):.4f}", "-i", f, "-an", "-frames:v", n, "-f", "rawvideo", "-pix_fmt", "gray", "-"]
    return np.frombuffer(subprocess.run([*map(str, c)], capture_output=True, check=True).stdout, np.uint8).reshape(-1, H, W)


def crop(a, x, y, size, box):  # the face, 48 pixels wide and high; box: which part of it, in heights of the face
    l, u, r, d = (int(round(p + size * q)) for p, q in zip((x, y, x, y), box))
    return np.asarray(Image.fromarray(a[max(0, u) : d, max(0, l) : r]).resize((48, 48), Image.BOX), float)


def around(a, x, y, size):  # how much of the picture beside the person is another one from the second to the third picture
    b = 8 * max(1, round(W / 480))
    a = a[:, : H // b * b, : W // b * b].reshape(len(a), H // b, b, W // b, b).mean((2, 4))
    d = np.abs(np.diff(a, axis=0))
    v, u = (np.arange(n) * b + b / 2 for n in a.shape[1:])
    beside = (np.abs(u[None] - x) > 0.9 * size) | (v[:, None] < y - 0.9 * size)
    return float((d[1] > np.maximum(7, 3 * np.maximum(d[0], d[2]) + 2))[beside].mean()) if beside.mean() > 0.08 else 0.0


def alike(a, b):  # 1: the same picture, whatever its light and colour
    return 0 if a.std() < 0.25 * b.std() else float(((a - a.mean()) * (b - b.mean())).mean() / (a.std() * b.std() + 1e-6))


heads, bare = json.loads((BUILD / "heads.json").read_text()) if (BUILD / "heads.json").exists() else [], []
cuts = [(p["from"], n / rate) for p in S["parts"][1:] if 2 <= (n := int(np.ceil(p["from"] * rate - 1e-6))) < DUR * rate - 1]
if cuts:
    node = ["node", ROOT / "checks/parts.js", "--faces", *(f"{q:.5f}" for _, t in cuts for q in (t - 1 / rate, t))]
    faces = json.loads(subprocess.run(node, capture_output=True, text=True, check=True).stdout.splitlines()[-1])
for (when, t), one, two in zip(cuts, faces[::2] if cuts else [], faces[1::2] if cuts else []):
    if not one or not two or max(one[2], two[2]) > 1.2 * min(one[2], two[2]) or np.hypot(one[0] - two[0], one[1] - two[1]) > 0.5 * one[2]:
        continue
    a, z, seen = gray(t - 2 / rate, 4), W / FILM_W, []
    if len(a) < 4:
        continue
    for i, (x, y, size) in ((1, one), (2, two)):  # is it the face that is there, or something in front of it?
        k, list_ = S["frames"][min(len(S["frames"]) - 1, int((t + (i - 2) / rate) * FPS + 1e-3))]
        c = clips.facts(S["parts"][k]["clip"])
        q = heads[k] if k < len(heads) and "x" in heads[k] else dict(x=c["w"] / 2, y=c["h"] * 0.36, size=c["h"] * 0.17)
        box = [max(-0.55, -x / size), max(-0.55, -y / size), min(0.55, (FILM_W - x) / size), min(0.55, (FILM_H - y) / size)]
        if box[2] - box[0] < 0.4 or box[3] - box[1] < 0.4:
            break  # hardly in the picture
        own = Image.open(ROOT / "build/clips" / S["parts"][k]["clip"] / f"{max(list_, key=lambda v: v[1])[0]:05d}.jpg").convert("L")
        seen.append(alike(crop(a[i], x * z, y * z, size * z, box), crop(np.asarray(own), q["x"], q["y"], q["size"], box)))
        if i == 1:
            d = [np.abs(crop(a[j], x * z, y * z, size * z, box) - crop(a[j + 1], x * z, y * z, size * z, box)).mean() for j in range(3)]
    if len(seen) == 2 and min(seen) > 0.6 and around(a, one[0] * z, one[1] * z, one[2] * z) < 0.5 and d[1] > 1.6 * max(d[0], d[2]) + 1:
        bare.append(f"{when:.2f}")
print("jumps        " + (f"{len(S['parts']) - 1} in the recording" if S["parts"][1:] else "none") + (f"  << in plain sight at {', '.join(bare)} s: cover it, or let the face be a quarter larger or smaller from there on" if bare else ""))


def shift(clip):  # do the single pictures show their own seconds? Some are looked up in the recording by its own time stamps
    c = clips.facts(clip)
    norm = lambda a: (a - a.mean((-2, -1), keepdims=True)) / (a.std((-2, -1), keepdims=True) + 1)
    used = sorted({i for q in S["frames"] if q and S["parts"][q[0]]["clip"] == clip for i, _ in q[1]})

    def look(i):
        t = c["a"] + i / c["fps"]
        q = ["ffmpeg", "-nostats", "-ss", max(0, t - 1.5), "-t", 2.6, "-copyts", "-start_at_zero", "-i", c["src"], "-an", "-vf"]
        q += [f"select='between(t,{t - 0.8:.4f},{t + 0.8:.4f})',scale=90:90:flags=area,format=gray,showinfo", "-fps_mode", "passthrough"]
        r = subprocess.run([*map(str, q), "-f", "rawvideo", "-"], capture_output=True)
        A = np.frombuffer(r.stdout, np.uint8).reshape(-1, 90, 90).astype(float)
        T = np.array([float(v) for v in re.findall(rb"pts_time:\s*([\d.]+)", r.stderr)])[: len(A)]
        one = Image.open(ROOT / "build/clips" / clip / f"{i:05d}.jpg").convert("L").resize((90, 90), Image.BOX)
        if len(T) == len(A) > 8:
            d = np.abs(norm(A) - norm(np.asarray(one, float))).mean((1, 2))
            if d.max() > 1.5 * d.min() + 0.01:  # something has to move, or all pictures look alike
                return min((t - v for v, e in zip(T, d) if e <= d.min() * 1.04 + 1e-4), key=abs)

    with ThreadPoolExecutor(3) as pool:
        o = [v for v in pool.map(look, used[len(used) // 12 :: max(1, len(used) // 6)]) if v is not None]
    return float(np.median(o)) if o else 0.0


late = {clip: shift(clip) for clip in {p["clip"] for p in S["parts"]}}
vox, off = np.load(BUILD / "vox.npy", mmap_mode="r"), []
for l in cues()["lines"]:
    if "clip" not in l or not l["words"] or l["t"] < 0 or l["end"] > DUR:
        continue
    c = clips.facts(l["clip"])
    n = range(int(l["t"] * FPS) + 1, int(l["end"] * FPS))
    seen = [(sum(i * s for i, s in S["frames"][k][1]) + 0.5) / c["fps"] + c["a"] - late[l["clip"]] - (k + 0.5) / FPS for k in n if S["frames"][k]]
    x = clips.sound(l["clip"], SR)[int(l["span"][0] * SR) : int(l["span"][1] * SR)].astype(float)
    pad = int(0.15 * SR)
    i = int(l["t"] * SR) - pad
    y = np.array(vox[:, max(0, i) : int(l["end"] * SR) + pad]).mean(0)
    x, y = bp(x, 300, 4000), bp(y, 300, 4000)
    if not seen or len(x) < SR // 5 or len(y) < len(x):
        continue
    lag = int(signal.correlate(y, x, "valid", "fft").argmax()) + max(0, i)  # where these words really start in the film
    ear = l["span"][0] - lag / SR  # recording minus film, as heard; `seen` is the same as seen
    off.append((round(1000 * (np.median(seen) - ear)), l["id"]))
if off:
    worst = max(off, key=lambda o: abs(o[0]))
    print(f"lips         {min(o[0] for o in off):+d} to {max(o[0] for o in off):+d} ms" + (f"  << {worst[1]} is {abs(worst[0])} ms off" if abs(worst[0]) > 45 else " (up to 45 nobody notices)"))
