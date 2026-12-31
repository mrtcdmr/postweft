# three notes that do not find their end; the open paper gives them the chord, the flight the whole tune, the leaf the last note
from orchestra import *

S = Stem(DUR)
OPEN, TURN, CLOSE = at("open"), at("turn"), at("close")
LEAF, B = CLOSE + 1.65, 0.5  # when the leaf has come down; one beat


def p(name, t, notes, dur=None, dB=-26, pan=0.0, h=0.4, force=0.5, seed=0):
    S.add(play(name, notes, dur, force=force, seed=seed), t, dB, pan, h=h)


def grow(x, a=0.1):  # from quiet to loud
    return x * np.linspace(a, 1, x.shape[-1])


# the question
for t, n in [(0.45, "A4"), (0.95, "D5"), (1.45, "E5")]:
    p("harp", t, n, dB=-25, force=0.35)

# the page is turned: everything that was missing rises out of it
S.add(grow(play("violins long", ["D4", "A4", "D5", "F#5"], 1.6)), OPEN + 0.55, -23, h=0.5)
S.add(grow(play("cellos long", ["D2", "A2"], 1.6)), OPEN + 0.55, -24, h=0.4)
for k, n in enumerate(["D4", "F#4", "A4", "D5", "E5", "F#5", "A5", "D6"]):
    p("harp", OPEN + 0.65 + k * 0.075, n, dB=-22, force=0.6, pan=-0.4 + 0.1 * k)
S.add(grow(hit("cymbal swell", 1.4)), TURN - 1.4, -27, h=0.5)

# the flight: four bars of two beats
for b, low, up in [(0, "D2", ["D4", "F#4", "A4"]), (2, "B1", ["D4", "F#4", "B4"]), (4, "G2", ["D4", "G4", "B4"]), (6, "A1", ["E4", "A4", "C#5"])]:
    t = TURN + b * B
    p("violins long", t, up, 1.15, dB=-23, force=0.7)
    p("cellos long", t, low, 1.1, dB=-22, force=0.7)
    p("contrabass pluck", t, low, dB=-21, force=0.8)
    p("contrabass pluck", t + B, mid(low) + 12, dB=-24)
    for i in range(4):
        p("harp", t + i / 2 * B, up[[0, 1, 2, 1][i]], dB=-27, pan=0.3 * (-1) ** i, seed=i)
for b, n, d in [(0, "A4", 0.45), (1, "D5", 0.45), (2, "E5", 0.45), (3, "F#5", 0.9), (4.5, "G5", 0.22), (5, "F#5", 0.45), (6, "E5", 0.45), (7, "C#5", 0.5)]:
    p("horn long", TURN + b * B, mid(n) - 12, d, dB=-20, force=0.75)
    p("flute long", TURN + b * B, n, d, dB=-24, force=0.6)

# the question again, and this time it is answered when the leaf touches the table
for t, n in [(CLOSE + 0.1, "A4"), (CLOSE + 0.6, "D5"), (CLOSE + 1.1, "E5"), (LEAF, "F#5")]:
    p("harp", t, n, dB=-23, force=0.4)
p("violins long", LEAF, ["D4", "A4"], 0.8, dB=-32, force=0.3)
save(SHARED / "mus.npy", silence(S.out()))
