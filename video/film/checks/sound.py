# the sound as a picture, for whoever cannot listen: level of every part, spectrum of the mix, marks and spoken lines
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sound"))
from dsp import *
from PIL import Image, ImageDraw, ImageFont

out, WD, LEFT = sys.argv[1], 1500, 76
font = ImageFont.load_default(13)
mix = (
    np.frombuffer(
        subprocess.run(
            ["ffmpeg", "-v", "error", "-i", str(BUILD / "mix.wav"), "-f", "f32le", "-ac", "2", "-"],
            capture_output=True,
            check=True,
        ).stdout,
        np.float32,
    )
    .reshape(-1, 2)
    .T.astype(float)
)
parts = [
    ("voice", BUILD / "vox.npy", "#C2410C"),
    ("music", SHARED / "mus.npy", "#0F766E"),
    ("effects", BUILD / "sfx.npy", "#6D28D9"),
]
rows = [
    (n, np.load(f).astype(float), c)
    for n, f, c in parts
    if f.exists() and np.abs(np.load(f, mmap_mode="r")).max() > 0
]
rows.append(("mix", mix, "#111111"))
RH, SH = 64, 300
im = Image.new("RGB", (LEFT + WD, 24 + RH * len(rows) + SH + 22), "white")
d = ImageDraw.Draw(im)
X = lambda s: LEFT + s / DUR * WD
for i, (name, x, c) in enumerate(rows):  # loudest moment in every column, from -60 to 0 dB
    y0, a = 24 + RH * (i + 1), np.abs(x[:, :N]).max(0)
    k = np.linspace(0, len(a), WD + 1).astype(int)
    e = 20 * np.log10(np.array([a[k[j] : max(k[j] + 1, k[j + 1])].max(initial=0) for j in range(WD)]) + 1e-6)
    for j, v in enumerate(np.clip((e + 60) / 60, 0, 1) * (RH - 6)):
        d.line((LEFT + j, y0 - v, LEFT + j, y0), fill=c)
    d.text((4, y0 - RH // 2 - 8), name, fill=c, font=font)
f, t, Z = signal.stft(mix.mean(0), SR, nperseg=4096, noverlap=4096 - 1024)
Z = 20 * np.log10(np.abs(Z) + 1e-6)
fq = np.geomspace(16000, 40, SH)
Z = Z[np.clip((fq / f[1]).astype(int), 0, len(f) - 1)][
    :, np.clip((np.linspace(0, DUR, WD) / t[1]).astype(int), 0, Z.shape[1] - 1)
]
g = np.clip((Z + 95) / 70, 0, 1)[..., None]
top = 24 + RH * len(rows)
im.paste(Image.fromarray((255 * (1 - g) + np.array([20, 10, 60]) * g).astype(np.uint8)), (LEFT, top))
for q in (100, 1000, 10000):
    d.text((4, top + np.abs(fq - q).argmin() - 8), f"{q} Hz", fill="black", font=font)
for l in cues()["lines"]:
    if "voice" in l:
        d.rectangle((X(l["t"]), top + SH - 5, X(l["end"]), top + SH), fill="#C2410C")
for name, s in cues()["marks"].items():
    d.line((X(s), 18, X(s), top + SH), fill="#DC2626")
    d.text((X(s) + 3, 3), name, fill="#DC2626", font=font)
for s in range(0, int(DUR) + 1, max(1, round(DUR / 20))):
    d.text((X(s), top + SH + 4), f"{s}", fill="black", font=font)
im.save(out)
