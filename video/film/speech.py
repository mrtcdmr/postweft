# a recorded person who speaks in the film. The lines of script/<language>.json with "clip" say which words of the recording
# are heard when; this plan says which picture of the recording belongs to every frame of the film. Words always run at
# their natural speed. A pause between two lines is quietly shortened or stretched as long as nobody can see it; where that
# is not enough, or where words were left out, the picture jumps, and something in the film has to cover the jump
import json
from math import exp
from clips import facts, fetch, level
from config import FILM

FAST, SLOW = 2.5, 0.4  # how much quicker or slower than life a pause may run before the picture jumps instead


def voiced(clip, a, b):  # the stretches between two seconds of the recording in which somebody speaks
    e, loud = level(clip)
    o, n = [], None
    for i in range(max(0, round(a * 100)), min(len(e), round(b * 100)) + 1):
        if i < min(len(e), round(b * 100)) and e[i] > loud:
            n = i if n is None else n
        else:
            if n is not None and i - n >= 8:
                o.append((n / 100, i / 100))
            n = None
    return o


def free(clip):  # the parts of the recording that may be seen: all but "skip" (old transitions, somebody walking in)
    o, a, end = [], facts(clip)["a"], facts(clip)["b"]
    for p, q in sorted(FILM["clips"][clip].get("skip", [])):
        if p > a:
            o.append((a, min(p, end)))
        a = max(a, q)
    return o + ([(a, end)] if a < end else [])


def part_of(e, s):  # the free part around second s
    return next(((a, b) for a, b in free(e["clip"]) if a - 0.02 <= s <= b + 0.02), None)


def room(e, side):  # how long the picture may run on after a line (1) or before it (-1) without words that nobody hears
    s = e["s1"] if side > 0 else e["s0"]
    a, b = part_of(e, s) or (s, s)
    if side > 0:
        talk = voiced(e["clip"], s + 0.12, b)
        return max(0.0, (min(b, talk[0][0] - 0.06) if talk else b) - s)
    talk = voiced(e["clip"], a, s - 0.08)
    return max(0.0, s - (max(a, talk[-1][1] + 0.10) if talk else a))


def follows(a, b):  # can the picture run from one line into the next?
    if a["clip"] != b["clip"] or "enter" in b or part_of(a, a["s1"]) != part_of(b, b["s0"]):
        return False
    f, s = b["t0"] - a["t1"], b["s0"] - a["s1"]
    if s < -0.005 or voiced(a["clip"], a["s1"] + 0.12, b["s0"] - 0.08):
        return False
    return abs(s - f) < 0.03 or (f > 0.02 and SLOW <= s / f <= FAST)


def plan(lines):  # pieces of the film in which the picture never jumps: { clip, from, to, lines, head, tail }
    E, note, parts = [], [], []
    for l in sorted((l for l in lines if "clip" in l), key=lambda l: l["t"]):
        e = dict(id=l["id"], clip=l["clip"], t0=l["t"], t1=l["end"], s0=l["span"][0], s1=l["span"][1])
        E.append(e | ({"enter": l["enter"]} if "enter" in l else {}))
    for i, e in enumerate(E):
        if part_of(e, (e["s0"] + e["s1"]) / 2) is None:
            note.append(f'{e["id"]} lies in a part of "{e["clip"]}" that film.json skips')
        a = E[i - 1] if i else None
        if a and follows(a, e):
            parts[-1]["lines"].append(e)
            continue
        cut = e.get("enter", max(a["t1"], e["t0"] - 0.04) if a else 0.0)
        if a and not a["t1"] - 0.02 <= cut <= e["t0"] + 0.02:
            note.append(f'{e["id"]}: "enter" is inside spoken words')
        if parts:
            parts[-1]["to"] = cut
        parts.append(dict(clip=e["clip"], to=FILM["seconds"], lines=[e], **{"from": cut}))
    for p in parts:
        p["head"], p["tail"] = room(p["lines"][0], -1), room(p["lines"][-1], 1)
    return parts, note


def second(p, t):  # which second of the recording is seen at second t of the film
    first, last = p["lines"][0], p["lines"][-1]
    # beyond the words it runs on at natural speed and comes to rest before anything that must not be seen
    rest = lambda r, d: r * (1 - exp(-d / r)) if r > 0.004 else 0
    if t < first["t0"]:
        return first["s0"] - rest(p["head"], first["t0"] - t)
    for a, b in zip(p["lines"], [*p["lines"][1:], None]):
        if t <= a["t1"]:
            return a["s0"] + (t - a["t0"]) * (a["s1"] - a["s0"]) / max(1e-6, a["t1"] - a["t0"])
        if b and t < b["t0"]:  # a pause: natural speed at both ends, quicker or slower in between
            f, s = b["t0"] - a["t1"], b["s0"] - a["s1"]
            u = (t - a["t1"]) / f
            return a["s1"] + (s * u if s / f < 0.45 else f * u + (s - f) * u * u * (3 - 2 * u))
    return last["s1"] + rest(p["tail"], t - last["t1"])


def frames(parts):  # for every frame of the film 0 or [part, [[picture, weight], ...]]
    fps, o = FILM["fps"], []
    for n in range(round(FILM["seconds"] * fps)):
        t = n / fps
        k = next((k for k, p in enumerate(parts) if p["from"] - 1e-6 <= t < p["to"] - 1e-6), None)
        if k is None:
            o.append(0)
            continue
        p, f = parts[k], facts(parts[k]["clip"])
        rate = f["fps"]
        a, b = ((second(p, min(q, p["to"])) - f["a"]) * rate for q in (t, t + 1 / fps))
        speed = (b - a) * fps / rate
        if speed > 1.3 and b - a > 1.3:  # quicker than life: the pictures in between add up to motion blur
            i, j = round(a), max(round(a) + 1, round(b))
            w = [[q, round(1 / (j - i), 4)] for q in range(i, j)]
        elif speed < 0.9 and rate >= 48:  # slower: two neighbours are mixed; below 48 pictures a second that leaves ghosts
            i = int(a + 1e-3)
            w = [[i, round(1 - max(0, a - i), 3)]] + ([[i + 1, round(a - i, 3)]] if a - i > 0.02 else [])
        else:
            w = [[round(a + 1e-3) if rate > fps * 0.95 else int(a + 1e-3), 1]]
        o.append([k, [[min(max(0, q), f["count"] - 1), v] for q, v in w]])
    return o


def trim(lines):  # where the sound of each line ends: the next words must not be heard twice
    R = [l for l in lines if "clip" in l and l["words"]]
    for a, b in zip(R, [*R[1:], None]):
        s, end = a["span"][1], a["cut"][1]
        talk = voiced(a["clip"], s + 0.12, end + 0.3)
        if talk:
            end = min(end, max(s, talk[0][0] - 0.02))
        if b and b["voice"] == a["voice"] and "rate" not in a:
            gap = b["t"] - a["end"]
            till = s + gap - b["head"] + 0.018
            if a["clip"] == b["clip"] and abs(gap - (b["span"][0] - s)) < 0.03 and gap < 1.5:
                a["joined"], end = True, till
            elif gap > -0.01:
                end = min(end, max(s, till))
        a["cut"][1] = round(end, 4)
    return lines


def edges(l, before):  # is a line cut in the middle of a sound?
    e, _ = level(l["clip"])
    at = lambda s: float(e[min(len(e) - 1, max(0, round(s * 100)))])
    own = sorted(e[round(l["span"][0] * 100) : round(l["span"][1] * 100) + 1])
    if not own:
        return []
    own = float(own[len(own) * 3 // 4])
    a, b = l["cut"]
    ends = [("begins", a)] * (not before) + [("ends", b)] * (not l.get("joined"))
    return [f"{l['id']} {n} in the middle of a sound, at {s:.2f} s of the recording" for n, s in ends if at(s) > own - 9]


def write(lines, box):  # build/<version>/speech.json for the picture; nothing if nobody in a recording speaks
    out = box / "speech.json"
    if not any("clip" in l for l in lines):
        out.unlink(missing_ok=True)
        return
    parts, note = plan(lines)
    F = frames(parts)
    said = [l for l in lines if "clip" in l and l["words"]]
    for a, l in zip([None, *said], said):
        note += edges(l, a and a.get("joined"))
    for clip in {p["clip"] for p in parts}:
        used = {i + d for q in F if q and parts[q[0]]["clip"] == clip for i, _ in q[1] for d in range(-2, 3)}
        fetch(clip, {min(max(0, i), facts(clip)["count"] - 1) for i in used})
    show = [dict(clip=p["clip"], **{"from": round(p["from"], 4), "to": round(p["to"], 4)}) for p in parts]
    out.write_text(json.dumps(dict(parts=show, frames=F)), encoding="utf-8")
    jumps = ", ".join(f"{p['from']:.2f}" for p in parts[1:])
    print(f"recording    the picture jumps at {jumps} s: cover it there" if jumps else "recording    runs without a jump")
    for p in parts:
        for a, b in zip(p["lines"], p["lines"][1:]):
            f, s = b["t0"] - a["t1"], b["s0"] - a["s1"]
            if f > 0.05 and s / f > 1.8:
                print(f"             the pause before {b['id']} runs {s / f:.1f} times as fast as life: look at it")
        for a, b, r in ((p["from"], p["lines"][0]["t0"], p["head"]), (p["lines"][-1]["t1"], p["to"], p["tail"])):
            if b - a - r > 0.8:
                print(f"             the picture hardly moves in {b - a - r:.1f} s of {a:.2f}–{b:.2f}: show something else or add a silent shot")
    for n in note:
        print(f"             << {n}")
