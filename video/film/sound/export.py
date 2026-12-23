# the music without the film, as files of its own; brand.py says which pieces there are
from instruments import *

OUT = ROOT / "out/music"


def piece():  # the score of the film without voice and effects, as loud as the film
    f = SHARED / "mus.npy"
    if not f.exists():
        raise SystemExit("no score yet: run make.py sound first")
    return fade(finish(np.load(f).astype(float), FILM.get("loudness", -14.5))[0], 0, 0.12)


def loop(x, seconds, want=-14.5):  # exactly so long; what still rings at the end rings on at the beginning
    n = round(seconds * SR)
    if x.shape[1] < n:
        raise SystemExit(f"this loop is shorter than {seconds} s: write it on Stem({seconds} + 6)")
    y, rest = x[:, :n].copy(), x[:, n : 2 * n]
    y[:, : rest.shape[1]] += rest
    y = finish(np.tile(y, 3), want)[0][:, n : 2 * n]  # three in a row, so that the seam sounds like any other place
    step = np.abs(np.diff(np.concatenate([y[:, -4800:], y[:, :4800]], 1), axis=1)).max(0)
    print("the loop:", "<< a click at the seam" if step[4799] > np.sort(step)[-20] else "no click at the seam")
    return y


def short(x, want=-16):  # a signature: it ends by itself, softly
    return fade(finish(x, want)[0], 0, min(0.5, x.shape[1] / SR / 4))


def export(pieces):  # { name: (title, function that returns the sound) } -> out/music/<film>-<name>.wav and .mp3
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or pieces:
        if name not in pieces:
            raise SystemExit(f"brand.py has no {name}; it has: {', '.join(pieces)}")
        title, x = pieces[name][0], pieces[name][1]()
        f = OUT / f"{FILM['name']}-{name}.wav"
        c = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-"]
        c += ["-metadata", f"title={title}"]
        raw = np.clip(x, -1, 1).T.astype(np.float32).tobytes()
        for o in (["-c:a", "pcm_s24le", f], ["-c:a", "libmp3lame", "-b:a", "320k", f.with_suffix(".mp3")]):
            subprocess.run([*c, *map(str, o)], input=raw, check=True)
        mono = 10 * np.log10(((x**2).sum() / 2 + 1e-12) / ((x.mean(0) ** 2).sum() + 1e-12))
        note = f"  << {mono:.0f} dB quieter on a mono speaker" if mono > 3 else ""
        print(f"{f.name}: {x.shape[1] / SR:.2f} s, {lufs(x):.1f} LUFS, true peak {true_peak(x):.1f} dBTP{note}")
