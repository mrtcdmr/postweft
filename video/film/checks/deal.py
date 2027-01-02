# Three starting points that nobody would choose first: deal.py [how many]
# Asked for three ideas, everybody finds the same one three times. So the cards are dealt: each has another way of telling, another
# door into the idea and another place in the brand to begin with. An idea that grows out of a card has to fit this product alone;
# a card that gives nothing after ten honest minutes may be thrown away, for the next deal (it remembers what was on the table).
import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import ROOT

WAYS = {  # the "way" of plan.json: what sort of film it is, whatever it is about
    "case": "one real task of one person, from the question to the result; the camera does the explaining",
    "one shot": "a single picture that slowly becomes another one; no cut at all",
    "joke": "a small figure with a serious problem; the product stays straight-faced",
    "words": "the words are the picture, and each one does what it means",
    "collection": "many real results, cut to a rhythm until they become one thing",
    "stillness": "long calm, one cause that breaks it, calm again, but not the same calm",
    "chain": "one thing sets off the next, from the first second to the name",
    "letter": "somebody speaks to one person, and we see what they do not say",
    "trial": "the promise is put to the test in front of us, and it nearly fails",
}
DOORS = [
    "let it happen to the film itself", "take the figure of speech literally", "let somebody else tell it: the thing, the loser, the one who waits",
    "turn it round: time, cause, size, who is the strong one", "tie your hands: one object, one word, one place, almost no light",
    "show the world without it, piece by piece", "do to the viewers what the product does",
]
BRAND = [
    "the shape of the logo: what thing or movement does it look like?", "the one control that people touch", "the material the product is full of: receipts, songs, parcels, maps",
    "its verb, done by something you can hold", "the picture of the moment in which it has worked", "the way it talks: read its buttons aloud", "what its colours mean there: on, mine, new, wrong",
    "what this brand would never do", "the place and the hour at which somebody needs it", "the sound it makes, or the one it makes stop",
]


def main():
    n = min(len(DOORS), max(1, int(sys.argv[1]))) if len(sys.argv) > 1 else 3
    memory = ROOT / "deal.json"
    old = json.loads(memory.read_text(encoding="utf-8")) if memory.exists() else []
    cards = list(zip(*(deal(list(q), [c[i] for c in old], n) for i, q in enumerate((WAYS, DOORS, BRAND)))))
    memory.write_text(json.dumps(old + cards, ensure_ascii=False, indent=1), encoding="utf-8")
    for k, (way, door, brand) in enumerate(cards, 1):
        print(f"card {k}\n  way of telling   {way}: {WAYS[way]}\n  door             {door}\n  begin with       {brand}")
    print("one idea for each card, in one sentence that says what happens; then the tests in directing.md")


def deal(all_, seen, n):  # what has been on the table least often comes first, in a new order every time
    random.shuffle(all_)
    return sorted(all_, key=seen.count)[:n]


if __name__ == "__main__":
    main()
