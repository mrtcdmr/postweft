# the score. Write it for this product: this stub only ticks once a second, so that the build works.
# instruments.py has the instruments and Stem; at("turn") gives the second of a mark. Every language shares the score.
from instruments import *

S = Stem(DUR)
for k in range(int(DUR)):
    S.add(wood(1180 if k % 4 == 0 else 880, k), k, -34, r=0.3)
save(SHARED / "mus.npy", silence(S.out()))
