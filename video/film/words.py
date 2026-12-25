#!/usr/bin/env python3
"""Word times, as lines for script/<language>.json.

  python3 words.py transcript.json --take 1.mp3 --voice 1    a narration in narration/<language>/
  python3 make.py words talk transcript.json                 a recorded person: "talk" is a clip of film.json
  python3 make.py words talk text.txt [FROM TO]              the same without a transcript: only the text is known

transcript.json comes from any speech-to-text tool that gives every word a start and an end in seconds; every sentence
becomes a line. text.txt holds what is said, a new row wherever the speaker breathes, all of it and in this order. The
sound then says where the rows begin and end. That is measured: cut there. Where the words are inside a row is an
estimate (on 11 recordings half of them were within 0.11 s, one in ten was more than 0.33 s off): good enough for words
that light up, but look twice before you cut there.

Then move the lines ("at": "turn+0.4"), rename them, and correct words that the tool heard wrongly."""

import argparse
import json
import re
import sys

LOST = []  # words that a tool heard but gave no time


def find(o):  # word entries, wherever the tool has put them
    if isinstance(o, dict):
        w = next((o[k] for k in ("word", "text", "w") if isinstance(o.get(k), str)), None)
        a, b = o.get("start", o.get("start_time")), o.get("end", o.get("end_time"))
        inner = [r for v in o.values() if isinstance(v, (dict, list)) for r in find(v)]
        if inner or w is None or a is None or b is None:
            if not inner and isinstance(o.get("word"), str):
                LOST.append(o["word"].strip())
            return inner
        return [(w.strip(), float(a), float(b))] if w.strip() and o.get("type", "word") == "word" else []
    return [r for v in o for r in find(v)] if isinstance(o, list) else []


def sentences(words, pause):
    lines, now = [], []
    for i, w in enumerate(words):
        now.append(w)
        if i == len(words) - 1 or w[0].rstrip("\"'”’»)")[-1:] in ".?!…" or words[i + 1][1] - w[2] > pause:
            lines.append(now)
            now = []
    return lines


def long(word):  # roughly how long a word takes: vowels carry it, a digit is a whole word
    v = len(re.findall(r"[aeıioöuüâîûáéíóúàèìòùäåæøy]", word.lower()))
    return max(1.0, v + 0.4 * (len(re.findall(r"[^\W\d_]", word)) - v) + 2.2 * len(re.findall(r"\d", word)))


def share(size, begin, end, odds, spare, said, wide=1.0):  # which stretches of sound belong to row (or word) 1, 2, 3 …?
    # everything counts as a log-likelihood: how unusual a length is for this text, how likely a piece ends at a gap (odds:
    # one for every gap between two stretches), how likely a stretch is not in the text at all (spare)
    import numpy as np

    n, G = len(size), len(end)
    took = np.maximum(1, said[end][None, :] - said[begin][:, None]).astype(float)  # from stretch j to the end of stretch k
    took[np.tril_indices(G, -1)] = np.nan
    gap = np.r_[0, odds, 0] / 2  # a gap counts half for what ends and half for what begins there
    out = np.r_[0, np.cumsum(spare)]
    rate = float(said[end[-1]] - said[begin[0]]) / sum(size)
    for _ in range(3):  # the speed of the speaker is known better after every round
        back = []
        for i, s in enumerate(size):
            off = np.log(took / (s * rate)) ** 2 / (2 * wide * (0.05 + 0.4 / s))
            if i == 0:
                src, before = np.zeros(G, int), out[:-1].astype(float)
            else:
                c = np.r_[np.inf, (best - out[1:])[:-1]]  # best: rows 1 … i end with stretch k
                src = np.array([int(c[: k + 1].argmin()) for k in range(G)])
                before = c[src] + out[:-1]
            total = np.nan_to_num(before[:, None] - gap[:-1, None] + off - gap[None, 1:], nan=np.inf)
            j = total.argmin(0)
            best = total[j, np.arange(G)]
            back.append((j, src))
        k, o = int((best + out[-1] - out[1:]).argmin()), []
        for j, src in back[::-1]:
            o.append((int(j[k]), k))
            k = int(src[j[k]]) - 1
        o = o[::-1]
        rate = sum(took[j, k] for j, k in o) / sum(size)
    return o


def listen(clip, rows, a, b):  # rows of words and a recording -> [[(word, from, to), ...], ...]
    import numpy as np
    from clips import level

    e, loud = level(clip)
    e = np.convolve(np.pad(e, 1, "edge"), [0.25, 0.5, 0.25], "valid")[round(a * 100) : round(b * 100)]
    if not rows or not (e > loud).any():
        raise SystemExit(f"nobody speaks in {clip} between {a:g} and {b:g} s")
    peak = np.lib.stride_tricks.sliding_window_view(np.pad(e, 80, "edge"), 161).max(1)
    voice = e > np.maximum(loud, peak - 15)  # a pause in a room that echoes is never really quiet
    said = np.r_[0, np.cumsum(voice)]  # hundredths of a second in which there was a voice up to here
    on = np.flatnonzero(voice)
    q = np.flatnonzero(np.diff(on) > 5)
    begin, end = np.r_[on[0], on[q + 1]], np.r_[on[q] + 1, on[-1] + 1]  # stretches of sound with quiet between them
    if len(rows) > len(end):
        raise SystemExit(f"{len(rows)} rows of text, but only {len(end)} stretches of speech between {a:g} and {b:g} s: join rows")
    calm = begin[1:] - end[:-1]
    found = share([sum(map(long, r)) for r in rows], begin, end, np.clip(2.5 * np.log(calm / 22), -3, 5), 2.5 + (said[end] - said[begin]) / 12, said)
    out = []
    for r, (j, k) in zip(rows, found):
        s, t = int(begin[j]), int(end[k])
        cut = [(int(p), int(u)) for p, u in zip(end[j:k], begin[j + 1 : k + 1])]
        for x in range(s + 6, t - 6):  # a word may also end in a dip of the sound
            if e[x] == e[x - 6 : x + 7].min() and not any(p - 4 <= x <= u + 4 for p, u in cut):
                cut.append((x, x))
        while len(cut) < len(r) - 1:  # spoken in one breath without any dip: the middle of the longest piece
            z = sorted([(s, s), *cut, (t, t)])
            _, x = max((v[0] - u[1], (v[0] + u[1]) // 2) for u, v in zip(z, z[1:]))
            cut.append((x, x))
        cut.sort()
        deep = [min(e[max(s, p - 12) : p + 1].max(), e[u : u + 13].max()) - e[p : u + 1].min() for p, u in cut]
        odds = np.array([min(3, d / 6) + min(2, (u - p) / 8) - 1.5 for d, (p, u) in zip(deep, cut)])
        B, E = np.array([s] + [u for _, u in cut]), np.array([p for p, _ in cut] + [t])
        got = share([long(w) for w in r], B, E, odds * 0.4, np.full(len(B), 1e6), said, 0.8)
        while s > 0 and e[s - 1] > loud and (not out or a + s / 100 > out[-1][-1][2] + 0.02) and e[s - 1] < e[s] + 1:
            s -= 1  # a soft first sound (s, f, h)
        while t < len(e) and e[t] > loud and e[t] < e[t - 1] + 1:
            t += 1
        B[0], E[-1] = s, t
        out.append([(w, a + B[x] / 100, a + E[y] / 100) for w, (x, y) in zip(r, got)])
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("source", help="transcript.json, or text.txt for a clip")
    p.add_argument("span", nargs="*", type=float, help="which seconds of the clip text.txt belongs to")
    p.add_argument("--take")
    p.add_argument("--clip")
    p.add_argument("--voice", default="1")
    p.add_argument("--pause", type=float, default=0.7, help="a longer pause also ends a line")
    a = p.parse_args()
    if bool(a.take) == bool(a.clip):
        p.error("--take for a narration or --clip for a recording")
    text = open(a.source, encoding="utf-8").read()
    if text.lstrip()[:1] in ("{", "["):
        words = find(json.loads(text))
        if not words:
            raise SystemExit("this transcript has no times for single words; ask the tool for them")
        if LOST:
            print(f"<< heard, but without a time, so not in the lines below: {', '.join(LOST)}", file=sys.stderr)
        lines = sentences(words, a.pause)
    elif not a.clip:
        raise SystemExit("a narration needs a transcript with word times")
    else:
        from clips import facts

        f, s = facts(a.clip), a.span or [None, None]
        lines = listen(a.clip, [r.split() for r in re.split(r"[\n|]", text) if r.strip()], s[0] or f["a"], (s + [None])[1] or f["b"])
    who = dict(clip=a.clip) if a.clip else dict(voice=a.voice, take=a.take)
    rows = [
        dict(id=f"{a.clip or a.voice}_{i + 1}", **who, at=round(l[0][1], 2), words="|".join(f"{w} {x:.2f} {y:.2f}" for w, x, y in l))
        for i, l in enumerate(lines)
    ]
    print("[\n" + ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows) + "\n]")


if __name__ == "__main__":
    main()
