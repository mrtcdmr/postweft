# Is the film full and does it move? python3 pace.py film.mp4 [more.mp4]   (needs ffmpeg and numpy)
# The other checks only prove that a file is technically sound: a slow and empty film passes them all. This one looks at ten
# pictures a second and measures what a viewer feels. "<<" marks what to fix; the times say where.
import subprocess
import sys

import numpy as np

FPS = 10
LIMITS = dict(new=3, stand=25, still=30, drawn=42, bottom=60)  # from nine measured films: eight lively ones pass, a slow one fails on all five


def read(f):
    q = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f]
    W, H = map(int, subprocess.run(q, capture_output=True, text=True, check=True).stdout.strip().split(",")[:2])
    w, h = (108, 192) if H > W else (192, 108)
    c = ["ffmpeg", "-v", "error", "-i", f, "-vf", f"fps={FPS},scale={w}:{h}:flags=area,format=gray", "-f", "rawvideo", "-"]
    raw = subprocess.run(c, capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w).astype(np.int16), H > W


def differs(a, b):  # share of the picture that is not the same any more
    return float((np.abs(a - b) > 12).mean())


def stretches(a, share):  # cuts the film into stretches that stay within `share` of their first picture: (start, length)
    o, i = [], 0
    while i < len(a):
        j = i + 1
        while j < len(a) and differs(a[j], a[i]) < share:
            j += 1
        o.append((i / FPS, (j - i) / FPS))
        i = j
    return o


def drawn(a):  # which of the 12x12 blocks have something drawn in them
    n, h, w = a.shape
    k, X, Y = 12, np.zeros(a.shape, np.float32), np.zeros(a.shape, np.float32)
    X[:, :, :-1], Y[:, :-1, :] = np.diff(a, axis=2), np.diff(a, axis=1)
    cut = lambda v: v[:, : h // k * k, : w // k * k].reshape(n, h // k, k, w // k, k)
    b = cut(np.abs(X) + np.abs(Y)).max((2, 4)) > 24
    # lines that all run the same way are a ground (threads, boards, rain) and not something that was drawn on it
    xx, yy, xy = (cut(v).sum((2, 4)) for v in (X * X, Y * Y, X * Y))
    line, turn = b & (np.hypot(xx - yy, 2 * xy) > 0.85 * (xx + yy)), np.arctan2(2 * xy, xx - yy)
    main = np.arctan2((np.sin(turn) * line).sum((1, 2)), (np.cos(turn) * line).sum((1, 2)))[:, None, None]
    line &= np.cos(turn - main) > np.cos(np.radians(16))  # 16 because `turn` is twice the angle of the line
    return b & ~(line & (line.mean((1, 2)) > 0.25)[:, None, None])


def report(f):
    a, tall = read(f)
    sec = len(a) / FPS
    if sec < 3:
        return print(f"{f.split('/')[-1]}  ({sec:.1f} s): too short to judge its pace")
    new = [s for s, _ in stretches(a, 0.35)]
    gap = sec / len(new)
    same = [(l, s) for s, l in stretches(a, 0.12) if l > 4 and (s == 0 or s + l < sec - 0.3)]  # only the end card may stand
    stand = 100 * sum(l for l, _ in same) / sec
    d = np.array([differs(a[i + FPS], a[i]) for i in range(len(a) - FPS)])
    still = 100 * float((d < 0.05).mean())
    b = drawn(a)
    area = 100 * float(np.median(b.mean((1, 2))))
    q = a[:, -a.shape[1] // 4 :]
    low = 100 * float(np.mean([differs(q[i + FPS], q[i]) < 0.02 for i in range(len(q) - FPS)]))
    L = LIMITS
    row = lambda n, v, bad, why: print(f"  {n:22s} {v}" + (f"  << {why}" if bad else ""))
    print(f"{f.split('/')[-1]}  ({sec:.0f} s)")
    row("new picture every", f"{gap:.1f} s", gap > L["new"], f"at most {L['new']} s: more shots, closer and wider ones in turn")
    where = ": " + ", ".join(f"{l:.1f} s from {s:.1f}" for l, s in same) if same else ""
    row("stands longer than 4 s", f"{stand:.0f} % of the time{where}", stand > L["stand"], f"at most {L['stand']} %")
    row("hardly any movement", f"{still:.0f} % of the time", still > L["still"], f"at most {L['still']} %")
    row("drawn part of picture", f"{area:.0f} %", area < L["drawn"], f"at least {L['drawn']} %: bigger figures, closer shots, a world around them")
    if tall:
        row("bottom quarter asleep", f"{low:.0f} % of the time", low > L["bottom"], f"at most {L['bottom']} %: only text keeps away from the bottom, the picture goes all the way down")


if __name__ == "__main__":
    for f in sys.argv[1:]:
        report(f)
