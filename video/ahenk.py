#!/usr/bin/env python3
"""Ahenk Cep, an open Turkish voice, on this computer: no key, no costs, and the text does not leave the computer.

  bash video/install-ahenk.sh                                              once: the program and the voice
  work/ahenk/venv/bin/python video/ahenk.py "Merhaba!" 1.wav --style calm  says it, and writes when every word is heard
                                                                           into 1.json

The videos of video/build.sh do it by themselves with "voice": { "provider": "ahenk" }. For a film (video/film) say every
line into narration/tr/ and turn it into a line of the script with python3 words.py narration/tr/1.json --take 1.wav.

The program is https://github.com/ozguradmin/ahenk-turkish-tts (Apache-2.0), the voice Ahenk Cep (CC BY 4.0). It is a
designed voice, not a person: say that it is made by AI. CREDIT is the credit that the licence asks for."""

import argparse
import difflib
import hashlib
import json
import re
import ssl
import sys
import time
import urllib.request
import wave
from pathlib import Path

HOME = Path(__file__).resolve().parent.parent / "work" / "ahenk"
STYLES = "neutral calm cheerful empathetic sad angry surprised".split()
CREDIT = """Voice: Ahenk Cep, Ahenk (https://github.com/ozguradmin/ahenk-turkish-tts), CC BY 4.0. Made with Alania Turkish
Synthetic Speech and Alania Turkish Domain Text by PatientDesk AI, CC BY 4.0, and EMA Lightning, Apache-2.0."""

COMMIT = "a27c48e65cf4dcee553f52ede6aa3c8227c8586a"
CODE = f"https://raw.githubusercontent.com/ozguradmin/ahenk-turkish-tts/{COMMIT}/"
VOICE = "https://huggingface.co/ozgurguler/ahenk-cep-tr/resolve/f8782a9b237fee68587ce91ba802dfbb2f1513bb/onnx/"
LIST = "24ccfee0f068e40f94c2bafc13941f59f7df9eac"  # the list of the voice's files, which has the fingerprints of all others
KIND = "f16"  # 17 MB instead of 34, and it sounds the same
FILES = {  # what the voice needs without PyTorch, with the fingerprint that Git gives a file
    "tts/small/web_pipeline.py": "d9072b8bc2306c414ce724fd17e8ee88c4328fc1",
    "site/py/ahenk_front.py": "15f9b4eb285afe01305726e449b85e791662fab6",
    "site/py/trnorm/__init__.py": "967fa5fa4f458b1af524dfdebf2c2f869d4e39af",
    "site/py/trnorm/casing.py": "048ab62d86540d00451bfa198e82b694c6965eda",
    "site/py/trnorm/itn.py": "69e2e5fcdd3ae0d4957349e3a6ecdd759b5ebafe",
    "site/py/trnorm/lexicon.py": "7f85938bc57fdc9668b16051831f8fd32c1f31c8",
    "site/py/trnorm/normalizer.py": "410ddd9980c65dadeaa4910c536b4d140c61a880",
    "site/py/trnorm/numbers.py": "1405ab2a275674162f97b94121103f61768a7cf9",
    "LICENSE": "d645695673349e3947e8e5ae42332d0ac3164cd7",
    "NOTICE": "bc2cd99fd0119fc1dd2d3ea69ad71c59750ef0c2",
}


def download(url, right):  # right(data): is it the file it should be?
    for wait in (2, 10, 40, 0):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "postweft"})
            data = urllib.request.urlopen(request, timeout=120, context=ssl.create_default_context()).read()
            break
        except OSError as e:
            if not wait or getattr(e, "code", 500) in (401, 403, 404, 410):
                sys.exit(f"ahenk: cannot get {url}: {e}")
            print(f"ahenk: {e}. Trying again in {wait} s", file=sys.stderr)  # a busy site (429) asks for patience
            time.sleep(wait)
    if not right(data):
        sys.exit(f"ahenk: {url} is not the file it should be")
    return data


def git(data):  # the fingerprint that Git gives a file
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def get(home, code=CODE, voice=VOICE, listed=LIST):
    def put(path, url, right):
        f = home / path
        if f.exists() and right(f.read_bytes()):
            return f.read_bytes()
        data = download(url, right)
        f.parent.mkdir(parents=True, exist_ok=True)
        new = f.with_name(f.name + ".new")
        new.write_bytes(data)
        new.replace(f)
        return data

    for path, sha in FILES.items():
        put("code/" + path, code + path, lambda d, sha=sha: git(d) == sha)
    voices = json.loads(put("voice/ahenk-cep.json", voice + "ahenk-cep.json", lambda d: git(d) == listed))
    for kinds in voices["files"].values():
        f = kinds.get(KIND) or kinds["fp32"]
        if not re.fullmatch(r"[\w.-]+\.onnx", f["file"]):
            sys.exit(f"ahenk: odd file name in the list of the voice: {f['file']}")
        put("voice/" + f["file"], voice + f["file"], lambda d, f=f: hashlib.sha256(d).hexdigest() == f["sha256"])


def written(text, heard):
    """The words as they are written, with their times. heard: [(word, from, to)] as they are read. What is read in more
    words than it is written in ("%20" is "yüzde yirmi") has the time of all of them."""
    key = lambda w: re.sub(r"[\W_]+", "", w.replace("İ", "i").replace("I", "ı").lower())
    words, rows = text.split(), []
    for same, i, j, p, q in difflib.SequenceMatcher(None, [key(w) for w in words], [key(h[0]) for h in heard], autojunk=False).get_opcodes():
        if same == "equal":
            rows += [(w, *h[1:]) for w, h in zip(words[i:j], heard[p:q])]
            continue
        t, end = (heard[p][1], heard[q - 1][2]) if p < q else (heard[p - 1][2],) * 2 if p else (heard[0][1],) * 2
        size = sum(map(len, words[i:j]))
        for w in words[i:j]:
            rows.append((w, t, t + (end - t) * len(w) / size))
            size, t = size - len(w), rows[-1][2]
    return rows


def say(home, text, style="neutral", speed=1.0, seed=0):  # -> 16-bit samples, samples per second, [(word, from, to)]
    sys.path.insert(0, str(home / "code" / "tts" / "small"))
    import numpy as np
    from web_pipeline import OnnxCep, piece_seed
    tts = OnnxCep(home / "voice", KIND)
    m = tts.manifest
    rate, sound, heard, t = m["sample_rate"], [np.zeros(0, np.float32)], [], 0
    for i, piece in enumerate(tts.pieces(text, speed)):
        z, word = tts.latents(piece, m["styles"].index(style), speed, piece_seed(seed, i), **m["defaults"])
        for k, w in enumerate(piece["text"].split()):
            f = np.flatnonzero(word == k)
            if f.size:
                heard.append((w, t + int(f[0]) * m["hop"], t + int(f[-1] + 1) * m["hop"]))
        sound += [tts.decode(z), np.zeros(round(piece["pause"] * rate), np.float32)]
        t += sum(map(len, sound[-2:]))
    x = np.concatenate(sound)
    if not heard or not np.abs(x).max() > 1e-4:
        sys.exit("ahenk: there is nothing to say in this text")
    x /= max(1.0, float(np.abs(x).max()))
    step = rate // 100  # a word has its time from the first to the last sound of it, not the pause behind it
    level = np.sqrt(np.mean(x[:len(x) // step * step].reshape(-1, step) ** 2, 1))
    times = []
    for w, a, b in heard:
        loud = np.flatnonzero(level[a // step:b // step] > level.max() * 0.012) + a // step  # 38 dB below the loudest
        times.append((w, loud[0] / 100, (loud[-1] + 1) / 100) if loud.size else (w, a / rate, b / rate))
    return np.round(x * 32767).astype("<i2"), rate, written(text, times)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("text", nargs="?", help='Turkish text; "-" reads it from the standard input')
    p.add_argument("out", nargs="?", type=Path, help="the WAV file")
    p.add_argument("--style", choices=STYLES, default="neutral", help="the differences are small")
    p.add_argument("--speed", type=float, default=1.0, help="0.5 to 2")
    p.add_argument("--seed", type=int, default=0, help="another number is another take of the same line")
    p.add_argument("--home", type=Path, default=HOME, help="where the installation is")
    p.add_argument("--get", action="store_true", help="download what is missing")
    p.add_argument("--check", action="store_true", help="is everything there?")
    a = p.parse_args()
    if a.get:
        get(a.home)
        return print(f"ahenk: ready. The licence asks for this credit where you use the voice:\n{CREDIT}")
    if missing := [f for f in ["voice/ahenk-cep.json", *("code/" + f for f in FILES)] if not (a.home / f).exists()]:
        sys.exit(f"ahenk: {a.home / missing[0]} is missing. Run bash video/install-ahenk.sh")
    if a.check:
        import numpy, onnxruntime  # noqa: E401, F401
        return print("ahenk: ready")
    if not a.text or not a.out:
        p.error("a text and a WAV file, please")
    if not 0.5 <= a.speed <= 2:
        p.error("--speed is 0.5 to 2")
    pcm, rate, words = say(a.home, sys.stdin.read() if a.text == "-" else a.text, a.style, a.speed, a.seed)
    with wave.open(str(a.out), "wb") as f:
        f.setparams((1, 2, rate, 0, "NONE", ""))
        f.writeframes(pcm.tobytes())
    a.out.with_suffix(".json").write_text(json.dumps([dict(word=w, start=round(s, 3), end=round(e, 3)) for w, s, e in words], ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
