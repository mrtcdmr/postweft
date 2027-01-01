# the score: the ball plays the tune by itself, one note for everything it hits (picture/scenes/world.js); the others join it one
# by one, everybody plays from the turn on, and at the end the tune comes back alone and ends in the logo. D major, 120 to the minute
from orchestra import *

S = Stem(DUR)
TURN, CLOSE, LOGO = at("turn"), at("close"), at("logo")


def put_(name, t, notes, dur=None, dB=-26, pan_=0.0, h=0.32, force=0.6, seed=0, **k):
    S.add(play(name, notes, dur, force=force, seed=seed, **k), t, dB, pan_, h=h)


def grow(x, a=0.15):  # from quiet to loud
    return x * np.linspace(a, 1, x.shape[-1])


# ---- alone: harp and a plucked string for every string it hits, bells for the bars
BALL = hits("ball")
TUNE = "A4 D5 F#5 A5 G5 F#5 E5 F#5 B4 G5 D5 E5 G5 A5 B5 C#6 E6".split()
put_("harp", 0.25, "A5", dB=-29, force=0.3)  # it hops out of its word
for k, (h, n) in enumerate(zip(BALL, TUNE)):
    t, side = h.t, 0.5 * h.pan
    put_("harp", t, n, dB=-18.5, pan_=side, force=0.75, h=0.4)
    if h.id == "bar":
        put_("glockenspiel", t, mid(n) + 12, dB=-25, pan_=side, h=0.4)
    else:
        put_("violins pluck", t, n, dB=-22, pan_=side, force=0.8, seed=k + 1)
        put_("violas pluck", t, mid(n) - 12, dB=-25, pan_=side, force=0.7, seed=k + 1)
for t, n in [(2, "D2"), (3, "A1"), (3.5, "C#2")]:
    put_("contrabass pluck", t, n, 0.9, dB=-25, force=0.7)

# ---- one by one: with every post somebody more
CH = {4: ("B1", ["F#3", "B3", "D4", "F#4"]), 5: ("G1", ["G3", "B3", "D4", "G4"]), 6: ("E2", ["G3", "B3", "E4", "G4"]), 7: ("A1", ["A3", "C#4", "E4", "G4"])}
for t0, (low, up) in CH.items():
    v = (t0 - 4) / 3
    for i in range(4):
        t = t0 + i * 0.25
        put_("cellos pluck" if i % 2 == 0 else "violas pluck", t, up[[0, 2, 1, 3][i]], dB=-28 + 3 * v, pan_=-0.3 + 0.6 * (i % 2), force=0.5 + 0.3 * v, seed=int(t * 4))
    for i in range(2):
        put_("contrabass pluck", t0 + i * 0.5, low if i == 0 else mid(low) + 12, dB=-22 + 1.5 * v, force=0.75, seed=i + 1)
put_("flute long", 4, "F#5", 0.5, -23, 0.25)
put_("flute long", 4.5, "B4", 0.5, -23, 0.25)
for t, a, b in [(5, "G5", "B4"), (5.5, "D5", "G4"), (6, "E5", "B4"), (6.5, "G5", "E5")]:
    put_("flute long", t, a, 0.5, -23, 0.25)
    put_("clarinet long", t, b, 0.5, -24, 0.4)
put_("horn long", 6, ["E3", "B3"], 1.0, -25, -0.3, force=0.5)
put_("horn long", 7, ["E3", "A3", "C#4"], 1.0, -23, -0.3, force=0.7)
for t, n in [(7, "A5"), (7.25, "B5"), (7.5, "C#6"), (7.75, "E6")]:
    put_("flute short", t, n, dB=-23, pan_=0.25)
    put_("violins short", t, mid(n) - 12, dB=-24, pan_=-0.2, seed=int(t * 4))
S.add(grow(play("timpani roll", "A2", 1.0, force=0.5)), 7, -23, h=0.3)
# the last string: deep, and everybody stops
for name, n, dB, f in [("contrabass pluck", "A1", -16, 1), ("cellos pluck", "A2", -18, 1), ("harp", "A2", -18, 0.9), ("timpani", "A2", -17, 0.8), ("piano", ["A1", "A2"], -21, 0.8)]:
    put_(name, 8, n, dB=dB, force=f)

# ---- everybody
B = TURN  # three bars of two seconds
CHORDS = [  # second, bass, middle, high
    (0, "D2", ["D4", "F#4", "A4"], ["A4", "D5", "F#5"]),
    (1, "D2", ["D4", "F#4", "A4"], ["A4", "D5", "F#5"]),
    (2, "B1", ["D4", "F#4", "B4"], ["B4", "D5", "F#5"]),
    (3, "G1", ["D4", "G4", "B4"], ["B4", "D5", "G5"]),
    (4, "E2", ["E4", "G4", "B4"], ["B4", "E5", "G5"]),
    (5, "A1", ["E4", "G4", "C#5"], ["C#5", "E5", "A5"]),
]
SONG = [(0, "F#5", 0.5), (0.5, "A5", 0.5), (1, "D6", 0.75), (1.75, "E6", 0.25), (2, "F#6", 0.5), (2.5, "D6", 0.5), (3, "B5", 0.5), (3.5, "D6", 0.5), (4, "E6", 0.5), (4.5, "B5", 0.25), (4.75, "D6", 0.25), (5, "C#6", 0.5), (5.5, "E6", 0.42)]
for t, n, d in SONG:
    put_("violins long", B + t, n, d, -18.5, -0.3, force=0.9)
    put_("violins long", B + t, mid(n) - 12, d, -20, -0.4, force=0.9, seed=2)
    put_("trumpet long", B + t, mid(n) - 12, d, -20.5, 0.3, force=0.85)
    put_("flute long", B + t, n, d, -25, 0.15)
    put_("glockenspiel", B + t, mid(n) + (0 if mid(n) > 88 else 12), dB=-29, pan_=0.2)
for t, low, middle, high in CHORDS:
    put_("horn long", B + t, middle, 0.96, -21, -0.15, force=0.85)
    put_("violas long", B + t, middle, 0.96, -25, 0.2, force=0.8)
    put_("trombone long", B + t, [mid(low) + 12, mid(low) + 19], 0.9, -22.5, 0.35, force=0.8)
    put_("tuba long", B + t, mid(low) + (12 if mid(low) < 28 else 0), 0.9, -21, 0.2, force=0.8)
    for i in range(8):  # strings that run: sixteenths
        n = [*middle, high[2]][[0, 2, 1, 3, 2, 1, 3, 2][i]]
        put_("violas short" if i % 2 else "violins short", B + t + i * 0.125, n, dB=-26 + 2.0 * (i % 4 == 0), pan_=(-0.35, 0.35)[i % 2], force=0.75 + 0.2 * (i % 4 == 0), seed=int(t * 8) + i + 1, h=0.22)
    for i in range(4):
        put_("cellos short", B + t + i * 0.25, mid(low) + (24 if i % 2 else 12), dB=-22, pan_=0.25, force=0.85, seed=int(t * 4) + i + 1, h=0.25)
        if i % 2 == 0:
            put_("contrabass short", B + t + i * 0.25, mid(low), dB=-20, pan_=0.3, force=0.9, seed=i + 1, h=0.25)
for t, n, f, dB in [(0, "D2", 1, -16), (0.75, "A2", 0.6, -22), (1, "D2", 0.8, -19), (1.75, "A2", 0.6, -22), (2, "B2", 0.95, -17.5), (3, "G2", 0.9, -18), (3.75, "D2", 0.6, -22), (4, "E2", 0.95, -17.5), (5, "A2", 0.95, -17)]:
    put_("timpani", B + t, n, dB=dB, force=f)
for t, f, dB in [(0, 1, -14.5), (2, 0.9, -17), (3, 0.7, -20), (4, 0.9, -17)]:
    S.add(hit("bass drum", force=f), B + t, dB, h=0.3)
for i in range(24):  # a march: strong, light, light, light
    if i % 4 != 0 and i % 8 != 5:
        S.add(hit("snare", force=0.75 if i % 4 == 2 else 0.4, seed=i + 1), B + i * 0.25, -23 if i % 4 == 2 else -29, 0.1, h=0.2)
for i in range(12):  # light between the beats
    S.add(hit("tambourine", force=0.5, seed=i + 1), B + 0.25 + i * 0.5, -29, 0.35, h=0.2)
S.add(grow(hit("snare roll", 1.0, force=0.6), 0.2), B + 5, -24, 0.1, h=0.2)
S.add(grow(play("timpani roll", "A2", 0.95, force=0.8), 0.2), B + 5, -20, h=0.3)
for t, dB in [(0, -18), (2, -23), (4, -21)]:
    S.add(hit("crash", force=0.9 if t == 0 else 0.6, seed=int(t) + 1), B + t, dB, -0.1, h=0.3)
S.add(hit("cymbal swell", 1.5), CLOSE - 1.55, -22, 0.1, h=0.3)
# a harp that runs up into the end
for i, n in enumerate("A4 B4 C#5 D5 E5 F#5 G5 A5 B5 C#6 D6 E6 F#6 G6".split()):
    put_("harp", CLOSE - 0.6 + i * 0.04, n, dB=-27 + 0.3 * i, pan_=-0.4 + 0.06 * i, force=0.6)

# ---- alone again: the thread goes through the warp, and the last note is the point of the logo
for t, n in [(CLOSE, "A4"), (CLOSE + 0.5, "D5"), (CLOSE + 1, "F#5"), (CLOSE + 1.25, "A5")]:
    put_("harp", t, n, dB=-18, force=0.75, h=0.45)
    put_("violins pluck", t, n, dB=-23, force=0.7, h=0.4)
put_("harp", LOGO, ["D3", "A3", "D4", "F#4", "A4", "D5"], dB=-18, force=0.8, h=0.45)
put_("harp", LOGO, "D6", dB=-19, force=0.8, h=0.45)
put_("glockenspiel", LOGO, "D7", dB=-25, h=0.5)
put_("contrabass pluck", LOGO, "D2", 1.6, dB=-21, force=0.9)
S.add(hit("triangle", force=0.6), LOGO, -31, 0.2, h=0.4)
for name, notes, dB, side in [("violins long", ["A4", "D5", "F#5"], -24, -0.3), ("violas long", ["F#4"], -27, 0.2), ("cellos long", ["D3", "A3"], -24, 0.3), ("contrabass long", ["D2"], -25, 0.3), ("horn long", ["A3", "D4"], -28, -0.2)]:
    x = play(name, notes, DUR - LOGO - 0.6, force=0.35, soft=True, let=0.6)
    n = x.shape[1]
    S.add(x * np.interp(np.arange(n) / SR, [0, 0.5, 1.4, n / SR], [0.35, 1, 0.75, 0.25]), LOGO, dB, side, h=0.5)
for t, n in [(LOGO + 0.5, "F#5"), (LOGO + 1, "A5"), (LOGO + 1.5, "D6")]:  # the lines under the name
    put_("harp", t, n, dB=-25, force=0.45, h=0.5)
out = S.out()
k = int(0.7 * SR)
out[:, -k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
save(SHARED / "mus.npy", silence(out))
