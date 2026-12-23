# music for outside the film, after make.py sound: python3 make.py music
# The score without voice and effects comes for free. A loop (stories, a waiting screen, under someone's speech) and a
# signature (the name in a few notes, for the end of any video) are written here, from the tune and instruments of music.py.
from export import *

# def groove():
#     S = Stem(16 + 6)  # 16 seconds, and room to ring out
#     S.add(pluck(hz("A3")), 0.0, -22)
#     return S.out()

export(
    {
        "music": (FILM["name"], piece),
        # "loop": (FILM["name"] + " (loop)", lambda: loop(groove(), 16)),
        # "signature": (FILM["name"] + " (signature)", lambda: short(four_notes())),
    }
)
