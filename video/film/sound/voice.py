# narration: cuts the takes into lines, cleans them, brings them to one level and places them in the film
from scipy.ndimage import maximum_filter1d
from dsp import *
from person import lift, recording

CU = cues()
VOICES = FILM.get("voices", {})  # { "1": { "tone": "warm", "room": "hall", "level": -17 } }


def tone(x, kind):
    if kind == "warm":  # deep storyteller
        x = shelf(peq(peq(hp(x, 55), 115, 1.5, 0.9), 330, -2, 1.1), 6500, 2.2)
        return comp(x, -24, 2.4, 0.008, 0.18)
    if kind == "clear":  # friendly, close
        x = shelf(peq(peq(hp(x, 110), 280, -1.5, 1.0), 3200, 1.5, 0.9), 9000, 1.5)
        return comp(x, -25, 2.8, 0.004, 0.12)
    if kind == "firm":  # dry, exact
        x = shelf(peq(peq(hp(x, 85), 250, -2, 1.0), 2600, 2.2, 0.8), 8000, 1.8)
        return comp(x, -27, 3.0, 0.004, 0.12)
    return comp(hp(x, 75), -25, 2.4, 0.005, 0.14)


ROOMS = {  # impulse response, how much of it, and from which frequency up
    "hall": (lambda: ir(3.2, 2.6, 0.028, 5200, 1500, 3, ((0.031, 0.5), (0.047, 0.4), (0.071, 0.35))), 0.30, 180),
    "room": (lambda: ir(0.7, 0.42, 0.006, 8000, 2500, 5, ((0.011, 0.6), (0.017, 0.45), (0.023, 0.4))), 0.16, 220),
    "booth": (lambda: ir(0.45, 0.26, 0.004, 7000, 2200, 7, ((0.009, 0.6), (0.014, 0.5))), 0.17, 200),
}


def deess(x, active, share=66, ratio=5.0, mx=11.0, f0=3900):  # turns the hissy band down, only while it hisses
    hf = signal.sosfiltfilt(sos("high", f0, 2), x, axis=-1)
    e = 20 * np.log10(env_follow(np.abs(bp(x, 4200, 11000, 2)).max(0), 0.0008, 0.045) + 1e-6)
    r = np.clip((e - np.percentile(e[active], share)) * (1 - 1 / ratio), 0, mx)
    r = np.roll(maximum_filter1d(r, int(0.004 * SR)), -int(0.002 * SR))
    return x - hf * (1 - 10 ** (-lp(r, 140, 1).clip(0, mx) / 20))


spoken = [l for l in CU["lines"] if "voice" in l]
dry, active, takes = {}, {}, {}
for l in spoken:
    v, f = l["voice"], l.get("take") or l["clip"]
    if v not in dry:
        dry[v], active[v] = np.zeros((2, N)), np.zeros(N, bool)
    if f not in takes:
        takes[f] = rd(ROOT / "narration" / LANG / f) if "take" in l else recording(f)
    a, b = l["cut"]
    x = tone(takes[f][int(a * SR) : int(b * SR)].copy(), VOICES.get(v, {}).get("tone"))
    head = l["head"] / l.get("rate", 1)
    if "rate" in l:
        x = atempo(x, l["rate"])
    was = lufs(x[int(head * SR) :])
    x *= 10 ** ((VOICES.get(v, {}).get("level", -17) - was + l.get("lift", 0)) / 20)
    if "clip" in l:
        x = lift(x, [[int((w[k] - l["t"] + head) * SR) for k in "ab"] for w in l["words"]])
    x = np.tanh(x / 0.62) * 0.62 if np.abs(x).max() > 0.62 else x
    if "clip" in l:  # a pause of natural length: one line fades out while the next fades in, and the room never stops
        x = fade(x, 0.018, 0.018 if l.get("joined") else 0.09)
    else:
        x = fade(x, 0.012, 0.0035 if l.get("hard") else 0.06)
    put(dry[v], pan(x, l.get("pan", 0.0)), l["t"] - head)
    for w in l["words"]:
        active[v][int(w["a"] * SR) : int(w["b"] * SR)] = True
    print(f"{l['id']:8s} voice {v}  take at {was:6.1f} LUFS  peak {np.abs(x).max():.2f}")

vox, loud = np.zeros((2, N)), {"rate": 120}
for v, x in dry.items():
    if active[v].any() and not any("clip" in l for l in spoken if l["voice"] == v):  # person.py has done it already
        x = deess(x, active[v])
    vox += x
    if VOICES.get(v, {}).get("room") in ROOMS:
        h, much, low = ROOMS[VOICES[v]["room"]]
        vox += rev(hp(x, low), h())[:, :N] * much
    h = SR // 120  # how loud each narrator is, for pictures that move with the voice
    e = np.abs(x).max(0)[: N // h * h].reshape(-1, h).max(1)
    e = np.convolve(e, np.hanning(5) / np.hanning(5).sum(), "same")
    loud["v" + v] = [round(float(q), 4) for q in np.clip(e / 0.6, 0, 1)]
save(BUILD / "vox.npy", silence(vox))
(BUILD / "env.json").write_text(json.dumps(loud))
print(f"narration: {len(spoken)} lines" + (f", {lufs(vox):.1f} LUFS" if spoken else ""))
