#!/usr/bin/env python3
"""One command for every step of the film:

  python3 make.py setup                 install the packages and the fonts named in film.json
  python3 make.py still 3.2             one full-size frame; several times give one sheet of small frames
  python3 make.py still 4..8            the same sheet, with every half second from 4 to 8
  python3 make.py draft                 the whole film small and at ten frames a second, before the full render: its pace,
                                        its words, its ground, and a sheet with both sides of every cut
  python3 make.py sound                 narration, score, effects, mix, and a picture of the sound
  python3 make.py music [loop …]        the music alone, as WAV and MP3: the score, a loop, a signature (after sound)
  python3 make.py picture [3 4 …]       all 5-second chunks, or only the ones whose picture changed
  python3 make.py master                join chunks and sound into out/<name>-<language>-<shape>.mp4
  python3 make.py check                 the same for the finished film, and odd frames, loudness, hiss, sync
  python3 make.py cover                 the cover image (PNG and JPG)
  python3 make.py build                 sound, picture, master, check and cover in one go
  python3 make.py pack                  the source of the film as a ZIP, without packages and finished files

Options: --lang tr|en|all   --shape wide|tall|all   -o FILE (still)   --crop x,y,w,h (still)
Without options the first language and the first shape of film.json are used."""

import argparse
import os
import shutil
import subprocess
import sys
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV = ROOT / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
if VENV.exists() and Path(sys.prefix).resolve() != (ROOT / ".venv").resolve():
    sys.exit(subprocess.run([str(VENV), __file__, *sys.argv[1:]]).returncode)
from config import CHUNK, FILM

SEC, FPS = FILM["seconds"], FILM["fps"]
OUT, PIC = ROOT / "out", ROOT / "picture"
CODE = dict(
    tr="tur",
    en="eng",
    de="deu",
    fr="fra",
    es="spa",
    it="ita",
    pt="por",
    ar="ara",
    ru="rus",
    az="aze",
    nl="nld",
    ja="jpn",
)


def run(*c, env=None, cwd=ROOT, quiet=False):
    r = subprocess.run(
        [str(q) for q in c], cwd=cwd, env={**os.environ, **(env or {})}, text=True, capture_output=quiet
    )
    if r.returncode:
        sys.exit((r.stdout or "") + (r.stderr or "") + f"\nstopped at: {' '.join(str(q) for q in c[:4])}")
    return r.stdout or ""


def spread(times):  # "4..8" stands for every half second from 4 to 8
    o = []
    for v in times:
        a, dots, b = v.partition("..")
        o += [f"{float(a) + i / 2:g}" for i in range(int((float(b) - float(a)) * 2) + 1)] if dots else [v]
    return o


class Version:
    def __init__(s, lang, shape):
        s.lang, s.shape, s.name = lang, shape, f"{lang}-{shape}"
        s.env = dict(FILM_LANG=lang, FILM_SHAPE=shape)
        s.file = OUT / f"{FILM['name']}-{s.name}.mp4"
        s.chunks = ROOT / "build" / s.name / "chunks"

    def py(s, f, *a, quiet=False):
        return run(sys.executable, "-B", f, *a, env=s.env, cwd=(ROOT / f).parent, quiet=quiet)

    def timing(s, quiet=True):
        return s.py(ROOT / "timing.py", quiet=quiet)

    def still(s, times, o):
        s.timing()
        o = Path(o or OUT / f"still-{s.name}.png").absolute()
        o.parent.mkdir(parents=True, exist_ok=True)
        run("node", PIC / "still.js", o, *times, env=s.env)
        print(o)

    def sound(s, score=True):
        s.timing(quiet=False)
        parts = ["voice.py", "sfx.py"] + ["music.py"] * score
        with ThreadPoolExecutor(3) as p:
            for r in p.map(lambda f: s.py(ROOT / "sound" / f, quiet=True), parts):
                print(r, end="")
        s.py(ROOT / "sound/mix.py")
        OUT.mkdir(exist_ok=True)
        s.py(ROOT / "checks/sound.py", o := OUT / f"{FILM['name']}-{s.lang}-sound.png")
        print("look at", o)

    def picture(s, only=(), draft=False):
        s.timing()
        box, env = (s.chunks.with_name("draft"), {**s.env, "FILM_DRAFT": "1"}) if draft else (s.chunks, s.env)
        box.mkdir(parents=True, exist_ok=True)
        total, size = round(SEC * FPS), CHUNK * FPS
        count = -(-total // size)
        if not only:
            for f in box.glob("*.mp4"):  # a shorter film must not keep old chunks
                f.unlink()

        def one(n):
            f = box / f"{n:03d}.mp4"
            t = f.with_suffix(".tmp.mp4")
            r = run("node", PIC / "render.js", n * size, min(total, (n + 1) * size), t, env=env, quiet=True)
            t.replace(f)
            print(r, end="", flush=True)

        with ThreadPoolExecutor(int(os.environ.get("FILM_JOBS") or min(8, os.cpu_count() or 4))) as p:
            list(p.map(one, [int(n) for n in only] or range(count)))

    def draft(s):  # is it full, does it move? Known in seconds, and before the sound is ready
        s.picture(draft=True)
        box, o = s.chunks.with_name("draft"), s.file.with_name(s.file.stem + "-draft.mp4")
        parts, mix = sorted(box.glob("[0-9][0-9][0-9].mp4")), ROOT / "build" / s.lang / "mix.wav"
        (box / "list.txt").write_text("".join(f"file '{f.name}'\n" for f in parts))
        OUT.mkdir(exist_ok=True)
        sound = ["-i", mix, "-c:a", "aac"] if mix.exists() else []
        src = ["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", box / "list.txt"]
        run(*src, *sound, "-c:v", "copy", "-t", SEC, o)
        s.look(o, max(0.5, SEC / 60), 0.5)

    def look(s, f, every, step, *more):  # runs the checks side by side; prints what they found and which pictures to look at
        sheet, cuts = (f.with_name(f"{f.stem}-{n}.png") for n in ("sheet", "cuts"))
        jobs = [*more, ("sheet.py", f, sheet, every), ("cuts.py", f, cuts), ("pace.py", f)]
        with ThreadPoolExecutor(4) as p:
            text = p.submit(run, "node", ROOT / "checks/text.js", step, env=s.env, quiet=True)
            body = p.submit(run, "node", ROOT / "checks/parts.js", env=s.env, quiet=True)
            found = "".join(p.map(lambda j: s.py(ROOT / "checks" / j[0], *j[1:], quiet=True), jobs))
            print(f"{s.name}\n{found}{body.result()}{text.result()}look at      {sheet}")
        if cuts.exists():
            print(f"             {cuts}")

    def master(s):
        parts, mix = sorted(s.chunks.glob("[0-9][0-9][0-9].mp4")), ROOT / "build" / s.lang / "mix.wav"
        if not parts or not mix.exists():
            sys.exit("nothing to join yet: run sound and picture first")
        OUT.mkdir(exist_ok=True)
        (s.chunks / "list.txt").write_text("".join(f"file '{f.name}'\n" for f in parts))
        # the picture is encoded once and kept: a new mix alone is joined in a second or two
        pic, sound = s.chunks / "joined.mp4", 320
        if not pic.exists() or pic.stat().st_mtime < max(f.stat().st_mtime for f in parts):
            src = ["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", s.chunks / "list.txt", "-an"]
            x = f"-c:v libx264 -preset medium -pix_fmt yuv420p -aq-mode 3 -g {FPS * 2}".split()
            x += "-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv".split()
            new = s.chunks / "joining.mp4"
            run(*src, *x, "-crf", "19", "-maxrate", "24M", "-bufsize", "48M", new)
            limit = FILM.get("max_mb", 95) * 1e6 - sound * 125 * SEC
            if new.stat().st_size > limit:  # too large: two passes that fit
                rate = int(limit * 8 / 1000 / SEC * 0.97)
                x += f"-b:v {rate}k -maxrate {rate * 3}k -bufsize {rate * 4}k -passlogfile".split() + [
                    s.chunks / "x264"
                ]
                run(*src, *x, "-pass", "1", "-f", "null", os.devnull)
                run(*src, *x, "-pass", "2", new)
            new.replace(pic)
        title = FILM.get("title", {}).get(s.lang, FILM["name"])
        tail = f"-map 0:v -map 1:a -c:v copy -c:a aac -b:a {sound}k -ar 48000 -movflags +faststart".split()
        tail += ["-t", SEC, "-metadata", f"title={title}", "-metadata:s:a:0", f"language={CODE.get(s.lang, 'und')}"]
        run("ffmpeg", "-v", "error", "-y", "-i", pic, "-i", mix, *tail, s.file)
        print(s.file)

    def check(s):
        s.timing()
        s.look(s.file, 1, 0.25, ("frames.py",), ("master.py", s.file))

    def cover(s):
        from PIL import Image

        s.timing()
        OUT.mkdir(exist_ok=True)
        o = s.file.with_name(s.file.stem + "-cover.png")
        run("node", PIC / "still.js", o, "--cover", env=s.env)
        Image.open(o).convert("RGB").save(o.with_suffix(".jpg"), quality=93, subsampling=0, optimize=True)
        print(o.with_suffix(".jpg"))


def setup():
    lack = [c for c in ("node", "npm", "ffmpeg", "ffprobe") if not shutil.which(c)]
    if lack:
        sys.exit(f"install these first: {', '.join(lack)}")
    if not VENV.exists():
        run(sys.executable, "-m", "venv", ROOT / ".venv")
    run(VENV, "-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", ROOT / "requirements.txt")
    fonts = [f"@expo-google-fonts/{f}" for f in sorted(set(FILM["fonts"].values()))]
    npm = [shutil.which("npm"), "install", "--no-audit", "--no-fund", "--loglevel=error"]
    if subprocess.run([*npm, *fonts], cwd=ROOT, stdout=subprocess.DEVNULL).returncode:
        sys.exit(
            f"npm failed. Are these Google Fonts names, in lower case with hyphens? {', '.join(FILM['fonts'].values())}"
        )
    print("ready")


def pack():
    skip = {"node_modules", ".venv", "build", "out", "__pycache__", ".git", ".DS_Store"}
    o = OUT / f"{FILM['name']}-source.zip"
    OUT.mkdir(exist_ok=True)
    files = [f for f in sorted(ROOT.rglob("*")) if f.is_file() and not skip & set(f.relative_to(ROOT).parts)]
    files = [f for f in files if f.name == ".gitignore" or not f.name.startswith(".")]  # nothing hidden, such as .env
    with zipfile.ZipFile(o, "w", zipfile.ZIP_DEFLATED) as z:
        for f in files:
            z.write(f, Path(ROOT.name) / f.relative_to(ROOT))
    print(f"{o}  ({len(files)} files, {o.stat().st_size / 1e6:.1f} MB)")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("step", choices="setup still draft sound music picture master check cover build pack".split())
    p.add_argument("what", nargs="*", help="times for still, chunk numbers for picture, names for music")
    p.add_argument("--lang", default=FILM["languages"][0])
    p.add_argument("--shape", default=next(iter(FILM["shapes"])))
    p.add_argument("-o")
    p.add_argument("--crop")
    a = p.parse_intermixed_args()
    if a.step in ("setup", "pack"):
        return setup() if a.step == "setup" else pack()
    if a.o and "all" in (a.lang, a.shape):
        sys.exit("-o names one file; leave it out to get one still per version")
    langs = FILM["languages"] if a.lang == "all" else [a.lang]
    shapes = list(FILM["shapes"]) if a.shape == "all" else [a.shape]
    if bad := [v for v in langs + shapes if v not in FILM["languages"] and v not in FILM["shapes"]]:
        sys.exit(f"film.json has no {bad[0]}")
    start = time.time()
    for lang in langs:
        for i, shape in enumerate(shapes):
            v = Version(lang, shape)
            if a.step in ("sound", "build") and i == 0:  # one sound for all shapes of a language
                v.sound(score=lang == langs[0])  # the languages share the score
            if a.step == "music" and lang == langs[0] and i == 0:
                v.py(ROOT / "sound/brand.py", *a.what)
            if a.step == "still":
                v.still(spread(a.what) + ([f"--crop={a.crop}"] if a.crop else []), a.o)
            if a.step == "draft":
                v.draft()
            if a.step in ("picture", "build"):
                v.picture(a.what)
            for k in ("master", "check", "cover"):
                if a.step in (k, "build"):
                    getattr(v, k)()
    if a.step != "still":
        print(f"{a.step}: {time.time() - start:.0f} s")


if __name__ == "__main__":
    main()
