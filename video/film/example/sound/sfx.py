# paper on wood, a page, three things that stand up, the air of the flight, a leaf
from players import *

S = Stem(DUR)
OPEN, TURN, CLOSE = at("open"), at("turn"), at("close")

S.add(paper(0.9, 3, 3800), 0.0, -23, 0.3)
S.add(thud(90, 2, 0.3), 0.98, -30, 0.1)
S.add(paper(0.25, 5), 1.05, -31, 0.3)

S.add(paper(0.35, 8), OPEN + 0.02, -27, 0.4)
S.add(paper(0.7, 9, 6500), OPEN + 0.3, -21, 0.0)
S.add(whoosh(0.9, 250, 2400, seed=4), OPEN + 0.35, -27)
for k, t in enumerate((0.65, 0.79, 0.93)):  # sun, hills, town
    S.add(paper(0.18, 20 + k, 7000), OPEN + t, -23, -0.3 + 0.3 * k)
    S.add(wood(300 + 90 * k, k), OPEN + t + 0.1, -25, -0.3 + 0.3 * k)

S.add(whoosh(1.0, 200, 1800, seed=7), TURN - 0.6, -25)
air = wind(CLOSE - TURN + 0.15, 3)
S.add(air * np.hanning(air.shape[-1]), TURN, -34)

S.add(paper(0.12, 31, 7000), CLOSE + 1.65, -27, 0.2)
save(BUILD / "sfx.npy", silence(S.out()))
