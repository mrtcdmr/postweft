# narration first: score and effects step back while someone speaks; then one loudness for the whole film
from concurrent.futures import ThreadPoolExecutor
from scipy.ndimage import maximum_filter1d
from dsp import *

t = np.arange(N) / SR
par = lambda f, xs: list(ThreadPoolExecutor(4).map(lambda a: f(*a), xs))


def part(f, name):  # film.json "mix": { "music": [[0, 0], ["turn", -3]] } moves a part up or down, in dB
    x = np.load(f).astype(float)
    x = np.pad(x, ((0, 0), (0, max(0, N - x.shape[1]))))[:, :N]
    pts = FILM.get("mix", {}).get(name)
    return x * db(np.interp(t, [at(p[0]) for p in pts], [p[1] for p in pts])) if pts else x


V, M, S = part(BUILD / "vox.npy", "voice"), part(SHARED / "mus.npy", "music"), part(BUILD / "sfx.npy", "effects")
spoken = [l for l in cues()["lines"] if "voice" in l]
bed = [M, S]
if spoken:
    e = env_follow(np.abs(V).max(0), 0.012, 0.26)
    e = np.roll(maximum_filter1d(e, int(0.09 * SR)), -int(0.05 * SR))  # looks ahead, so the first word is clear too
    d = lp(np.clip((20 * np.log10(e + 1e-6) + 38) / 20, 0, 1), 9, 1).clip(0, 1)

    def duck(x, lo, mi, hi):  # the band where words live goes down the most
        L, H = (signal.sosfiltfilt(sos(k, f, 2), x, axis=-1) for k, f in (("low", 240), ("high", 5200)))
        return L * db(lo * d) + (x - L - H) * db(mi * d) + H * db(hi * d)

    bed = par(duck, [(M, -3, -8.5, -4), (S, -1.5, -4.5, -2)])
if FILM.get("air") is not None:  # quiet room tone in dB, so that a planned silence is the only true one
    g = np.random.default_rng(12)
    a = np.stack([g.standard_normal(N), g.standard_normal(N)]) * 0.6 + g.standard_normal(N) * 0.6
    a = lp(hp(a, 70, 1), 900, 1) + 0.10 * bp(a, 1500, 6000, 1)
    bed.append(a / np.sqrt((a**2).mean()) * db(FILM["air"]))

X, g, s = finish(V + sum(bed), FILM.get("loudness", -14.5))
X = silence(X)
n = int(0.12 * SR)
X[:, -n:] *= np.cos(np.linspace(0, np.pi / 2, n))
wav(BUILD / "mix.wav", X)
work = np.mean(s < 0.89) * 100
print(f"mix: {lufs(X):.1f} LUFS, true peak {true_peak(X):.1f} dBTP, limiter works {work:.0f}% of the time")
if spoken:
    bg, vv = kw(sum(bed) * db(g)), kw(V * db(g))
    lev = lambda q, a, b: 10 * np.log10((q[:, int(a * SR) : max(int(b * SR), int(a * SR) + 2400)] ** 2).mean(1).sum() + 1e-12)
    for l in spoken:
        m = np.zeros(N, bool)
        for w in l["words"]:
            m[int(w["a"] * SR) : int(w["b"] * SR)] = True
        p = [10 * np.log10((q[:, m] ** 2).mean(1).sum() + 1e-12) for q in (vv, bg)]
        each = [(lev(vv, w["a"], w["b"]) - lev(bg, w["a"], w["b"]), w["w"], w["a"]) for w in l["words"]]
        low = [f"{w} at {a:.2f} ({d:+.0f})" for d, w, a in each if d < 3]  # one word under a drum is enough to lose the sentence
        print(
            f"  {l['id']:8s} voice is {p[0] - p[1]:5.1f} dB above the rest"
            + ("  << hard to follow" if p[0] - p[1] < 8 else "")
            + (f"  << nearly covered: {', '.join(low)}" if low else "")
        )
