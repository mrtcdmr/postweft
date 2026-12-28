# checks the finished file: size, loudness, planned silences, hiss, picture and sound on the marks named in "sync", and
# whether the notes named in "tunes" can be heard through everything else
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sound"))
from dsp import *

f, FPS = sys.argv[1], FILM["fps"]
run = lambda *c: subprocess.run(c, capture_output=True, check=True).stdout
p = json.loads(run("ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", f))
v = next(s for s in p["streams"] if s["codec_type"] == "video")
size = int(p["format"]["size"]) / 1e6
print(
    f"file         {size:.1f} MB, {float(p['format']['duration']):.2f} s, {v['width']}x{v['height']}, {v['avg_frame_rate']} fps"
    + ("  << larger than max_mb" if size > FILM.get("max_mb", 1e9) else "")
)
a = np.frombuffer(
    run("ffmpeg", "-v", "error", "-i", f, "-vn", "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"), np.float32
)
a = a.reshape(-1, 2).T.astype(float)
peak = 20 * np.log10(max(np.abs(signal.resample_poly(c, 4, 1)).max() for c in a))
print(f"loudness     {lufs(a):.1f} LUFS, true peak {peak:.1f} dBTP" + ("  << above -0.5" if peak > -0.5 else ""))
for x, y in FILM.get("silences", []):
    x, y = at(x), at(y)
    q = a[:, int((x + 0.05) * SR) : int((y - 0.05) * SR)]
    r = 20 * np.log10(np.sqrt((q**2).mean()) + 1e-10)
    print(f"silence      {x:.2f}–{y:.2f} s: " + ("true silence" if r < -90 else f"<< not silent, {r:.0f} dBFS"))
bands, noisy = np.geomspace(300, 10000, 24), []  # noise that never pauses; in good films it stays 12 dB below the whole
for s in range(a.shape[1] // SR - 1):
    x = a[:, s * SR : (s + 2) * SR].mean(0)
    q, _, Z = signal.stft(x, SR, nperseg=8192, scaling="psd")
    P = np.percentile(np.abs(Z) ** 2, 25, axis=1) / 0.288  # a steady noise lies under 0.288 of its mean a quarter of the time
    n = sum(np.percentile(P[(q >= lo) & (q < hi)], 30) * (hi - lo) for lo, hi in zip(bands, bands[1:]))  # between the notes
    if (x**2).mean() > 1e-5 and 10 * np.log10(n / (x**2).mean() + 1e-12) > -11:
        noisy = noisy[:-1] + [(noisy[-1][0], s + 2)] if noisy and s < noisy[-1][1] else noisy + [(s, s + 2)]
noisy = ", ".join(f"{x}–{y} s" for x, y in noisy if y - x > 2)
print("hiss         " + (f"<< at {noisy}: an instrument that got wrong notes, or wind and noise too loud" if noisy else "none"))
w, h = (320, 180) if v["width"] > v["height"] else (180, 320)


def rises(x, t, r=0.12):  # every rise of sound near t: [(its jump in level, how clear it is, second), ...]
    i = max(0, int((t - r) * SR) - 480)
    seg = np.abs(x[:, i : int((t + r) * SR)]).max(0)
    e = np.array([seg[k : k + 96].max() for k in range(0, len(seg) - 96, 48)])
    o = []
    for k in range(10, len(e) - 3):
        low = e[max(0, k - 9) : k + 1].max()
        o.append((e[k : k + 12].max() - low, e[k + 3] / (low + 0.004), (i + (k + 2) * 48) / SR))
    return [h for k, h in enumerate(o) if h[1] == max(g[1] for g in o[max(0, k - 20) : k + 21])]


def onset(t):  # the hit near t; a beat of the score may stand right next to it, and the effects alone tell them apart
    own, clear = BUILD / "sfx.npy", lambda hits: [h for h in hits if h[1] >= 1.6]
    mine = clear(rises(np.load(own, mmap_mode="r"), t)) if own.exists() else []
    near, hits = max(mine)[2] if mine else t, rises(a, t) or [(0, 0, t)]
    hit = min(clear(hits), key=lambda h: abs(h[2] - near)) if clear(hits) else max(hits, key=lambda h: h[1])
    return hit[2], hit[1]


def jump(t, heard, r=0.12):  # the strongest change of picture near t; or the one with which it sets in all at once, if that
    # is closer to what is heard: paper that tears opens with the hit and goes on opening
    n = max(0, round((t - r) * FPS))
    c = [
        "ffmpeg",
        "-v",
        "error",
        "-ss",
        f"{max(0, n / FPS - 0.004):.4f}",
        "-i",
        f,
        "-an",
        "-frames:v",
        str(int(2 * r * FPS) + 1),
    ]
    A = np.frombuffer(
        run(*c, "-vf", f"scale={w}:{h}:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"), np.uint8
    )
    d = np.abs(np.diff(A.reshape(-1, h, w, 3).astype(float), axis=0)).mean((1, 2, 3))
    k = int(d.argmax())
    first = next((i for i in range(1, k) if d[i] > 0.4 * d[k] and d[i] > 3 * (np.median(d[:i]) + 0.05)), k)
    return min(((n + 1 + i) / FPS for i in (k, first)), key=lambda q: abs(q - heard)), d[k] / (np.median(d) + 0.05)


for name in FILM.get("sync", []):
    t = at(name)
    s, sk = onset(t)
    q, qk = jump(t, s)
    weak = [n for n, k in (("sound", sk), ("picture", qk)) if k < 1.6]
    note = (
        f"  << no clear hit in the {' and '.join(weak)}"
        if weak
        else "  << more than 50 ms apart"
        if abs(s - q) > 0.05
        else ""
    )
    print(f"sync         {name} at {t:.3f}: sound {1000 * (s - t):+.0f} ms, picture {1000 * (q - t):+.0f} ms{note}")


rest = [m for m in FILM.get("marks", {}) if m not in FILM.get("sync", [])]
if rest:
    print(f'sync         not measured: {", ".join(rest)} (whatever is pressed, cut or hits on screen belongs into "sync")')


def pitch(n):  # "Bb4" -> 70
    k = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)[n[0]] + n.count("#") - n[1:].count("b")
    return k + 12 * (int(n.lstrip("ABCDEFGb#")) + 1)


def loud(t, f, d):  # level of one frequency from t on
    s = a[:, int(t * SR) : int((t + d) * SR)].mean(0)
    if not len(s):
        return 0.0
    return abs((s * np.hanning(len(s)) * np.exp(-2j * np.pi * f * np.arange(len(s)) / SR)).sum()) / len(s)


# ["turn", "F5 A5 - C6", 0.25]: from that mark on, a note every 0.25 s
for start, notes, step in FILM.get("tunes", []):
    tune, lost, d = [n if n == "-" else pitch(n) for n in notes.split()], [], min(0.4, max(0.1, step * 0.92))
    for i, m in enumerate(tune):
        if m == "-":
            continue
        t, hz = at(start) + i * step + 0.005, lambda k: 440 * 2 ** ((k - 69) / 12)
        near = [k for k in range(m - 7, m + 8) if k not in tune and abs(hz(k) - hz(m)) > 2.2 / d]
        louder = sum(loud(t, hz(k), d) > loud(t, hz(m), d) for k in near)
        if louder > 1:  # one louder neighbour is harmony, two hide the note
            lost.append(f"{notes.split()[i]} at {t:.2f}")
    print(f"tune         {start}: " + (f"<< hard to hear: {', '.join(lost)}" if lost else "every note can be heard"))
