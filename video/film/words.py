#!/usr/bin/env python3
"""Turns a transcript with word times into lines for script/<language>.json. It takes the JSON of any speech-to-text
service that gives every word a start and an end in seconds.

  python3 words.py transcript.json --take 1.mp3 --voice 1

Every sentence becomes a line that starts where it starts in the take. Then move the lines ("at": "turn+0.4"), rename
them, and correct words that the service heard wrongly."""

import argparse
import json


def find(o):  # word entries, wherever the service has put them
    if isinstance(o, dict):
        w = next((o[k] for k in ("word", "text", "w") if isinstance(o.get(k), str)), None)
        a, b = o.get("start", o.get("start_time")), o.get("end", o.get("end_time"))
        inner = [r for v in o.values() if isinstance(v, (dict, list)) for r in find(v)]
        if inner or w is None or a is None or b is None:
            return inner
        return [(w.strip(), float(a), float(b))] if w.strip() and o.get("type", "word") == "word" else []
    return [r for v in o for r in find(v)] if isinstance(o, list) else []


p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("transcript")
p.add_argument("--take", required=True)
p.add_argument("--voice", default="1")
p.add_argument("--pause", type=float, default=0.7, help="a longer pause also ends a line")
a = p.parse_args()
words = find(json.load(open(a.transcript, encoding="utf-8")))
if not words:
    raise SystemExit("this transcript has no times for single words; ask the service for them")
lines, now = [], []
for i, w in enumerate(words):
    now.append(w)
    if i == len(words) - 1 or w[0].rstrip("\"'”’»)")[-1:] in ".?!…" or words[i + 1][1] - w[2] > a.pause:
        lines.append(now)
        now = []
rows = [
    dict(
        id=f"{a.voice}_{i + 1}",
        voice=a.voice,
        take=a.take,
        at=round(l[0][1], 2),
        words="|".join(f"{w} {x:.2f} {y:.2f}" for w, x, y in l),
    )
    for i, l in enumerate(lines)
]
print("[\n" + ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows) + "\n]")
