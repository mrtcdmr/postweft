# a real orchestra, recorded note by note: VSCO 2 Community Edition by Versilian Studios, CC0 (free for every use, no credit
# needed). from orchestra import * brings the synthesized instruments along; both play in the same Stem:
#   S.add(play("violins", "D4", 2.4), t, -20, h=0.3)                       a long note, 2.4 seconds
#   S.add(play("cellos short", ["D2", "A2"], force=0.8, seed=k), t, -18)   short strokes; seed takes another recording of the
#   S.add(play("piano", ["D3", "F#4", "A4"], 1.5), t, -16)                 same note, so that repeated notes do not sound pasted
#   S.add(hit("cymbal swell", at("turn") - t), t, -14)                     without a pitch: swells and rolls end with their time
# force 0…1 is how hard it is played, dB in S.add how loud it is. python3 sound/orchestra.py lists everything and how far it
# reaches. A recording is fetched when a film first uses it and then stays on this computer (~/.cache/film-orchestra).
import hashlib
import json
import os
import random
import ssl
import sys
import time
import urllib.parse
import urllib.request
import warnings
from fractions import Fraction
from functools import lru_cache
from scipy.io import wavfile
from instruments import *

COMMIT = "52ceb8232052f43e60090dbdccc6eff7d0252ac2"
FROM = f"https://raw.githubusercontent.com/sgossner/VSCO-2-CE/{COMMIT}/"
CACHE = Path(os.environ.get("FILM_ORCHESTRA") or Path.home() / ".cache/film-orchestra")
# orchestra.json: { "violins long": ["folder", [["file", pitch in cents or null, force 0…1, start in ms, git hash], …]], … };
# swells have their loudest moment there instead of the start
# Pitches and starts were measured: most names of the recordings are an octave off
SETS = json.loads((Path(__file__).parent / "orchestra.json").read_text(encoding="utf-8"))
SUSTAINED = ("long", "shake", "mute", "roll")
NAMES = "C C# D D# E F F# G G# A A# B".split()
short = {"tremolo": "shake", "pizz": "pluck", "pizzicato": "pluck", "spiccato": "short", "staccato": "short", "sustain": "long"}


def note(m):  # 62 -> "D4"
    return f"{NAMES[round(m) % 12]}{round(m) // 12 - 1}"


def which(name):
    a, _, how = name.strip().lower().partition(" ")
    key = next((k for k in (f"{a} {short.get(how, how)}".strip(), f"{a} long" if not how else "", f"{a} short" if not how else "") if k in SETS), None)
    if not key:
        like = [k for k in SETS if k.split()[0] == a] or list(SETS)
        sys.exit(f'orchestra: there is no "{name}"; there are: {", ".join(like)}')
    return key


def fetch(path, sha):
    f = CACHE / path
    if f.exists():
        return f
    url = FROM + urllib.parse.quote(path)
    for wait in (1, 4, 0):
        try:
            data = urllib.request.urlopen(url, timeout=60, context=ssl.create_default_context()).read()
            break
        except OSError as e:
            if not wait:
                sys.exit(f"orchestra: cannot get {url}: {e}. The instruments of instruments.py and players.py need no download")
            time.sleep(wait)
    if not hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest().startswith(sha):
        sys.exit(f"orchestra: {path} is not the recording it should be")
    f.parent.mkdir(parents=True, exist_ok=True)
    new = f.with_suffix(f".{os.getpid()}")  # music and effects may ask for it at the same time
    new.write_bytes(data)
    new.replace(f)
    return f


@lru_cache(64)
def load(path, sha):  # the recording as it is: (samples per second, channels × samples)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # marks of the sound editor in the file
        sr, x = wavfile.read(fetch(path, sha))
    x = x.astype(np.float64) / (np.iinfo(x.dtype).max if x.dtype.kind == "i" else 1)
    return sr, np.atleast_2d(x.T)


def level(x, w=0.03):  # how loud it is, moment by moment
    n = int(w * SR)
    return np.sqrt(signal.fftconvolve((x**2).mean(0), np.ones(n) / n, "same").clip(1e-16))


def at_pitch(recording, start=0, up=0):  # from `start` on, `up` semitones higher, with SR samples per second
    sr, x = recording
    q = Fraction(sr / SR * 2 ** (up / 12)).limit_denominator(480)
    return signal.resample_poly(x[:, int(start * sr) :], q.denominator, q.numerator, axis=1)


def reach(recordings):  # a recording can stand for a note four semitones away
    p = [r[1] / 100 for r in recordings]
    return min(p) - 4, max(p) + 4


def pick(key, m, force, seed):  # the recording for this note: near in pitch, played about as hard, another one for another seed
    folder, all_ = SETS[key]
    if m is None:
        near = all_
    else:
        far = min(abs(r[1] / 100 - m) for r in all_)
        low, high = reach(all_)
        if not low <= m <= high:
            sys.exit(f"orchestra: {key} cannot play {note(m)}; it reaches from {note(low)} to {note(high)}")
        near = [r for r in all_ if abs(r[1] / 100 - m) <= max(far + 0.3, 1.7)]
    layer = min((r[2] for r in near), key=lambda v: abs(v - force))
    fits = [r for r in near if abs(r[2] - layer) < 0.13]
    r = random.Random(f"{key} {seed}").sample(fits, len(fits))[0] if seed else min(fits, key=lambda r: abs((r[1] or 0) / 100 - (m or 0)))
    return at_pitch(load(f"{folder}/{r[0]}", r[4]), r[3] / 1000, m - r[1] / 100 if m is not None else 0)


def longer(x, n):  # goes on with its own middle, blended in, until it is n samples long
    e = level(x, 0.1)
    held = np.flatnonzero(e > 0.5 * np.percentile(e, 80))
    a, b = held[0] + int(0.3 * len(held)), held[0] + int(0.88 * len(held))
    k = min(int(0.35 * SR), (b - a) // 3)
    if k < 200:
        return x
    y, up = x[:, :b], np.sin(np.linspace(0, np.pi / 2, k))
    while y.shape[1] < n:
        y = np.concatenate([y[:, :-k], y[:, -k:] * up[::-1] + x[:, a : a + k] * up, x[:, a + k : b]], 1)
    return y


def play(name, notes, dur=None, force=0.6, seed=0, soft=False, let=None):
    """One note or a chord. dur: long notes last that long (2 s), all others ring out unless it is given. soft: keeps the slow
    beginning of a bow stroke instead of being there on time. let: seconds in which the sound goes away at the end"""
    key = which(name)
    held = key.endswith(SUSTAINED)
    if held:
        dur = dur or 2.0
    out = []
    for i, q in enumerate(notes if isinstance(notes, (list, tuple)) else [notes]):
        x = pick(key, float(mid(q)), force, seed + 31 * i if seed else 0)
        if held and not soft:  # a section takes a while to speak: begin 30 ms before it does
            e = level(x)
            i0 = int(np.argmax(e > 0.35 * np.percentile(e, 80))) - int(0.03 * SR)
            if i0 > 0:
                x = fade(x[:, i0:], 0.025, 0.001)
        if dur:
            n, end = int(dur * SR), int((let if let is not None else 0.18 if held else 0.08) * SR)
            if held and x.shape[1] < n + end:
                x = longer(x, n + end)
            x = x[:, : n + end].copy()
            k = min(end, x.shape[1])
            x[:, -k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
        x = fade(x, 0.006, 0.03)  # strokes are heard 12 ms after they begin here
        out.append(x / np.sqrt((x[:, : 2 * SR] ** 2).mean() + 1e-12))
    y = np.zeros((max(x.shape[0] for x in out), max(x.shape[1] for x in out)))
    for x in out:
        y[:, : x.shape[1]] += x
    return y / np.abs(y).max() * 0.7


def hit(name, dur=None, force=0.6, seed=0):
    """Percussion without a pitch. dur: a swell reaches its loudest moment after so many seconds (in a shorter recording the
    time before stays empty), a roll or a shake lasts that long"""
    key = which(name)
    n = int((dur or 0) * SR)
    if key.endswith("swell"):
        folder, all_ = SETS[key]
        r = min(all_, key=lambda r: abs(np.log(r[3] / 1000 / (dur or 3))))  # the one that grows about that long
        x = at_pitch(load(f"{folder}/{r[0]}", r[4]))
        top = int(r[3] / 1000 * SR)
        n = n or top
        x = fade(x[:, max(0, top - n) :], min(0.4, n / SR / 3), 0.03)
        x = np.concatenate([np.zeros((x.shape[0], max(0, n - top))), x], 1)
        return x / np.abs(x).max() * 0.7
    x = fade(pick(key, None, force, seed), 0.006, 0.03)
    if n and key.endswith(("roll", "shake")):
        if x.shape[1] <= n:
            x = longer(x, n + 1)
        full = np.cumsum((x**2).mean(0))
        a = int(np.argmax(full[n:] - full[:-n]))  # where it is played fullest
        x = fade(x[:, a : a + n], min(0.05, dur / 6), min(0.12, dur / 4))
    return x / np.abs(x).max() * 0.7


if __name__ == "__main__":
    for k, (folder, r) in SETS.items():
        here = sum((CACHE / folder / q[0]).exists() for q in r)
        far = "{:>4} – {:4}".format(*map(note, reach(r))) if r[0][1] is not None else " " * 11
        print(f"{k:18} {far}  {len({q[2] for q in r})} strengths, {len(r):3} recordings{f', {here} of them here' if here else ''}")
