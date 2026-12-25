# script/<language>.json + the marks of film.json -> build/<language>/cues.json, which picture and sound both read.
# A line with "opening": "question" is only there in that opening of the film
import json
import speech
from config import FILM, LANG, MARKS, OPENING, OPENINGS, ROOT, WORK, at

PACE = 0.16  # seconds between two words of a line that nobody speaks


def words(l):  # [[word, from, to], ...] or "word from to|word from to"; times within the take
    w = l["words"]
    rows = [r.rsplit(None, 2) for r in w.split("|")] if isinstance(w, str) else w
    return [(r[0].strip(), float(r[1]), float(r[2])) for r in rows]


def recorded(l, t):  # words from a video of film.json "clips", or, with "from" and "to", a shot of it without words
    w, rate = words(l) if "words" in l else [], l.get("rate", 1.0)
    a, b = (w[0][1], w[-1][2]) if w else (float(l["from"]), float(l["to"]))
    f = lambda s: t + (s - a) / rate
    r = dict(id=l["id"], clip=l["clip"], t=round(t, 4), end=round(f(b), 4), span=[a, b])
    if w:
        head = min(l.get("head", 0.05), a)
        r.update(voice=str(l.get("voice", l["clip"])), head=round(head, 4), cut=[round(a - head, 4), round(b + l.get("tail", 0.14), 4)])
    r["words"] = [dict(w=q[0], a=round(f(q[1]), 3), b=round(f(q[2]), 3)) for q in w]
    return r | {k: at(l[k]) for k in ("until", "enter") if k in l} | {k: l[k] for k in ("rate", "lift", "pan") if k in l}


def line(l):
    t = at(l["at"])
    if "clip" in l:
        return recorded(l, t)
    if "take" not in l:  # on screen only
        w, p = l["text"].split(), l.get("pace", PACE)
        o = [dict(w=q, a=round(t + i * p, 3), b=round(t + (i + 1) * p, 3)) for i, q in enumerate(w)]
        end = at(l["until"]) if "until" in l else o[-1]["b"]
        return dict(id=l["id"], t=t, end=round(end, 4), words=o, **({"until": end} if "until" in l else {}))
    w, rate, head = words(l), l.get("rate", 1.0), min(l.get("head", 0.06), words(l)[0][1])
    f = lambda s: t + (s - w[0][1]) / rate
    r = dict(id=l["id"], voice=str(l["voice"]), take=l["take"], t=round(t, 4), end=round(f(w[-1][2]), 4))
    r.update(cut=[round(w[0][1] - head, 4), round(w[-1][2] + l.get("tail", 0.35), 4)], head=round(head, 4))
    r["words"] = [dict(w=q[0], a=round(f(q[1]), 3), b=round(f(q[2]), 3)) for q in w]
    if "until" in l:
        r["until"] = at(l["until"])
    # rate: spoken faster; lift: dB above the other lines; hard: ends without a tail, for a word that is cut off
    return r | {k: l[k] for k in ("rate", "lift", "pan", "hard") if k in l}


def main():
    script = json.loads((ROOT / "script" / f"{LANG}.json").read_text(encoding="utf-8"))
    if lost := [l["id"] for l in script if l.get("opening", OPENING) not in [OPENING, *OPENINGS]]:
        raise SystemExit(f"script/{LANG}.json: film.json has no such opening for {', '.join(lost)}")
    lines = [line(l) for l in script if l.get("opening", OPENING) == OPENING]
    lines.sort(key=lambda l: l["t"])
    speech.trim(lines)
    out = WORK
    out.mkdir(parents=True, exist_ok=True)
    cues = dict(lang=LANG, marks=MARKS, lines=lines)
    (out / "cues.json").write_text(json.dumps(cues, ensure_ascii=False, indent=1), encoding="utf-8")
    last = {}
    for l in lines:
        who = f"voice {l['voice']}" if "voice" in l else l.get("clip", "screen")
        note = ""
        if "voice" in l:
            if l["t"] < last.get(l["voice"], -1):
                note += "  << overlaps the line before it"
            last[l["voice"]] = l["end"]
            if "take" in l and not (ROOT / "narration" / LANG / l["take"]).exists():
                note += f"  << narration/{LANG}/{l['take']} is missing"
        if l["end"] > FILM["seconds"]:
            note += "  << runs past the end of the film"
        print(f"{l['t']:7.2f} → {l['end']:7.2f}  {who:8s} {l['id']:8s} {' '.join(w['w'] for w in l['words'])}{note}")
    print("marks:", "  ".join(f"{k} {v:g}" for k, v in MARKS.items()))
    speech.write(lines, out)


if __name__ == "__main__":
    main()
