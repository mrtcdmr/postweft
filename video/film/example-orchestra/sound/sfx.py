# what is heard of the things themselves: the ball, the cards that turn over, the paper that tears, the rain on the letters
from orchestra import *

S = Stem(DUR)
TURN, CLOSE, LOGO = at("turn"), at("close"), at("logo")
S.add(pop(620), 0.25, -27, -0.2, r=0.2)
for h in hits("ball"):  # the ball itself, under the string it plays
    if h.id == "string":
        S.add(wood(720, h.i, 70), h.t, -31, 0.5 * h.pan, r=0.25)
for k, t in enumerate(h.t for h in hits("ball") if h.id == "post"):  # a post turns over
    S.add(thud(120, k, 0.4), t, -25, (-0.25, 0.25, -0.25)[k], r=0.25)
    S.add(whoosh(0.42, 500, 2600, 0.45, 0.5, k), t + 0.02, -31, (-0.25, 0.25, -0.25)[k], r=0.2)
    S.add(paper(0.2, k), t + 0.4, -30, (-0.25, 0.25, -0.25)[k], r=0.2)
for k in range(9):  # the text writes itself
    S.add(key(k, 0.6), 4.2 + k * 0.06, -37, -0.25)
# the last string gives way, throws the ball up, and it comes back through the paper
S.add(whoosh(0.32, 260, 1500, 0.8, 0.4, 5), at("up") + 0.12, -27, h=0.2)
S.add(whoosh(0.3, 3000, 300, 0.9, 0.35, 7), TURN - 0.3, -30)
S.add(thud(60, 3, 0.7), TURN, -20, r=0.2)
for k in range(5):
    S.add(paper(0.3, 20 + k, 7000), TURN + 0.02 + k * 0.075, -23 - k, -0.3 + 0.15 * k, r=0.25)
S.add(crackle(0.55, 4, 60), TURN + 0.03, -27, r=0.2)
# ideas rain: every hit is a note of the chord of the moment, struck where it is seen
SCALE = ["D4", "F#4", "A4", "B4", "D5", "E5", "F#5", "A5", "B5", "D6"]
last = -1
for h in hits("rain"):
    if h.t > TURN + 2 or h.t - last < 0.03 or h.force < 0.12:
        continue
    last = h.t
    n = SCALE[int(min(9, max(0, (h.pan + 1) * 5)))]
    if h.y < 1150:
        S.add(play("marimba", n), h.t, -25 + 0.6 * h.db, h.pan * 0.7, h=0.2)
    else:
        S.add(play("violins pluck", n, force=0.5 + 0.4 * h.force, seed=h.i + 1), h.t, -24 + 0.6 * h.db, h.pan * 0.7, h=0.2)
# the phone: a swoosh as it comes, a tick when the feed moves on, a pop for every heart
S.add(whoosh(0.4, 300, 2200, 0.4, 0.5, 9), TURN + 1.86, -27, r=0.2)
for k in range(4):
    t = TURN + 2 + k * 0.5
    S.add(whoosh(0.16, 900, 3200, 0.4, 0.5, 30 + k), t, -31, r=0.15)
    S.add(pop(480 + 60 * k), t + 0.16, -25, r=0.2)
# the wall of posts turns over in rings, then flies together
for k in range(10):
    S.add(paper(0.16, 40 + k), TURN + 4 + 0.05 + k * 0.085, -28, -0.5 + 0.11 * k, r=0.2)
for k in range(7):
    S.add(paper(0.16, 60 + k), TURN + 5 + 0.05 + k * 0.08, -30, 0.5 - 0.15 * k, r=0.2)
S.add(whoosh(0.7, 400, 3400, 0.86, 0.5, 12), CLOSE - 0.66, -24, r=0.2)
S.add(pop(300), CLOSE - 0.02, -26, r=0.3)
S.add(whoosh(0.5, 300, 1500, 0.4, 0.6, 14), LOGO + 0.24, -33, r=0.2)
save(BUILD / "sfx.npy", silence(S.out()))
