# the colours of a recording, put right gently: "color": true in film.json "clips", or "color": { "like": "other clip" } so that
# two takes belong together. Measured on pictures spread over the clip, the same correction for all of them, so nothing
# flickers. What it does: things without a colour become grey, the darkest and the lightest parts use the range, and a
# picture that is too dark or too pale comes to the middle. Every step has a limit; a red evening stays a red evening
import subprocess
from concurrent.futures import ThreadPoolExecutor
import numpy as np

WAYS = ("red", "green", "blue")


def pictures(src, a, b, light, n=24, w=160):  # n small pictures between two seconds, 0…1; light: the filter clips.py uses
    def one(t):
        c = ["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", str(src), "-an", "-frames:v", "1", "-vf", f"{light}scale={w}:-2:flags=area,format=rgb24", "-f", "rawvideo", "-"]
        return np.frombuffer(subprocess.run(c, capture_output=True).stdout, np.uint8)

    with ThreadPoolExecutor(4) as p:
        return np.stack([x.reshape(-1, w, 3).astype(np.float32) / 255 for x in p.map(one, np.linspace(a, b, n + 2)[1:-1]) if len(x)])


def measure(A):  # what is wrong with these pictures
    p = A.reshape(-1, 3)
    bright = p @ (0.2126, 0.7152, 0.0722)
    use = p[(bright > 0.12) & (bright < 0.92) & (p.max(1) < 0.97)]
    gain, flat = np.ones(3), 1.0
    if len(use) > 200:
        for _ in range(5):  # the fifth of the picture with the least colour is probably grey, white or black in life
            q = use * gain
            colour = (q.max(1) - q.min(1)) / q.max(1)
            flat = np.quantile(colour, 0.2)
            mean = use[colour <= flat].mean(0)
            gain = mean.mean() / mean
    y = (p * gain) @ (0.2126, 0.7152, 0.0722)
    low, middle, high = np.percentile(y, [1, 50, 99])
    return dict(gain=gain, colour=float(flat), low=float(low), middle=float(middle), high=float(high), mean=p.mean(0), spread=p.std(0))


def correct(m, like=None):  # new = (old * k + o) ** g for red, green, blue
    if like:
        k = np.clip(like["spread"] / m["spread"], 0.7, 1.5)
        o = m["mean"] + np.clip(like["mean"] - m["mean"], -0.25, 0.25) - m["mean"] * k
        return dict(k=k, o=o, g=1.0)
    # nothing in the picture without a colour, or a cast so strong that it is meant: leave most of it
    much = 0.8 if m["colour"] < 0.12 and np.abs(np.log(m["gain"])).max() < 0.3 else 0.3
    gain = np.clip(m["gain"] ** much, 0.85, 1.18)
    low, high = min(max(m["low"] - 0.02, 0), 0.07), min(max(m["high"] + 0.02, 0.8), 1)
    middle = np.clip((m["middle"] - low) / (high - low), 0.02, 0.98)
    g = np.clip(np.log(np.clip(middle, 0.42, 0.74)) / np.log(middle), 0.72, 1.25)  # a white wall may be bright
    return dict(k=gain / (high - low), o=np.full(3, -low / (high - low)), g=float(g))


def apply(A, c):
    return np.clip(A * c["k"] + c["o"], 0, 1) ** c["g"]


def as_filter(c):  # the same for ffmpeg
    f = lambda i: f"'255*pow(clip(val/255*{c['k'][i]:.5f}+{c['o'][i]:.5f}\\,0\\,1)\\,{c['g']:.4f})'"
    return f"lutrgb=r={f(0)}:g={f(1)}:b={f(2)},"


def words(m, c):  # what the correction does, for people
    k = c["k"] / c["k"].mean()
    o = [f"{'more' if v > 1 else 'less'} {n} ({(v - 1) * 100:+.0f}%)" for n, v in zip(WAYS, k) if abs(v - 1) > 0.025]
    before, after = m["middle"], float(np.mean((np.clip(m["middle"] * c["k"] + c["o"], 0, 1)) ** c["g"]))
    if abs(after - before) > 0.02:
        o.append(f"{'lighter' if after > before else 'darker'} (its middle from {before * 100:.0f}% to {after * 100:.0f}%)")
    if c["k"].mean() > 1.06:
        o.append("more contrast")
    return ", ".join(o)
