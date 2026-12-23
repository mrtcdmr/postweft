# sound effects, placed on the marks of film.json and on the words of the script. Stub: one knock on every mark.
from instruments import *
from config import MARKS

L = lines()  # id -> [start, end, [word, from, to], ...]
S = Stem(DUR)
for k, t in enumerate(MARKS.values()):
    S.add(drum(90, 0.9, 13, 0.5, k, 0.5), t, -24, r=0.2)
save(BUILD / "sfx.npy", silence(S.out()))
