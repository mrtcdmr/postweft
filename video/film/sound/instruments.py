# instruments and sounds, synthesized from scratch: no samples, so no licences. Every instrument takes a note as a name
# ("D3", "Bb4") or as a frequency (hz("D3")), so the two can never be mixed up.
from functools import wraps
from dsp import *
from lead_check import LeadCheck

TAU = 2 * np.pi


def tt(d):
    return np.arange(int(d * SR)) / SR


NM = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


class Hz(float):  # what hz() returns, so that whoever gets it knows that it is a frequency
    pass


def mid(s):  # a name, a note number (50) or a frequency (hz(), or any number above 127) -> note number
    if not isinstance(s, str):
        return 69 + 12 * np.log2(s / 440) if isinstance(s, Hz) or s > 127 else s
    k = NM[s[0]]
    i = 1
    while s[i] in "#b":
        k += 1 if s[i] == "#" else -1
        i += 1
    return k + 12 * (int(s[i:]) + 1)


def hz(s):
    return s if isinstance(s, Hz) else Hz(440 * 2 ** ((mid(s) - 69) / 12))


def named(play):  # an instrument that thinks in Hz takes "D3" as well
    @wraps(play)
    def f(*a, **k):
        return play(*(hz(q) if isinstance(q, str) and i == 0 else q for i, q in enumerate(a)), **k)

    return f


def rms_db(x, w=0.1):  # loudest 100 ms window, K-weighted
    x = np.atleast_2d(x)
    y = kw(x)
    n = int(w * SR)
    p = (y**2).sum(0) / (1 if x.shape[0] == 1 else 1)
    p = np.concatenate([p, np.zeros(n)])
    c = np.cumsum(np.concatenate([[0], p]))
    m = (c[n :: n // 4][:] - c[:-n][:: n // 4][: len(c[n :: n // 4])]).max() / n
    return -0.691 + 10 * np.log10(m + 1e-12)


def nrm(x, db):
    return x * 10 ** ((db - rms_db(x)) / 20)


def saw(f, ph=0.0):
    dt = f / SR
    p = (np.cumsum(dt) + ph) % 1.0
    y = 2 * p - 1
    a = p < dt
    t = p[a] / dt[a]
    y[a] -= t + t - t * t - 1
    b = p > 1 - dt
    t = (p[b] - 1) / dt[b]
    y[b] -= t * t + t + t + 1
    return y


def curve(pts, n):
    p = np.array(pts, float)
    return np.interp(np.arange(n) / SR, p[:, 0], p[:, 1])


def adsr(n, a, r, s=1.0, d=0.0):  # attack, release; sustain slope
    t = np.arange(n) / SR
    T = n / SR
    e = np.minimum(1, t / max(a, 1e-4))
    e = np.sin(e * np.pi / 2) ** 1.5
    e *= np.where(t > T - r, np.cos(np.clip((t - (T - r)) / r, 0, 1) * np.pi / 2) ** 2, 1)
    if d > 0:
        e *= s + (1 - s) * np.exp(-t / d)
    return e


# ---- drums
@named
def drum(f0=64, vel=1.0, dec=6.0, slap=0.5, seed=0, dur=1.3, jing=0.0):
    r = np.random.default_rng(seed + 100)
    n = int(dur * SR)
    t = np.arange(n) / SR
    y = np.zeros(n)
    f = f0 * (1 + 0.75 * vel * np.exp(-t * 34) + 0.10 * np.exp(-t * 7))
    ph = TAU * np.cumsum(f) / SR
    y += np.sin(ph) * np.exp(-t * dec)
    for q, a, d in [
        (1.594, 0.50, 10),
        (2.136, 0.32, 13),
        (2.296, 0.24, 15),
        (2.653, 0.18, 18),
        (2.917, 0.14, 20),
        (3.5, 0.10, 24),
        (4.06, 0.07, 28),
    ]:
        y += a * vel * np.sin(ph * q + r.uniform(0, TAU)) * np.exp(-t * d)
    ns = r.standard_normal(n)
    y += slap * vel * (bp(ns, 900, 3800) * np.exp(-t * 75) * 2.0 + bp(ns, 250, 800) * np.exp(-t * 38) * 1.3)
    if jing:
        y += (
            jing
            * sum(
                np.sin(TAU * q * t + r.uniform(0, 6)) * np.exp(-t * r.uniform(7, 16))
                for q in r.uniform(3200, 7600, 9)
            )
            * 0.05
        )
    y = np.tanh(y * 1.25) / 1.1
    return fade(y * (1 - np.exp(-t / 0.0008)), 0.0003, 0.1)


def boom(dur=2.6, f1=36, f0=120, seed=0, k=9, noise=0.5):
    r = np.random.default_rng(seed + 7)
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t * k)
    y = np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t * 2.1)
    y += 0.35 * np.sin(2 * TAU * np.cumsum(f) / SR) * np.exp(-t * 5)
    ns = (
        lp(r.standard_normal(n), 420) * np.exp(-t * 9) * noise * 2.2
        + bp(r.standard_normal(n), 500, 2600) * np.exp(-t * 30) * noise * 0.9
    )
    return fade(np.tanh((y + ns) * 1.5) / 1.2, 0.0005, 0.3)


def shaker(d=0.05, seed=0, f=6500):
    r = np.random.default_rng(seed)
    n = int((d * 4) * SR)
    t = np.arange(n) / SR
    return hp(r.standard_normal(n), f) * (1 - np.exp(-t / 0.006)) * np.exp(-t / d * 1.6)


def snap(seed=0):
    r = np.random.default_rng(seed)
    n = int(0.16 * SR)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for t0, a in [(0, 0.35), (0.009, 0.55), (0.019, 1.0)]:
        k = int(t0 * SR)
        m = n - k
        y[k:] += a * bp(r.standard_normal(m), 1500, 3600, 2) * np.exp(-t[:m] * 95)
    return y + 0.5 * bp(r.standard_normal(n), 900, 1500) * np.exp(-t * 60) * (t > 0.019)


def clap(seed=0):
    r = np.random.default_rng(seed)
    n = int(0.3 * SR)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for t0 in (0, 0.011, 0.021, 0.030):
        k = int(t0 * SR)
        m = n - k
        y[k:] += bp(r.standard_normal(m), 900, 2800) * np.exp(-t[:m] * (120 if t0 < 0.03 else 24))
    return y


@named
def wood(f=980, seed=0, d=52):
    r = np.random.default_rng(seed)
    n = int(0.22 * SR)
    t = np.arange(n) / SR
    return (
        np.sin(TAU * f * t) * np.exp(-t * d)
        + 0.45 * np.sin(TAU * f * 2.71 * t) * np.exp(-t * d * 1.8)
        + 0.25 * bp(r.standard_normal(n), 1800, 6000) * np.exp(-t * 300)
    ) * (1 - np.exp(-t / 0.0004))


@named
def tick(f=2300, seed=0):
    r = np.random.default_rng(seed)
    n = int(0.07 * SR)
    t = np.arange(n) / SR
    return (
        np.sin(TAU * f * t) * np.exp(-t * 170)
        + 0.7 * np.sin(TAU * f * 1.52 * t) * np.exp(-t * 240)
        + 0.5 * hp(r.standard_normal(n), 4000) * np.exp(-t * 700)
    )


def key(seed=0, v=1.0):  # soft mechanical keyboard
    r = np.random.default_rng(seed)
    n = int(0.11 * SR)
    t = np.arange(n) / SR
    f = r.uniform(170, 230)
    y = (
        0.8 * np.sin(TAU * f * t) * np.exp(-t * 85)
        + 0.45 * np.sin(TAU * f * 3.1 * t) * np.exp(-t * 130)
        + 0.9 * bp(r.standard_normal(n), r.uniform(1700, 2300), 5200) * np.exp(-t * 230)
    )
    k = int(r.uniform(0.045, 0.06) * SR)
    y[k:] += 0.22 * bp(r.standard_normal(n - k), 2200, 6000) * np.exp(-t[: n - k] * 260)
    return y * v


def cymbal(dur=2.4, seed=0, hpf=3200, dec=2.4):
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    y = hp(r.standard_normal(n), hpf) * 0.6 + sum(
        np.sin(TAU * q * t + r.uniform(0, 6)) * r.uniform(0.02, 0.07) for q in r.uniform(3400, 9800, 24)
    )
    return fade(y * np.exp(-t * dec), 0.001, 0.2)


def crash(dur=2.6, seed=0, dec=2.2):
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for q in r.uniform(2100, 11500, 70):
        y += np.sin(TAU * q * t + r.uniform(0, 6)) * np.exp(-t * r.uniform(dec * 0.6, dec * 1.9)) * r.uniform(0.3, 1)
    return fade(y * 0.12 + hp(r.standard_normal(n), 5000) * np.exp(-t * dec * 1.3) * 0.8, 0.001, 0.3)


# ---- plucked, struck
@named
def pluck(f, dur=1.2, t60=1.2, bright=0.5, pos=0.18, seed=0, body=1):
    r = np.random.default_rng(int(seed + f * 7) % 99991)
    D = SR / f
    d = 0.5 - 0.42 * np.clip(bright, 0, 1) * 0.6
    g = 10 ** (-3 * D / SR / t60)
    N = int(D - d)
    s = D - d - N
    c = np.convolve([1 - d, d], [1 - s, s]) * g
    a = np.zeros(N + 3)
    a[0] = 1
    a[N : N + 3] -= c
    n = int(dur * SR)
    m = int(D) + 1
    e = r.uniform(-1, 1, m)
    e = lp(np.concatenate([e, np.zeros(64)]), 900 + 7000 * bright, 1)
    k = max(1, int(pos * D))
    e2 = np.concatenate([e, np.zeros(k)])
    e2[k:] -= e * 0.95
    x = np.zeros(n)
    q = min(n, len(e2))
    x[:q] = e2[:q]
    y = signal.lfilter([1.0], a, x)
    if body:
        y = peq(peq(peq(y, 190, 4, 1.2), 420, 3, 1.4), 2600, -3, 0.8)
    return fade(hp(y, 45), 0.0006, 0.05)


@named
def pizz(f, seed=0, v=1.0):
    y = pluck(f, 0.8, 0.42 if f > 200 else 0.6, 0.34 * v, 0.22, seed)
    t = tt(len(y) / SR)
    y = y / np.abs(y).max()
    return y + 0.35 * np.sin(TAU * f * t) * np.exp(-t * 9)


@named
def marimba(f, seed=0, v=1.0, dur=1.1):
    t = tt(dur)
    r = np.random.default_rng(seed)
    k = 5.2 * (f / 260) ** 0.35
    return (
        np.sin(TAU * f * t) * np.exp(-t * k)
        + 0.30 * v * np.sin(TAU * f * 3.98 * t) * np.exp(-t * k * 3.1)
        + 0.10 * v * np.sin(TAU * f * 9.6 * t) * np.exp(-t * k * 7)
        + 0.10 * v * lp(r.standard_normal(len(t)), 1500) * np.exp(-t * 120)
    ) * (1 - np.exp(-t / 0.0012))


@named
def glock(f, dur=2.4, v=1.0):
    t = tt(dur)
    return fade(
        sum(
            a * np.sin(TAU * f * q * t) * np.exp(-t * d)
            for q, a, d in [(1, 1, 2.6), (2.756, 0.45 * v, 4.8), (5.404, 0.22 * v, 9), (8.93, 0.10 * v, 16)]
        )
        * (1 - np.exp(-t / 0.0008)),
        0.0004,
        0.2,
    )


@named
def bell(f, dur=4, v=1.0):
    t = tt(dur)
    return fade(
        sum(
            a * np.sin(TAU * f * q * t + q) * np.exp(-t * d)
            for q, a, d in [
                (0.5, 0.35, 0.8),
                (1, 1, 1.0),
                (1.19, 0.5, 1.5),
                (1.56, 0.3, 2.0),
                (2, 0.55, 1.8),
                (2.51, 0.28, 3),
                (3.01, 0.24, 3.6),
                (4.17, 0.16, 5.5),
                (5.43, 0.10, 8),
            ]
        )
        * (1 - np.exp(-t / 0.001)),
        0.0006,
        0.4,
    )


@named
def bass(f, dur=0.5, v=1.0, seed=0):
    n = int((dur + 0.12) * SR)
    t = np.arange(n) / SR
    y = (
        1.0 * np.sin(TAU * f * t + 0.6 * np.sin(TAU * f * t) * np.exp(-t * 7))
        + 0.30 * np.sin(2 * TAU * f * t) * np.exp(-t * 6)
        + 0.12 * np.sin(3 * TAU * f * t) * np.exp(-t * 11)
    )
    y *= np.exp(-t * 2.6) * (1 - np.exp(-t / 0.003))
    e = np.where(t > dur, np.exp(-(t - dur) * 45), 1)
    r = np.random.default_rng(seed)
    return np.tanh(y * 1.3) * e + 0.10 * v * bp(r.standard_normal(n), 700, 2400) * np.exp(-t * 110)


# ---- bowed / sung ensembles → stereo
def ens(
    notes,
    dur,
    att=0.35,
    rel=0.6,
    cut=2200,
    vib=11,
    nv=6,
    det=8,
    width=0.8,
    seed=0,
    shape=None,
    res=((290, 3, 1.1), (480, 2, 1.4), (1250, 1.5, 1.2)),
    air=0.012,
    vr=5.4,
):
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    for m in notes:
        f = hz(m)
        for v in range(nv):
            c = r.normal(0, det)
            vd = vib * r.uniform(0.6, 1.3) * np.clip((t - 0.18) / 0.5, 0, 1)
            fr = f * 2 ** (
                (
                    c
                    + vd * np.sin(TAU * (vr + r.uniform(-0.6, 0.6)) * t + r.uniform(0, TAU))
                    + 3 * np.sin(TAU * r.uniform(0.1, 0.4) * t + r.uniform(0, TAU))
                )
                / 1200
            )
            y = saw(fr, r.uniform())
            p = (v / (nv - 1) * 2 - 1 if nv > 1 else 0) * width
            a = (p + 1) * np.pi / 4
            out[0] += y * np.cos(a)
            out[1] += y * np.sin(a)
    cf = cut if np.isscalar(cut) else None
    if cf:
        out = lp(lp(out, cf, 2), cf * 1.9, 1)
    else:
        out = tvlp(out, curve(cut, n))
    for f, g, q in res:
        out = peq(out, f, g, q)
    out += air * np.abs(out).max() * bp(r.standard_normal((2, n)), 1800, 6000)
    e = adsr(n, att, rel) if shape is None else curve(shape, n) * adsr(n, 0.004, min(rel, 0.05))
    return hp(out * e, 50)


def tvlp(x, fc, B=1024):  # time-varying low-pass: overlap-add spectral shaping
    x = np.atleast_2d(x)
    n = x.shape[1]
    H = B // 2
    w = np.sqrt(np.hanning(B + 1)[:B])
    P = np.pad(x, ((0, 0), (B, 2 * B)))
    o = np.zeros_like(P)
    fr = np.fft.rfftfreq(B, 1 / SR)
    for i in range(0, n + B, H):
        c = fc[min(n - 1, max(0, i - B + H))]
        g = 1 / np.sqrt(1 + (fr / c) ** 6)
        o[:, i : i + B] += np.fft.irfft(np.fft.rfft(P[:, i : i + B] * w) * g) * w
    return o[:, B : B + n]


def spicc(notes, cut=1900, dur=0.26, seed=0):
    return ens(
        notes,
        dur,
        0.012,
        0.12,
        cut,
        0,
        5,
        7,
        0.6,
        seed,
        shape=[(0, 1), (0.05, 0.8), (0.16, 0.25), (0.26, 0)],
        air=0.03,
    )


VOW = {
    "a": ((700, 9, 2.2), (1120, 7, 3), (2600, 4, 3.5)),
    "o": ((430, 9, 2.4), (820, 7, 3), (2500, 2, 3.5)),
    "u": ((320, 9, 2.4), (760, 3, 3), (2300, 1, 3.5)),
}


def choir(notes, dur, vow="a", att=0.5, rel=0.8, seed=0, cut=3200, nv=7):
    x = ens(notes, dur, att, rel, cut, 18, nv, 13, 0.95, seed, res=(), air=0.03, vr=5.1)
    y = sum(10 ** ((g - 9) / 20) * bp(x, f / (1 + 0.5 / q), f * (1 + 0.5 / q), 1) for f, g, q in VOW[vow])
    return y + 0.10 * lp(x, 400)


def brass(notes, dur, seed=0, peak=3400, att=0.03, rel=0.12):
    return ens(
        notes,
        dur,
        att,
        rel,
        [(0, 500), (0.07, peak), (0.25, peak * 0.62), (dur, peak * 0.5)],
        5,
        3,
        5,
        0.5,
        seed,
        res=((520, 3, 1), (1500, 3, 1.2)),
        air=0.01,
        vr=5.8,
    )


@named
def drone(f0, dur, seed=0, cut=[(0, 200)], tilt=1.2, det=0.0018):
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    c = curve(cut, n)
    for ch in range(2):
        for q, a in [(1, 1), (1.5, 0.45), (2, 0.55), (3, 0.16)]:
            for v in range(2):
                f = f0 * q * (1 + det * r.normal())
                out[ch] += a * saw(
                    np.full(n, f) * (1 + 0.0009 * np.sin(TAU * r.uniform(0.05, 0.2) * t + r.uniform(0, 6))),
                    r.uniform(),
                )
    return hp(tvlp(out, c), 26)


# ---- air and motion
def noisebands(dur, env, seed=0, bands=16, lo=120, hi=9000):  # env(fc)->array amplitude; stereo
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    out = np.zeros((2, n))
    fs = np.geomspace(lo, hi, bands)
    for i, f in enumerate(fs):
        x = bp(r.standard_normal((2, n)), f * 0.80, f * 1.25, 1)
        out += x * env(f) * f**-0.35
    return out * 8


def whoosh(dur, f0=300, f1=2600, pk=0.55, w=0.55, seed=0, pw=2.0, f2=None, sharp=1.4):
    n = int(dur * SR)
    u = np.linspace(0, 1, n)
    c = np.where(
        u < pk,
        np.log(f0) + (np.log(f1) - np.log(f0)) * (u / pk),
        np.log(f1) + (np.log(f2 or f0) - np.log(f1)) * ((u - pk) / (1 - pk)),
    )
    a = np.where(u < pk, (u / pk) ** pw, ((1 - u) / (1 - pk)) ** sharp)
    return noisebands(dur, lambda f: np.exp(-(((np.log(f) - c) / w) ** 2)) * a, seed)


def riser(dur, f0=200, f1=6000, seed=0, p=2.4):
    n = int(dur * SR)
    u = np.linspace(0, 1, n)
    return fade(
        noisebands(
            dur,
            lambda f: np.exp(-(((np.log(f) - np.log(f0) - (np.log(f1 / f0)) * u) / 0.7) ** 2)) * u**p,
            seed,
        ),
        0.01,
        0.004,
    )


def wind(dur, seed=0):
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    k = np.interp(
        t,
        np.arange(0, dur + 2, 0.8),
        np.convolve(r.uniform(0, 1, int((dur + 2) / 0.8) + 3), [0.25, 0.5, 0.25], "same")[
            : len(np.arange(0, dur + 2, 0.8))
        ],
    )
    c = np.log(380) + k * 1.0
    return noisebands(
        dur, lambda f: np.exp(-(((np.log(f) - c) / 0.45) ** 2)) * (0.35 + 0.65 * k), seed, 14, 120, 3800
    )


def scratch(dur, rate=13, seed=0, lo=1700, hi=6500):  # pen on paper
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    m = np.abs(np.sin(np.pi * (rate * t + 0.6 * np.sin(TAU * 1.7 * t)))) ** 0.8 * (
        0.55 + 0.45 * np.interp(t, np.arange(0, dur + 0.2, 0.07), r.uniform(0, 1, len(np.arange(0, dur + 0.2, 0.07))))
    )
    return fade(bp(r.standard_normal(n), lo, hi) * m + 0.3 * bp(r.standard_normal(n), 500, 1400) * m, 0.01, 0.03)


@named
def ping(f=1318, dur=1.6):
    t = tt(dur)
    return fade(
        (
            np.sin(TAU * f * t)
            + 0.35 * np.sin(TAU * f * 2.004 * t) * np.exp(-t * 4)
            + 0.12 * np.sin(TAU * f * 3.01 * t) * np.exp(-t * 8)
        )
        * np.exp(-t * 3.6)
        * (1 - np.exp(-t / 0.002)),
        0.001,
        min(0.2, dur * 0.5),
    )


def zipp(d=0.12, f0=500, f1=2200, seed=0):
    n = int(d * SR)
    u = np.linspace(0, 1, n)
    f = f0 * (f1 / f0) ** u
    return np.sin(TAU * np.cumsum(f) / SR) * np.sin(u * np.pi) ** 1.2


@named
def lub(f=58, d=0.20):
    t = tt(d + 0.15)
    return (
        np.sin(TAU * np.cumsum(f * (1 - 0.32 * np.clip(t / d, 0, 1))) / SR)
        * np.exp(-t * 15)
        * (1 - np.exp(-t / 0.006))
    )


def crackle(dur, seed=0, rate=26):
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    y = np.zeros(n)
    for _ in range(int(rate * dur)):
        k = r.integers(0, n - 400)
        a = r.exponential(0.25)
        L = r.integers(20, 260)
        y[k : k + L] += a * r.standard_normal(L) * np.exp(-np.arange(L) / (L * 0.22))
    return bp(y, 500, 7000)


def bend(x, rate):  # play x at a varying speed (rate per output sample)
    x = np.atleast_2d(x)
    p = np.cumsum(rate)
    p -= p[0]
    return np.stack([np.interp(p, np.arange(x.shape[1]), c, right=0) for c in x])


# ---- small sounds of things
@named
def pop(f=520):
    n = int(0.12 * SR)
    t = np.arange(n) / SR
    y = np.sin(TAU * np.cumsum(f * (1 + 1.2 * np.exp(-t * 70))) / SR)
    return y * np.exp(-t * 38) * (1 - np.exp(-t / 0.0012))


@named
def thud(f=78, seed=0, slap=0.5):
    return drum(f, 0.9, 13, slap, seed, 0.5)


def paper(d=0.22, seed=0, hi=5200):  # a sheet that moves
    n = int(d * SR)
    r = np.random.default_rng(seed)
    y = bp(r.standard_normal(n), 700, hi) * np.sin(np.linspace(0, np.pi, n)) ** 1.3
    return y * (0.5 + 0.5 * np.abs(lp(r.standard_normal(n), 60) * 14).clip(0, 1))


@named
def metal(f=420, d=1.1, seed=0):  # a heavy piece that lands: stamp, lock, tool
    r = np.random.default_rng(seed)
    t = tt(d)
    q = [1, 1.48, 2.09, 2.86, 3.61, 4.7, 6.13, 7.9]
    a = [1, 0.8, 0.7, 0.55, 0.5, 0.4, 0.3, 0.22]
    k = [6, 7, 8, 10, 12, 15, 20, 26]
    y = sum(b * np.sin(TAU * f * p * t + r.uniform(0, 6)) * np.exp(-t * e) for p, b, e in zip(q, a, k))
    hit = 0.8 * bp(r.standard_normal(len(t)), 900, 5200) * np.exp(-t * 90)
    return y * 0.5 + hit + 1.2 * np.sin(TAU * 70 * t) * np.exp(-t * 22)


@named
def dome(f=1400, d=1.6, back=0, seed=0):  # a small brass bell that is struck: counter, door, tram; back=1 for the blow on the way back
    # a dome never rings quite round: every tone comes twice, a few Hz apart, and the two beat against each other
    r = np.random.default_rng(seed + 7 * back)
    t = tt(d)
    y = sum(
        (b if back else a) * (np.sin(p := TAU * f * q * t + r.uniform(0, TAU)) + 0.36 * np.sin(p + TAU * s * t)) * np.exp(-k * t)
        for q, s, k, a, b in [
            (0.5, 2.8, 8, 0.34, 0.14),
            (1, 4.1, 3.9, 1, 0.5),
            (1.26, 5.7, 3.5, 0.36, 1),
            (2.3, 8.1, 7.5, 0.25, 0.28),
            (3.4, 9.7, 12, 0.17, 0.26),
            (4.85, 13, 24, 0.09, 0.15),
        ]
    )
    y += 1.2 * bp(r.standard_normal(len(t)), 1450, 7450) * np.exp(-t * 220) + 0.6 * np.sin(TAU * 307 * t) * np.exp(-t * 76)
    return fade(y * 0.5, 0.0006, 0.1)


def click(up=0, seed=4):  # a button; up=1 for its release
    r = np.random.default_rng(seed + up)
    t = tt(0.05)
    y = np.sin(TAU * (3300 if up else 2600) * t) * np.exp(-t * 420)
    y += 0.8 * hp(r.standard_normal(len(t)), 3000) * np.exp(-t * 600)
    return y + 0.6 * np.sin(TAU * 240 * t) * np.exp(-t * 160)


# ---- a stem with reverb sends
IRH = ir(3.4, 2.7, 0.022, 5200, 1400, 3, ((0.031, 0.5), (0.047, 0.4), (0.071, 0.3)))
IRR = ir(0.9, 0.55, 0.006, 7000, 2400, 5, ((0.007, 0.6), (0.013, 0.5), (0.021, 0.35)))
IRP = ir(2.0, 1.5, 0.012, 8500, 2600, 9)


class Stem:  # a part of the film: add(sound, second, dB, pan, h= hall, r= room, p= plate), then out()
    def __init__(s, dur):
        s.n = int(dur * SR)
        s.d = np.zeros((2, s.n))
        s.h = np.zeros((2, s.n))
        s.r = np.zeros((2, s.n))
        s.p = np.zeros((2, s.n))
        s.leads = LeadCheck(SR, s.n)

    def add(s, x, t, db=None, pan_=0.0, h=0.0, r=0.0, p=0.0, g=1.0, *, lead=None):
        if db is not None:
            x = nrm(x, db)
        x = np.atleast_2d(x) * g
        x = pan(x[0], pan_) if x.shape[0] == 1 else np.stack([x[0] * min(1, 1 - pan_), x[1] * min(1, 1 + pan_)])
        if lead is not None:
            s.leads.add(lead, x, round(t * SR))
        put(s.d, x, t)
        if h:
            put(s.h, x, t, h)
        if r:
            put(s.r, x, t, r)
        if p:
            put(s.p, x, t, p)

    def out(s, k=(1, 1, 1)):
        for first, second, start, end in s.leads.collisions():
            print(f'music        {start:.2f}–{end:.2f} s "{first}" / "{second}"  << competing foreground sounds')
        o = s.d.copy()
        for b, i, q in ((s.h, IRH, k[0]), (s.r, IRR, k[1]), (s.p, IRP, k[2])):
            if np.any(b):
                w = rev(b, i)[:, : s.n]
                o += hp(w, 130) * q
        return o
