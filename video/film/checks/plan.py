# The film on paper: plan.py out.png [folder with drawn stills]. Reads plan.json, says what a director would object to, and draws
# the storyboard: every shot as wide as it is long, with its light, its framing and what it wants. With stills of the film the
# drawn picture stands under the wish, and one can see which of the two is stronger.
#   { "film": "…one sentence…", "question": "…what the viewer wants to know…", "moment": "turn", "risk": "…",
#     "way": "case", "own": "…what no competitor could take over…", "proof": "turn+2", "motion": "…how things move in this film…",
#     "shots": [ { "at": 0, "see": "…", "by": "…", "size": "close", "camera": "still", "light": "night", "force": 2, "feel": "…",
#                  "link": "but", "keeps": "…", "sound": "…", "words": "…" } ] }
# at: seconds or a mark. by: what pushes, pulls, throws or lets go whatever moves there; "easing" is not an answer. size: macro,
# close, medium, wide, vast. force: 1 a breath … 5 the moment. link: "but" or "so" ties the shot to the one before it; when only
# "and then" fits, leave it out: that is the shot the film can do without. keeps: what goes on from the shot before, a thing, a
# direction, a colour, a sound; "nothing, on purpose" for the one cut that is meant to hurt. proof: where one sees that the promise
# is true instead of being told. way: the way of telling, one of WAYS in deal.py. own: the part of the idea that only this product
# has, its logo, its one control, its material, its way of talking. motion: one sentence for the whole film, such as "brass: falls fast, hits in one frame, rings off"
import json
import re
import sys
import textwrap
import unicodedata
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import FILM, ROOT, at
from deal import WAYS

SIZES = ["macro", "close", "medium", "wide", "vast"]
HOURS = {"night": "#1C2A4A", "blue hour": "#4A5F8C", "dawn": "#E39B78", "morning": "#F0D7A8", "noon": "#F3F3EF", "afternoon": "#E2B87C", "dusk": "#A6576A", "lamp": "#B8763A", "storm": "#66747C", "stage": "#17141C"}
# words that let things come and go without a reason, in the languages of the first users
WEAK = r"\b(appears?|fades? (in|out)|pops? up|slides? in|flies in|types? itself|glows|pulsates|belirir|beliriyor|görünür|görünüyor|ekrana gelir|ekrana geliyor|solarak|kaybolur|kayboluyor|parlar|parlıyor)\b"
f, out = ROOT / "plan.json", sys.argv[1]
if not f.exists():
    sys.exit("there is no plan.json yet; the first lines of checks/plan.py show what belongs into it")
p = json.loads(f.read_text(encoding="utf-8"))
SEC, shots, bad = FILM["seconds"], p.get("shots", []), []
if len(shots) < 2:
    sys.exit('plan.json needs its "shots"')
for i, s in enumerate(shots):
    s["t"] = at(s.get("at", 0))
    if i and s["t"] <= shots[i - 1]["t"]:
        sys.exit(f"plan.json: shot {i + 1} does not come after the one before it")
    if s.get("size") not in SIZES:
        sys.exit(f"plan.json: the size of shot {i + 1} is one of {', '.join(SIZES)}")
    if s.get("light") not in HOURS and not re.fullmatch(r"#[0-9a-fA-F]{6}", s.get("light", "")):
        sys.exit(f"plan.json: the light of shot {i + 1} is a colour or one of {', '.join(HOURS)}")
    s["force"] = max(1, min(5, int(s.get("force", 2))))
for s, e in zip(shots, [*shots[1:], {"t": SEC}]):
    s["len"] = e["t"] - s["t"]
if p.get("way") and p["way"] not in WAYS:
    sys.exit(f'plan.json: "way" is one of {", ".join(WAYS)}')
say = bad.append
where = lambda l: ", ".join(str(i) for i in l)
for k, why in (("film", "the film in one sentence"), ("question", "what does the viewer want to know, and gets to know last?"), ("moment", "the mark of the moment to be remembered"), ("risk", "the part that may fail; an idea without one has been seen before"), ("way", f"in which way is it told: {', '.join(WAYS)}? (make.py deal explains them)"), ("own", "what in it could no competitor take over? If the film works with another logo and other colours, it is not the film of this product yet"), ("proof", "the second or mark at which one sees that the promise is true. If there is none, the film only claims it"), ("motion", "how do things move in this whole film, heavy or light, with what kind of stop? One manner from the first shot to the last, or it looks as if several people had made it")):
    if not p.get(k):
        say(f'"{k}" is missing: {why}')
if l := [i + 1 for i, s in enumerate(shots) if not s.get("feel")]:
    say(f"shot {where(l)}: nobody feels anything here. Give it a feeling or take it out")
if l := [i + 1 for i, s in enumerate(shots) if not s.get("by") or re.search(r"\b(easing|ease|animation|animasyon|css|keyframes?)\b", s["by"], re.I)]:
    say(f'shot {where(l)}: who or what moves it? Name it in "by" and show it: what moves without a cause is a box that slides')
if l := [i + 1 for i, s in enumerate(shots) if i and s.get("link") not in ("but", "so")]:
    say(f'shot {where(l)}: tied to the one before it by neither "but" nor "so". Would anybody miss it?')
if l := [i + 1 for i, s in enumerate(shots) if i and not s.get("keeps")]:
    say(f'shot {where(l)}: what goes on from the shot before it ("keeps")? When nothing does, a film turns into a row of slides')
if l := [f"{i + 1} ({m[0]})" for i, s in enumerate(shots) if (m := re.search(WEAK, s.get("see", ""), re.I))]:
    say(f"shot {where(l)}: nothing comes or goes by itself. What drops, pulls, tears, pushes or opens it?")
for i in range(len(shots) - 1):
    a, b = shots[i], shots[i + 1]
    d = abs(SIZES.index(a["size"]) - SIZES.index(b["size"]))
    if d == 0 and a.get("angle", 0) == b.get("angle", 0) and not b.get("same"):
        say(f'shots {i + 1} and {i + 2} are both {a["size"]}: a cut wants two sizes of difference, or one and another angle ("angle": 30). If the camera runs on without a cut, say "same": true')
if len({s["size"] for s in shots}) < 3:
    say("fewer than three distances: distance is feeling, very near for a secret, very far for loneliness")
if len({s["light"] for s in shots}) < 2:
    say("one light for the whole film: at what hour does it begin, and at what hour does it end?")
if len(moves := {s.get("camera", "still") for s in shots}) < 2:
    say(f"the camera always does the same ({', '.join(moves)})")
if (n := sum(bool(re.search(r"\b(push\w*|zoom\w*|doll(y|ies)|moves?|dives?) (slowly )?in\b", s.get("camera", ""), re.I)) for s in shots)) > max(2, len(shots) / 2):
    say(f"the camera goes in {n} times in {len(shots)} shots: once it means something, always it is a habit")
if (n := sum(s["force"] >= 4 for s in shots)) > max(2, len(shots) / 3):
    say(f"{n} of {len(shots)} shots want to be strong (force 4 or 5): a third at most, or nothing arrives")
if l := [i + 1 for i, s in enumerate(shots) if len(re.findall(r"[,+;&]| and | then | ve | sonra ", s.get("camera", ""))) > 0]:
    say(f"shot {where(l)}: one movement of the camera and one event per shot are enough")
if p.get("moment"):
    m = at(p["moment"])
    k = max(i for i, s in enumerate(shots) if s["t"] <= m + 1e-6)
    if shots[k]["force"] < max(s["force"] for s in shots):
        say(f"the moment is shot {k + 1}, but another shot is stronger")
    if sum(s["force"] == shots[k]["force"] for s in shots) > 1:
        say(f"more than one shot has force {shots[k]['force']}: if everything is great, nothing is")
    if k and shots[k - 1]["force"] > 2:
        say(f"no breath before the moment: shot {k} should be quiet (force 1 or 2)")
    if not 0.35 <= m / SEC <= 0.85:
        say(f"the moment comes at {100 * m / SEC:.0f} % of the film: between 35 and 85 % there is time to wait for it and to feel it")
    if k and shots[k]["light"] == shots[k - 1]["light"]:
        say("the light does not notice the moment")
beats = [s["len"] for s in shots[:-1]]  # the last picture rests, whatever the rhythm was
if len(beats) > 3 and max(beats) < 1.35 * min(beats):
    say(f"every shot takes about {sum(beats) / len(beats):.1f} s, and the third one is already expected: try long, shorter, shorter still, a pause, the blow")
if p.get("proof") and not 0 <= at(p["proof"]) < SEC:
    say("the proof lies outside the film")
if shots[0]["force"] < 2:
    say("shot 1 is quiet: begin in the middle of an event")
if (n := sum(len(s.get("words", "").split()) for s in shots)) > 2.2 * SEC:
    say(f"{n} words in {SEC:g} s: what the picture shows, nobody has to say")
if shots[-1]["len"] < 1.5:
    say("the last shot is over before it has been seen")
print(f"plan         {len(shots)} shots, {SEC / len(shots):.1f} s each" + "".join(f"\n  << {b}" for b in bad))

# the storyboard
drawn = sorted(Path(sys.argv[2]).glob("*.png")) if len(sys.argv) > 2 else []
W, H = next(iter(FILM["shapes"].values()))
W, H = Image.open(drawn[0]).size if drawn else (W, H)
w = 250 if H > W else 340
most = 6 if H > W else 4
h, cols = w * H // W, -(-len(shots) // -(-len(shots) // most))  # full rows, never one shot alone in the last


# the letters that come with Pillow know no ş, ı or ü: take the film's own, or those of the computer
def letters():
    yield from sorted((ROOT / "node_modules/@expo-google-fonts" / FILM["fonts"].get("text", "-")).rglob("*400Regular.ttf"))
    for f in ("DejaVuSans.ttf", "LiberationSans-Regular.ttf", "NotoSans-Regular.ttf", "Arial Unicode.ttf", "Arial.ttf", "arial.ttf"):
        yield f


def load(size):
    for f in letters():
        try:
            return ImageFont.truetype(str(f), size)
        except OSError:
            pass
    return None


font, small, big = (load(z) or ImageFont.load_default(z) for z in (15, 13, 18))
if not load(13):  # nothing found: rather s than an empty box
    plain = lambda v: unicodedata.normalize("NFKD", v.replace("ı", "i")).encode("ascii", "ignore").decode() if isinstance(v, str) else v
    p["film"] = plain(p.get("film", ""))
    for s in shots:
        s.update({k: plain(s[k]) for k in ("see", "by", "link", "keeps", "feel", "sound", "words", "camera") if k in s})
text = 218
cell = h * (2 if drawn else 1) + text
rows = -(-len(shots) // cols)
im = Image.new("RGB", (cols * (w + 14) + 14, 150 + rows * (cell + 16)), "#F6F4EF")
d = ImageDraw.Draw(im)
d.text((14, 10), textwrap.shorten(p.get("film", ""), 150), fill="black", font=big)
# how strong it is over time: a film that is drawn as a flat line will feel like one
x0, x1, y0 = 14, im.width - 14, 128
X = lambda t: x0 + (x1 - x0) * t / SEC
for i, s in enumerate(shots):
    c = HOURS.get(s["light"], s["light"])
    d.rectangle((X(s["t"]), y0 - 16 * s["force"], X(s["t"] + s["len"]) - 2, y0), fill=c, outline="black")
    d.text((X(s["t"]) + 3, y0 + 2), str(i + 1), fill="black", font=small)
for i, s in enumerate(shots):
    x, y = 14 + i % cols * (w + 14), 150 + i // cols * (cell + 16)
    c = HOURS.get(s["light"], s["light"])
    dark = sum(int(c[k : k + 2], 16) for k in (1, 3, 5)) < 380
    ink = "white" if dark else "black"
    d.rectangle((x, y, x + w, y + h), fill=c, outline="black")
    # how large the hero stands in the picture
    r = min(w, h) * [1.1, 0.62, 0.36, 0.18, 0.07][SIZES.index(s["size"])]
    hero = Image.new("L", (w - 1, h - 1), 0)
    q = ImageDraw.Draw(hero)
    q.ellipse((w / 2 - r / 2, h * 0.5 - r * 0.75, w / 2 + r / 2, h * 0.5 + r * 0.25), fill=90)
    q.pieslice((w / 2 - r, h * 0.5 + r * 0.3, w / 2 + r, h * 0.5 + r * 2.3), 180, 360, fill=90)
    im.paste(ink, (x + 1, y + 1), hero)
    for k, line in enumerate(textwrap.wrap(s.get("see", ""), w // 8)[:7]):
        d.text((x + 8, y + 26 + 18 * k), line, fill=ink, font=font)
    d.text((x + 8, y + 5), f"{i + 1}  {s['t']:.1f} s  {s['len']:.1f} s long", fill=ink, font=small)
    d.text((x + 8, y + h - 20), f"{s['size']} · {s.get('camera', 'still')}"[: w // 7], fill=ink, font=small)
    if drawn and i < len(drawn):
        im.paste(Image.open(drawn[i]).convert("RGB").resize((w, h)), (x, y + h))
    y += h * (2 if drawn else 1) + 4
    for name, col in (("by", "#9A5B00"), ("link", "#B42318"), ("keeps", "#1D4ED8"), ("feel", "#0F766E"), ("sound", "#6D28D9"), ("words", "black")):
        if s.get(name):
            for line in textwrap.wrap(f"{name}: {s[name]}", w // 7)[:2]:
                d.text((x + 2, y), line, fill=col, font=small)
                y += 16
im.save(out)
