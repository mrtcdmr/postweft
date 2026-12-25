# more players, for when the film leaves the studio: a street, a stage, a kitchen, a wedding. from players import *
# (brings the instruments along). Made from scratch like all the others; every one takes "D3" as well as hz("D3")
from instruments import *


def sines(t, parts):  # [(frequency, loudness, how fast it dies away), ...]
    return sum(a * np.sin(TAU * f * t) * np.exp(-t * d) for f, a, d in parts)


@named
def clarinet(f, dur=0.3, v=0.8, scoop=-70, vib=13, fall=0.0, wah=0):  # scoop: slides into the note, fall: out of it (cents)
    n = int((dur + 0.06) * SR)
    t = np.arange(n) / SR
    r = np.random.default_rng(int(f * 3) % 9999)
    c = scoop * np.exp(-t * 32) + vib * np.sin(TAU * 5.3 * t) * np.clip((t - 0.16) / 0.2, 0, 1)
    c += fall * np.clip((t - dur * 0.45) / (dur * 0.55), 0, 1) ** 1.5
    ph = TAU * np.cumsum(f * 2 ** (c / 1200)) / SR
    e = np.clip(t / 0.020, 0, 1) ** 0.8 * np.clip((dur + 0.05 - t) / 0.05, 0, 1)
    y = 0.035 * bp(r.standard_normal(n), 1400, 5200) * e
    for k, a in [(1, 1), (2, 0.09), (3, 0.52), (4, 0.08), (5, 0.27), (6, 0.06), (7, 0.15), (9, 0.08), (11, 0.045)]:
        if f * k < 15000:
            y += a * (0.55 + 0.45 * v) ** (k - 1) * e ** (1 + 0.14 * k) * np.sin(ph * k)
    if wah:
        y = tvlp(y[None], np.interp(np.arange(n), [0, n * 0.4, n], [500, 2600, 650]))[0]
    return fade(np.tanh(y * 0.9), 0.001, 0.02)


def accordion(notes, dur, v=1.0, seed=0):  # a list of notes, like ens()
    return ens(notes, dur, 0.03, 0.07, 2300, 0, 3, 9, 0.5, seed, res=((520, 4, 1.4), (1500, 3, 1.6), (2700, 2, 2)), air=0.0) * v


def dum(v=1.0, seed=0):  # darbuka, the deep stroke
    return drum(80, v, 8.5, 0.30, seed, 0.6)


def tek(v=1.0, seed=0, f=640):  # darbuka, the bright stroke at the rim
    r = np.random.default_rng(seed + 50)
    t = tt(0.16)
    f = f * r.uniform(0.98, 1.02)
    y = sines(t, [(f, 0.6, 48), (f * 1.71, 0.48, 62), (f * 2.66, 0.3, 80)])
    return (y + 1.3 * bp(r.standard_normal(len(t)), 1800, 7000) * np.exp(-t * 170)) * v * (1 - np.exp(-t / 0.0005))


def zills(v=1.0, seed=0, d=6.5):  # finger cymbals
    r = np.random.default_rng(seed + 9)
    y = sines(tt(0.9), [(f * r.uniform(0.995, 1.005), a, d * q) for f, a, q in [(2960, 1, 1), (4310, 0.8, 1.2), (5870, 0.6, 1.5), (7420, 0.4, 2), (9100, 0.25, 2.6)]])
    return fade(y * v, 0.0005, 0.1)


def roll(d, v0, v1, rate=22, seed=0):  # a drum roll that grows from v0 to v1
    r = np.random.default_rng(seed + 5)
    n, q = int(d * SR), 0.0
    o = np.zeros(n + 4000)
    m = tt(0.075)
    while q < d:
        k = int(q * SR)
        h = bp(r.standard_normal(len(m)), 900, 6500) * np.exp(-m * 60) + sines(m, [(205, 0.7, 48)])
        e = min(len(o) - k, len(h))
        o[k : k + e] += h[:e] * (v0 + (v1 - v0) * (q / d) ** 1.6) * r.uniform(0.8, 1.05)
        q += 1 / rate * r.uniform(0.94, 1.06)
    return o[:n]


def slide(dur, f0, f1, p=1.0, vib=0):  # slide whistle: something goes up or down
    t = tt(dur)
    f = f0 * (f1 / f0) ** ((t / dur) ** p) * (1 + vib * np.sin(TAU * 7 * t))
    ph = TAU * np.cumsum(f) / SR
    return fade(np.sin(ph) + 0.12 * np.sin(2 * ph) + 0.05 * bp(np.random.default_rng(3).standard_normal(len(t)), 1500, 6000), 0.012, 0.03)


def smash(seed=0, big=1.0):  # a vase breaks: thud, shatter, pieces that come to rest (stereo)
    r = np.random.default_rng(seed + 21)
    n = int(1.5 * SR)
    t, o = np.arange(n) / SR, np.zeros((2, n))

    def piece(at_, f, d, a, p):
        k = int(at_ * SR)
        q = np.arange(min(n - k, int(0.25 * SR))) / SR
        y = a * sines(q, [(f, 1, d), (f * 1.63, 0.5, d)]) * (1 - np.exp(-q / 0.0003))
        g = (p + 1) * np.pi / 4
        o[:, k : k + len(q)] += y * np.array([[np.cos(g)], [np.sin(g)]])

    for _ in range(int(46 * big)):
        piece(abs(r.normal(0, 0.018)), r.uniform(1500, 8200), r.uniform(26, 95), r.uniform(0.2, 0.9), r.uniform(-0.6, 0.6))
    for _ in range(int(26 * big)):
        piece(0.10 + r.gamma(1.6, 0.16) % 1.1, r.uniform(2100, 7800), r.uniform(45, 130), r.uniform(0.05, 0.30), r.uniform(-0.8, 0.8))
    b = bp(r.standard_normal(n), 1900, 9000) * np.exp(-t * 34) * 1.6
    b += np.sin(TAU * 150 * t * (1 + 0.4 * np.exp(-t * 50))) * np.exp(-t * 24) * 1.5
    return fade(o + b[None] * 0.8, 0.0003, 0.2)


def applause(dur, env, seed=0, people=60):  # env: [(second, level 0…1), ...]; a small audience that claps by hand (stereo)
    r = np.random.default_rng(seed + 4)
    n, G = int((dur + 0.2) * SR), 12
    o, hits, hands = np.zeros((2, n)), np.zeros((G, 2, n)), []
    level = lambda q: np.interp(q, [a for a, _ in env], [b for _, b in env])
    for _ in range(G):
        fc, q = r.uniform(800, 2300), tt(0.05)
        hands.append(bp(r.standard_normal(len(q)), fc * 0.72, min(9000, fc * 1.7)) * np.exp(-q * r.uniform(95, 170)))
    for _ in range(people):
        g, p, a, f, q = r.integers(G), r.uniform(-0.9, 0.9), r.uniform(0.35, 1), r.uniform(4.2, 6.2), r.uniform(0, 0.24)
        w = (p + 1) * np.pi / 4
        while q < dur:
            if r.uniform() < level(q) * 1.4:
                hits[g, :, int(q * SR)] += a * level(q) * np.array([np.cos(w), np.sin(w)])
            q += 1 / f * r.uniform(0.88, 1.12)
    for g in range(G):
        for c in range(2):
            o[c] += signal.fftconvolve(hits[g, c], hands[g])[:n]
    return o


def cloth(dur=0.55, up=1, seed=0):  # a curtain on its rail: a soft rush, folds, rings (stereo)
    r = np.random.default_rng(seed + 70)
    n = int(dur * SR)
    e = np.sin(np.pi * np.clip(np.arange(n) / n, 0, 1) ** (0.75 if up else 1.35)) ** 1.4
    y = hp(tvlp(r.standard_normal((2, n)), 500 + 3800 * e)[:, :n], 180) * e * (0.72 + 0.28 * np.sin(TAU * np.cumsum(11 + 16 * e) / SR + 1))
    for _ in range(int(dur * 34)):
        k = int(np.clip(r.beta(2.2, 2.2), 0, 0.96) * n)
        q, p = tick(r.uniform(3600, 5600), int(r.integers(999))) * r.uniform(0.05, 0.16), r.uniform(0.2, 0.8)
        m = min(n - k, len(q))
        y[:, k : k + m] += q[:m] * np.array([[p], [1 - p]])
    return fade(y, 0.004, 0.04)


def scissors(seed=0):  # one snip; it closes 45 ms after its start
    r = np.random.default_rng(seed + 31)
    t = tt(0.13)
    y = hp(r.standard_normal(len(t)), 4200) * np.exp(-t * 85) * 0.5 * np.clip(t / 0.012, 0, 1)
    q = t[: len(t) - int(0.045 * SR)]
    y[-len(q) :] += hp(r.standard_normal(len(q)), 3000) * np.exp(-q * 190) + sines(q, [(5230, 0.5, 70), (7410, 0.3, 90)])
    return y


def squeak(d=0.17):  # a rubber duck
    u = tt(d) / d
    f = 760 + 700 * np.sin(np.pi * u) ** 0.7 - 160 * u
    y = np.tanh(3 * np.sin(TAU * np.cumsum(f) / SR)) * np.sin(np.pi * u) ** 0.6
    return fade(peq(bp(y, 700, 5200), 1900, 6, 2.0), 0.004, 0.02)


@named
def drop(f=420, d=0.12):  # a drop of water
    t = tt(d)
    return fade(np.sin(TAU * np.cumsum(f * (1 + 2.6 * (t / d) ** 1.4)) / SR) * np.exp(-t * 24), 0.002, 0.02)


@named
def spoon(f=2500, seed=0):  # a spoon on a tea glass
    r = np.random.default_rng(seed + 12)
    t = tt(0.5)
    f = f * r.uniform(0.985, 1.015)
    y = sines(t, [(f, 1, 11), (f * 1.93, 0.6, 16), (f * 3.1, 0.35, 26)])
    return fade(y + 0.4 * hp(r.standard_normal(len(t)), 5000) * np.exp(-t * 500), 0.0003, 0.08)


@named
def spring(f=170, d=0.32):  # something pops up on a little spring
    t = tt(d)
    ph = TAU * np.cumsum(f * (1 + 1.1 * t / d) * (1 + 0.10 * np.sin(TAU * 19 * t) * np.exp(-t * 6))) / SR
    return fade((np.sin(ph) + 0.4 * np.sin(2 * ph)) * np.exp(-t * 9), 0.002, 0.03)
