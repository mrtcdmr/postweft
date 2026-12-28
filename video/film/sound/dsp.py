# shared signal helpers: film.json, filters, loudness (BS.1770), dynamics, reverb, file access
import json
import subprocess
import sys
import numpy as np
from pathlib import Path
from types import SimpleNamespace
from scipy import signal
from scipy.ndimage import minimum_filter1d

SR = 48000
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import FILM, LANG, OPENING, ROOT, TAG, WORK, at

SHARED = ROOT / "build" / f"score{TAG}" if TAG else ROOT / "build"  # the score is the same in every language
SHARED.mkdir(parents=True, exist_ok=True)
BUILD = WORK
DUR = FILM["seconds"]
N = int(round(DUR * SR))  # length of the film in samples


def cues():
    return json.loads((BUILD / "cues.json").read_text(encoding="utf-8"))


def save(f, x):  # a stereo part of the film as build/<f>.npy
    np.save(f, x[:, :N].astype(np.float32))


def silence(x, soft=0.0033):  # the film's planned silences are digital zero
    for a, b in FILM.get("silences", []):
        i, j, n = int(at(a) * SR), int(at(b) * SR), int(soft * SR)
        q = np.abs(x[:, i:j]).max(0) if j > i else np.zeros(0)  # does something start in there? Then nobody will hear it
        e = q[: len(q) // 480 * 480].reshape(-1, 480).max(1)
        lost = [k for k in range(6, len(e)) if e[k] > 0.003 and e[k] > 4 * e[k - 6 : k].max()]
        if lost:
            s = sorted({round(at(a) + k * 480 / SR, 1) for k in lost})
            print(f"silence {at(a):g}–{at(b):g} s  << mutes what starts at {', '.join(f'{v:g}' for v in s[:6])} s: end the silence there")
        x[:, max(0, i - n) : i] *= np.linspace(1, 0, i - max(0, i - n))
        x[:, i:j] = 0
    return x


def lines():
    return {
        l["id"]: [l["t"], l["end"], *([w["w"], w["a"], w["b"]] for w in l["words"])] for l in cues()["lines"]
    }  # id -> start, end, [word, from, to]...


def rd(f):
    return np.frombuffer(
        subprocess.run(
            ["ffmpeg", "-v", "error", "-i", f, "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"],
            capture_output=True,
            check=True,
        ).stdout,
        np.float32,
    ).astype(np.float64)


def hits(name):
    """When the things of F.physics(name) or F.bounce(name) hit something: .t second, .db from 0 (the hardest) down, .force 1…0,
    .pan -1…1, .x and .y in the picture, .i, .id
    for h in hits("coins"): S.add(drum(700, 0.12, 40), h.t, -20 + h.db, h.pan)"""
    f = BUILD / "hits.json"
    found = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    if name not in found:
        sys.exit(f"hits: no scene has an F.physics or F.bounce with the name {name!r}" + (f"; there are: {', '.join(found)}" if found else ""))
    return [SimpleNamespace(**h, db=float(20 * np.log10(max(1e-3, h["force"])))) for h in found[name]]


def clip(name):  # the sound of a video from film.json "clips", from the same second as its picture: S.add(clip("demo"), at("proof"), -14)
    c = FILM["clips"][name]
    f, a = ROOT / "assets" / c["file"], float(c.get("from", 0))
    q = ["ffmpeg", "-v", "error", "-ss", str(a), "-i", str(f), *(["-t", str(float(c["to"]) - a)] if "to" in c else [])]
    r = subprocess.run([*q, "-vn", "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True)
    if r.returncode or not r.stdout:
        sys.exit(f"clip {name}: {c['file']} has no sound")
    return fade(np.frombuffer(r.stdout, np.float32).reshape(-1, 2).T.astype(np.float64), 0.02, 0.05)


def sos(kind, fc, order=2):
    return signal.butter(order, np.array(fc) / (SR / 2), kind, output="sos")


def hp(x, f, o=2):
    return signal.sosfilt(sos("high", f, o), x, axis=-1)


def lp(x, f, o=2):
    return signal.sosfilt(sos("low", f, o), x, axis=-1)


def bp(x, a, b, o=2):
    return signal.sosfilt(sos("band", [a, b], o), x, axis=-1)


def peq(x, f, g, q=1.0):
    A = 10 ** (g / 40)
    w = 2 * np.pi * f / SR
    al = np.sin(w) / (2 * q)
    b = np.array([1 + al * A, -2 * np.cos(w), 1 - al * A])
    a = np.array([1 + al / A, -2 * np.cos(w), 1 - al / A])
    return signal.lfilter(b / a[0], a / a[0], x, axis=-1)


def shelf(x, f, g, hi=True, s=0.9):
    A = 10 ** (g / 40)
    w = 2 * np.pi * f / SR
    al = np.sin(w) / 2 * np.sqrt((A + 1 / A) * (1 / s - 1) + 2)
    c = np.cos(w)
    r = 2 * np.sqrt(A) * al
    if hi:
        b = [
            A * ((A + 1) + (A - 1) * c + r),
            -2 * A * ((A - 1) + (A + 1) * c),
            A * ((A + 1) + (A - 1) * c - r),
        ]
        a = [(A + 1) - (A - 1) * c + r, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - r]
    else:
        b = [
            A * ((A + 1) - (A - 1) * c + r),
            2 * A * ((A - 1) - (A + 1) * c),
            A * ((A + 1) - (A - 1) * c - r),
        ]
        a = [(A + 1) + (A - 1) * c + r, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - r]
    b = np.array(b) / a[0]
    a = np.array(a) / a[0]
    return signal.lfilter(b, a, x, axis=-1)


# BS.1770 K-weighting (48 kHz)
KB1, KA1 = (
    np.array([1.53512485958697, -2.69169618940638, 1.19839281085285]),
    np.array([1, -1.69065929318241, 0.73248077421585]),
)
KB2, KA2 = np.array([1.0, -2.0, 1.0]), np.array([1, -1.99004745483398, 0.99007225036621])


def kw(x):
    return signal.lfilter(KB2, KA2, signal.lfilter(KB1, KA1, x, axis=-1), axis=-1)


def lufs(x):
    x = np.atleast_2d(x)
    y = kw(x)
    n = int(0.4 * SR)
    h = int(0.1 * SR)
    if y.shape[1] < n:
        y = np.pad(y, ((0, 0), (0, n - y.shape[1])))
    z = np.array([sum(np.mean(c[i : i + n] ** 2) for c in y) for i in range(0, y.shape[1] - n + 1, h)]) + 1e-12
    l = -0.691 + 10 * np.log10(z)
    k = l > -70
    if not k.any():
        return -99
    g = -0.691 + 10 * np.log10(z[k].mean()) - 10
    k &= l > g
    return -0.691 + 10 * np.log10(z[k].mean())


def env_follow(x, att, rel):
    a = np.exp(-1 / (att * SR))
    r = np.exp(-1 / (rel * SR))
    y = np.abs(x)
    D = 48
    m = len(y) // D * D
    yy = y[:m].reshape(-1, D).max(1)
    a = a**D
    r = r**D
    o = np.empty(len(yy))
    e = 0.0
    for i, v in enumerate(yy):
        e = (a * e + (1 - a) * v) if v > e else (r * e + (1 - r) * v)
        o[i] = e
    return np.interp(np.arange(len(x)), np.arange(len(o)) * D + D / 2, o)


def comp(x, thr=-22, ratio=2.6, att=0.006, rel=0.14, knee=6, mk=0, side=None):
    e = 20 * np.log10(env_follow(x if side is None else side, att, rel) + 1e-7)
    o = e - thr
    g = np.where(
        o < -knee / 2,
        0,
        np.where(o > knee / 2, o * (1 / ratio - 1), (1 / ratio - 1) * (o + knee / 2) ** 2 / (2 * knee)),
    )
    return x * 10 ** ((g + mk) / 20)


def fade(x, a=0.004, b=0.01):
    x = x.copy()
    n = int(a * SR)
    m = int(b * SR)
    if n > 0:
        x[..., :n] *= np.sin(np.linspace(0, np.pi / 2, n)) ** 2
    if m > 0:
        x[..., -m:] *= np.cos(np.linspace(0, np.pi / 2, m)) ** 2
    return x


def ir(sec, rt, pre=0.0, bright=6000, dark=1800, seed=1, early=()):
    rng = np.random.default_rng(seed)
    n = int(sec * SR)
    t = np.arange(n) / SR
    out = []
    for ch in range(2):
        a = rng.standard_normal(n)
        hi = hp(lp(a, bright), dark) * 10 ** (-3 * t / (rt * 0.55))
        lo = lp(a, dark) * 10 ** (-3 * t / rt)
        y = hi * 0.8 + lo
        y *= np.minimum(1, t / 0.012)
        for d, g in early:
            k = int((d + (ch - 0.5) * 0.0017) * SR)
            y[k] += g * 12
        y = np.concatenate([np.zeros(int(pre * SR)), y])
        out.append(y / np.sqrt(np.sum(y**2)))
    return np.array(out)


def rev(x, h):
    x = np.atleast_2d(x)
    x = np.vstack([x, x]) if x.shape[0] == 1 else x
    return np.stack([signal.fftconvolve(x[c], h[c]) for c in range(2)])


def pan(x, p):
    a = (p + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)]) * np.sqrt(2) * 0.7071 * 1.18921


def put(buf, x, t, g=1.0):
    i = int(round(t * SR))
    x = np.atleast_2d(x)
    x = np.vstack([x, x]) if x.shape[0] == 1 else x
    if i < 0:
        x = x[:, -i:]
        i = 0
    n = min(x.shape[1], buf.shape[1] - i)
    if n > 0:
        buf[:, i : i + n] += x[:, :n] * g


def atempo(x, r):  # pitch-preserving stretch
    p = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "f32le",
            "-ar",
            str(SR),
            "-ac",
            "1",
            "-i",
            "-",
            "-af",
            f"atempo={r:.5f}",
            "-f",
            "f32le",
            "-",
        ],
        input=x.astype(np.float32).tobytes(),
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(p, np.float32).astype(np.float64)


def wav(f, x):
    from scipy.io import wavfile

    wavfile.write(f, SR, np.clip(x, -1, 1).T.astype(np.float32))


def db(g):
    return 10 ** (np.asarray(g) / 20)


def peaks(x):  # true peak, four times oversampled
    return np.abs(signal.resample_poly(x, 4, 1)).reshape(-1, 4).max(1)


def limiter(x, p, ceil=-1.9, look=0.004, rel=0.09):  # AAC and MP3 add up to ~1.3 dB on dense transients, so leave room
    n, D = int(look * SR), 24
    g = minimum_filter1d(np.minimum(1, db(ceil) / np.maximum(p, 1e-9)), 2 * n + 1)
    r, y, o = np.exp(-D / (rel * SR)), 1.0, []
    for v in g[: len(g) // D * D].reshape(-1, D).min(1):
        y = min(v, 1 - (1 - y) * r)
        o.append(y)
    s = np.repeat(o, D)
    s = np.minimum(np.concatenate([s, np.full(len(g) - len(s), s[-1])]), g)
    w = np.hanning(2 * n + 1)
    s = signal.fftconvolve(np.pad(s, n, mode="edge"), w / w.sum(), "valid")
    return x * np.minimum(s, 1), s


def finish(x, want=-14.5):  # one loudness (LUFS) for a whole piece -> the sound, its gain in dB, what the limiter did
    x = hp(x, 27, 2)
    e = 20 * np.log10(env_follow(np.abs(hp(x, 90, 1)).max(0), 0.018, 0.22) + 1e-7)
    x = shelf(x * db(-np.maximum(0, e + 13) * (1 - 1 / 1.6)), 9500, 1.2, True, 0.8)
    if lufs(x) < -70:
        raise SystemExit("the mix is silent")
    p, g = np.maximum(peaks(x[0]), peaks(x[1])), want - lufs(x)
    for _ in range(4):
        y, s = limiter(x * db(g), p * db(g))
        g += (want - lufs(y)) * 0.95
    tp = true_peak(y)
    if tp > -1.75:
        y *= db(-1.8 - tp)
    return y, g, s


def true_peak(x):  # dBTP
    return 20 * np.log10(max(peaks(c).max() for c in x) + 1e-9)
