#!/usr/bin/env python3
"""Word times, as lines for script/<language>.json.

  python3 words.py transcript.json --take 1.mp3 --voice 1    a narration in narration/<language>/
  python3 make.py words talk transcript.json                 a recorded person: "talk" is a clip of film.json
  python3 make.py words talk transcript.json --tight         the same without "um", "ııı" and dead air, the lines already
                                                             one after the other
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


UH = {  # sounds that mean nothing, by language; what could be a word there is not in it
    "tr": r"ı+h*|e{2,}h*|e+h+|[ıeöa]h*m{2,}|ı+m+|h[ıi]?m{2,}|m{2,}|ö{2,}",
    "en": r"u+h+m*|u+m+|e+r+m*|h+m+|m{2,}",
    "de": r"ä+h+m*|ä+m+|ö+h+m*|e+h+m+|h+m+|m{2,}",
    "fr": r"e+u+h+|h+e+u+|h+u+m+|h+m+|m{2,}",
    "es": r"e+h+|e{2,}m*|h+m+|m{2,}",
    "": r"u+h+m*|e+h+m+|ə+m*|h+m+|m{2,}",
}
PERHAPS = {  # often said for no reason, but sometimes needed: only shown
    "tr": "şey|yani|işte|hani|falan|filan|e",
    "en": "like|so|well|basically|actually|literally|right|you know|i mean|kind of|sort of",
    "de": "also|halt|quasi|sozusagen|irgendwie|genau",
    "fr": "donc|voilà|genre|du coup|en fait|ben|bah|quoi",
    "es": "pues|bueno|o sea|este|entonces",
}


def plain(w, lang):  # "Iıı," -> "ııı"
    if lang in ("tr", "az"):
        w = w.replace("I", "ı").replace("İ", "i")
    return re.sub(r"^\W+|\W+$", "", w.lower())


def tight(words, clip, lang, pause):  # -> lines, what else their rows in the script need, and what was done, for people
    import numpy as np
    from clips import facts, level
    from speech import voiced

    e, _ = level(clip)
    calm = lambda a, b: (round(a * 100) + int(np.argmin(e[max(0, round(a * 100)) : round(b * 100) + 1]))) / 100
    uh = [w for w in words if re.fullmatch(UH.get(lang, UH[""]), plain(w[0], lang))]
    keep = [w for w in words if w not in uh]
    if not keep:
        raise SystemExit("nothing but fillers in this transcript")
    lines, cuts, other = [[keep[0]]], [], []
    for a, b in zip(keep, keep[1:]):
        (w, a0, end), (v, start, b1) = a, b
        between = [q for q in uh if a[1] <= q[1] < b[1] + 0.01]
        noise = bool(between)
        if not noise and start - end <= pause:  # spoken in one go
            lines[-1].append(b)
            continue
        for p, q in voiced(clip, end - 0.06, start + 0.06):  # what is heard between the two words
            if any(k[1] < q and p < k[2] for k in between):
                continue
            if p < a[2] + 0.04 and q - a[2] <= 0.3 and q < b[1] - 0.04:
                end = max(end, q)  # the word lasts longer than the tool thinks
            elif q > b[1] - 0.04 and b[1] - p <= 0.25 and p > a[2] + 0.04:
                start = min(start, p)  # begins earlier
            elif q - p >= 0.15 and min(q, b[1]) - max(p, a[2]) >= 0.15:
                other.append(f"{max(p, a[2]):.2f}–{min(q, b[1]):.2f} after \"{w}\"")
                noise = True
        if noise or start - end > pause:
            lines[-1][-1], b = (w, lines[-1][-1][1], end), (v, start, b1)
            cuts.append((start - end, w, noise))
            lines.append([])
        lines[-1].append(b)
    w, a, b = lines[0][0]  # the very first and the very last word may be longer than the tool thinks, too
    lines[0][0] = (w, min([a] + [p for p, q in voiced(clip, a - 0.25, a + 0.06) if q > a]), b)
    w, a, b = lines[-1][-1]
    lines[-1][-1] = (w, a, max([b] + [q for p, q in voiced(clip, b - 0.06, b + 0.3) if p < b + 0.04]))
    k = 0
    size = lambda l: l[-1][2] - l[0][1]
    while k < len(cuts):  # a piece of less than 0.7 s flashes by: rather keep the pause next to it, if it is only a pause
        if not cuts[k][2] and cuts[k][0] < 0.8 and min(size(lines[k]), size(lines[k + 1])) < 0.7:
            lines[k : k + 2] = [lines[k] + lines[k + 1]]
            del cuts[k]
        else:
            k += 1
    more, at = [], 0.3  # the first word of a film comes at once
    for l, before, after in zip(lines, [None, *cuts], [*cuts, None]):
        row = {}
        if before:
            gap, w, noise = before
            at += max(0.04, min(gap, 0.32 if w.rstrip("\"'”’»)")[-1:] in ".?!…" else 0.2 if w[-1:] in ",;:" else 0.13))
            if noise:  # the cut lies where it is quietest between the word and the filler
                row["head"] = round(l[0][1] - calm(l[0][1] - 0.1, l[0][1] + 0.03), 2)
        if after and after[2]:
            row["tail"] = round(calm(l[-1][2] - 0.04, l[-1][2] + 0.12) - l[-1][2], 2)
        more.append(dict(at=round(at, 2), **row))
        at += size(l)
    f = facts(clip)
    took = min(f["b"], words[-1][2]) - max(f["a"], words[0][1])
    names = ", ".join(sorted({plain(w[0], lang) for w in uh}))
    note = [f"{took:.1f} s of speech become {at - 0.3:.1f} s: {len(uh)} fillers left out{f' ({names})' if names else ''}, {len(cuts)} cuts"]
    if other:
        note.append(f"sounds that the transcript does not have are left out too; is one of them a word? {'  '.join(other[:20])}")
    low, look = [plain(w[0], lang) for w in keep], []
    for i in range(len(keep)):
        near = lambda n: " ".join([w[0] for w in keep[max(0, i - 2) : i]] + ["[" + " ".join(w[0] for w in keep[i : i + n]) + "]"] + [w[0] for w in keep[i + n : i + n + 2]])
        if i and low[i] == low[i - 1]:
            look.append(f"{keep[i][1]:.2f} twice: {near(1)}")
        look += [f"{keep[i][1]:.2f} {near(len(q.split()))}" for q in PERHAPS.get(lang, "").split("|") if q and low[i : i + len(q.split())] == q.split()]
    if look:
        note.append("where the sentence says the same without them, take these out of the lines too:\n    " + "\n    ".join(look[:40]))
    if brief := [f"{r['at']:.2f}" for l, r in zip(lines, more) if size(l) < 0.7][:12]:
        note.append(f"pieces shorter than 0.7 s in the film at {', '.join(brief)}: show something else there, or leave them out")
    return lines, more, note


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
    p.add_argument("--pause", type=float, help="a longer pause also ends a line (0.7 s; 0.35 s with --tight)")
    p.add_argument("--tight", action="store_true", help="leave out fillers, unknown sounds and dead air")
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
        lines, more = sentences(words, a.pause or 0.7), []
        if a.tight:
            from config import LANG

            if not a.clip:
                p.error("--tight is for a recorded person (--clip)")
            lines, more, note = tight(words, a.clip, LANG, a.pause or 0.35)
            print("\n".join(f"<< {n}" if i else n for i, n in enumerate(note)), file=sys.stderr)
    elif a.tight:
        raise SystemExit("--tight needs a transcript with word times: a text alone does not say where somebody says um")
    elif not a.clip:
        raise SystemExit("a narration needs a transcript with word times")
    else:
        from clips import facts

        f, s, more = facts(a.clip), a.span or [None, None], []
        lines = listen(a.clip, [r.split() for r in re.split(r"[\n|]", text) if r.strip()], s[0] or f["a"], (s + [None])[1] or f["b"])
    who = dict(clip=a.clip) if a.clip else dict(voice=a.voice, take=a.take)
    rows = [
        dict(id=f"{a.clip or a.voice}_{i + 1}", **who, at=round(l[0][1], 2), words="|".join(f"{w} {x:.2f} {y:.2f}" for w, x, y in l)) | (more[i] if more else {})
        for i, l in enumerate(lines)
    ]
    print("[\n" + ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows) + "\n]")


if __name__ == "__main__":
    main()
