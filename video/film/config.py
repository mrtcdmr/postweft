# film.json for the Python side, and the version being made: FILM_LANG and FILM_SHAPE (make.py sets them)
import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FILM = json.loads((ROOT / "film.json").read_text(encoding="utf-8"))
LANG = os.environ.get("FILM_LANG") or FILM["languages"][0]
SHAPE = os.environ.get("FILM_SHAPE") or next(iter(FILM["shapes"]))
CHUNK = 5  # seconds in one rendered piece of the film


def _at(v, marks):
    m = re.fullmatch(r"\s*([A-Za-z_]\w*)\s*(?:([+-])\s*([\d.]+))?\s*", v) if isinstance(v, str) else None
    if not m:
        return float(v)
    if m[1] not in marks:
        raise SystemExit(f'film.json has no mark "{m[1]}" (needed for "{v}"); it has: {", ".join(marks)}')
    return marks[m[1]] + (float(m[2] + m[3]) if m[2] else 0)


MARKS = {}  # story marks in seconds; a mark may lean on one above it: "close": "turn+4"
for _k, _v in FILM.get("marks", {}).items():
    MARKS[_k] = round(_at(_v, MARKS), 4)


def at(v):  # seconds, or a mark with an offset: at("turn+0.5")
    return _at(v, MARKS)
