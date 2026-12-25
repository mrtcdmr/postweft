# the sound of a recorded person (film.json "clips"): less hiss, no rumble, softer s sounds, no word that falls away.
# It stays this person's voice: never faster, never in another pitch, nothing invented
from dsp import *
import clips


def calm(x, most, B=2048):  # steady noise (a fan, the phone itself) is learned from the quietest moments and lowered
    _, _, F = signal.stft(x, SR, window="hann", nperseg=B, noverlap=B * 3 // 4)
    A = np.abs(F)
    e = (A**2).mean(0)
    k = np.argsort(e)[int(len(e) * 0.02) : max(int(len(e) * 0.08), int(len(e) * 0.02) + 4)]
    noise = np.sqrt((A[:, k] ** 2).mean(1))
    noise = np.convolve(np.pad(noise, 6, "edge"), np.ones(13) / 13, "valid")
    g = signal.medfilt2d(np.clip(1 - 1.6 * noise[:, None] / (A + 1e-12), db(-most), 1), (5, 3))
    g = 0.7 * g + 0.15 * (np.roll(g, 1, 0) + np.roll(g, -1, 0))
    return signal.istft(F * g, SR, window="hann", nperseg=B, noverlap=B * 3 // 4)[1][: len(x)]


def recording(name):  # the whole recording, cleaned; "voices": { "talk": { "hiss": 12 } } is how many dB the noise may go down
    most = float(FILM.get("voices", {}).get(name, {}).get("hiss", 12))  # beyond 12 it starts to gurgle; 0 leaves it as it is
    box, key = ROOT / "build/clips" / name, f"{clips.facts(name)['key']} {most}"
    box.mkdir(parents=True, exist_ok=True)
    f, k = box / "voice.npy", box / "voice.txt"
    if f.exists() and k.exists() and k.read_text() == key:
        return np.load(f)
    x = clips.sound(name, SR).astype(np.float64)
    over = int((np.abs(x) > 0.995).sum())
    was = lufs(x)
    if was < -70:
        raise SystemExit(f"clip {name}: nobody can be heard in it")
    x = calm(x, most) if most > 0 else x
    x = hp(x, 80, 3)
    top = hp(x, 5400, 2)  # sharp s sounds: only while they stick out of the voice
    r = np.clip(20 * np.log10(env_follow(top, 0.0008, 0.035) / (env_follow(x, 0.004, 0.10) + 1e-6) + 1e-6) + 13, 0, 13) * 0.62
    x -= top * (1 - db(-r))
    x *= db(-19 - lufs(x))
    np.save(f, x.astype(np.float32))
    k.write_text(key)
    print(f"recording {name}: {was:.1f} LUFS, cleaned" + (f"  << {over} samples are clipped: it crackles at its loudest" if over > 60 else ""))
    return x


def lift(x, spans, most=4.5):  # a hand on the fader: words that fall away come up a little, never the other way round
    b = bp(x, 300, 4000)
    lev = [10 * np.log10(np.mean(b[max(0, i) : max(j, i + 480)] ** 2) + 1e-9) for i, j in spans]
    r = np.zeros(len(x))
    for (i, j), v in zip(spans, lev):
        r[max(0, i) : j] = np.maximum(r[max(0, i) : j], np.clip(0.75 * (max(lev) - 3 - v), 0, most))
    w = np.hanning(int(0.05 * SR))
    return x * db(signal.fftconvolve(r, w / w.sum(), "same"))
