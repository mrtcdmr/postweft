# The director's brief: brief.py [file]. The idea is chosen; now somebody who was not there has to see the film by reading.
# Without a brief.md it writes one with the questions; with one it says what nobody could draw from it. The sections are told apart
# by their order, so the headings may be in any language. Short enough that the user really reads it before anything is built.
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import FILM, LANG, ROOT

ASK = [  # heading and question in English, heading and question in Turkish
    ("The film", "One sentence: who does what, and what comes of it that nobody expected?", "Film", "Tek cümle: kim ne yapıyor, bundan beklenmedik ne çıkıyor?"),
    ("The secret", "What must the viewers not notice, and until which second? What do they take it for until then?", "Sır", "İzleyici neyi, kaçıncı saniyeye kadar fark etmemeli? O ana kadar onu ne sanıyor?"),
    ("The wait", "What builds up before the turn, seen and heard? How many seconds is it silent?", "Bekleyiş", "Dönüşten önce ne birikiyor; ne görünüyor, ne duyuluyor? Kaç saniye sessiz?"),
    ("The blow", "What happens in one and the same frame? What is the cause, what answers at once, what is its sound?", "Patlama", "Aynı karede neler oluyor? Sebep ne, ona hemen ne cevap veriyor, sesi ne?"),
    ("What follows", "Where does the camera go? Who reacts, and in which order?", "Sonuç", "Kamera nereye gidiyor? Kim, hangi sırayla tepki veriyor?"),
    ("The last picture", "What is standing where, and on what? Which words, and who says them? Where is the name?", "Son görüntü", "Ne nerede, neyin üstünde duruyor? Hangi sözler var, onları kim söylüyor? Ad nerede?"),
    ("Where the care goes", "Which one or two things are drawn most richly? Three details of each that one can see.", "Özen", "En özenli çizilecek bir iki şey hangisi? Her birinin görülebilen üç ayrıntısı."),
    ("The hardest moment", "What is built first, because the film stands or falls with it? What has to touch, come out of or rest on what?", "En zor an", "Film neyle ayakta duruyor, yani önce ne yapılacak? Ne neye değmeli, nereden çıkmalı, nereye yaslanmalı?"),
    ("Not in this film", "What would be the easy way out? Which trick of the film before is not repeated?", "Bu filmde yok", "Kolaya kaçmak ne olurdu? Önceki filmin hangi numarası tekrarlanmıyor?"),
]
# praise instead of a picture, and decisions that were put off
VAGUE = r"\b(dynamic(ally)?|modern|cinematic|stunning|impressive|sleek|seamless(ly)?|eye-catching|engaging|premium|dinamik|sinematik|etkileyici|çarpıcı|şık|göz alıcı|akıcı|estetik)\b"
OPEN = r"\b(maybe|perhaps|something like|some kind of|possibly|tbd|belki|gibi bir şey|bir tür|olabilir|duruma göre)\b"

f = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "brief.md"
tr = LANG == "tr"
if not f.exists():
    title = FILM.get("title", {}).get(LANG) or FILM["name"]
    f.write_text(f"# {title}\n\n" + "\n".join(f"## {q[2 if tr else 0]}\n\n{q[3 if tr else 1]}\n" for q in ASK), encoding="utf-8")
    sys.exit(print(f"brief        {f.name} has its questions now. Write the answers in their place, in the language of the user, then run this again"))

parts = [(head.strip(), body.strip()) for head, body in re.findall(r"^## +(.+?)\n(.*?)(?=^## |\Z)", f.read_text(encoding="utf-8"), re.M | re.S)]
if len(parts) != len(ASK):
    sys.exit(f"brief        << {f.name} has {len(parts)} sections instead of {len(ASK)}: {', '.join(q[0] for q in ASK)}. \"None, because …\" is an answer, an empty place is not")
bad, words = [], sum(len(b.split()) for _, b in parts)
asked = {q[i] for q in ASK for i in (1, 3)}
for (head, body), (name, *_) in zip(parts, ASK):
    if not body or body in asked:
        bad.append(f"{head}: nothing is written here yet")
        continue
    if name != ASK[-1][0] and (m := re.search(VAGUE, body, re.I)):
        bad.append(f'{head}: "{m[0]}" is praise, nobody can draw it. What does one see or hear instead?')
    if m := re.search(OPEN, body, re.I):
        bad.append(f'{head}: "{m[0]}" is not decided yet. Decide it; the user can say no')
    if name in ("The secret", "The wait") and not re.search(r"\d", body) and not re.match(r"(none|yok)\b", body, re.I):
        bad.append(f"{head}: in seconds, please: until when, or for how long?")
if not bad and words < 110:
    bad.append(f"{words} words: somebody who was not there would have to invent the rest")
if words > 450:
    bad.append(f"{words} words: nobody reads that much before saying yes. What belongs to single shots goes into plan.json")
print(f"brief        {words} words" + "".join(f"\n  << {b}" for b in bad))
if not bad:
    print("             show it to the user as it is and wait for a yes, unless they left the film to you; then plan.json")
