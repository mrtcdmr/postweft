#!/usr/bin/env python3
"""One command for every step of the film:

  python3 make.py setup                 install the packages and the fonts named in film.json
  python3 make.py deal                  before the ideas: three cards, each with another way of telling, another door and another
                                        place in the brand to begin with; every call deals new ones
  python3 make.py plan [drawn]          the film on paper, before anything is drawn: what a director would object to in plan.json,
                                        and a storyboard; "drawn" puts the pictures of the film under the wishes
  python3 make.py still 3.2             one full-size frame; several times give one sheet of small frames
  python3 make.py still 4..8            the same sheet, with every half second from 4 to 8
  python3 make.py looks [paper chalk …] one small scene in the ready looks (paper, poster, black, sticker, chalk, blueprint, print,
                                        thread), to choose the world of the film
  python3 make.py preview               the film in your browser while you make it: follows every file you save, plays with the
                                        sound; --lang all --shape all to choose there, --host for others in your network
  python3 make.py draft                 the whole film small and at ten frames a second, before the full render: its pace,
                                        its words, its ground, and a sheet with both sides of every cut
  python3 make.py viewers               a folder for somebody who knows nothing about the film: its pictures and seven questions
  python3 make.py sound                 narration, score, effects, mix, and a picture of the sound
  python3 make.py music [loop …]        the music alone, as WAV and MP3: the score, a loop, a signature (after sound)
  python3 make.py picture [3 4 …]       all 5-second chunks, or only the ones whose picture changed
  python3 make.py master                join chunks and sound into out/<name>-<language>-<shape>.mp4
  python3 make.py check                 the same for the finished film, and odd frames, loudness, hiss, sync
  python3 make.py cover                 the cover image (PNG and JPG)
  python3 make.py build                 sound, picture, master, check and cover in one go
  python3 make.py pack                  the source of the film as a ZIP, without packages and finished files

  python3 make.py add transitions       more tools for this film, each only when it needs them:
                                        transitions, three (things with depth), physics
  python3 make.py transitions 8.7 paper ready-made transitions on your own cut at that second, by name or by a word such as
                                        paper, ink, light, 3d; without a word a mixed choice

For a film with a recorded person:
  python3 make.py recording talk.mov    the first look at a video in assets/: old cuts, pauses, noise, a sheet of pictures
  python3 make.py words talk FILE       where every word is, as lines for the script: FILE is a transcript with word times,
                                        or a text with a new row wherever the speaker breathes. --tight (transcript only):
                                        without "um", "ııı" and dead air, one line right after the other
  python3 make.py cutout                cuts the person out ("cutout": true); draft, picture and build do it by themselves
  python3 make.py strip 35.2 36.1       every single picture of the finished film between two seconds

Options: --lang tr|en|all   --shape wide|tall|all   --opening NAME|all   -o FILE (still)   --crop x,y,w,h (still)
Without options the first language, the first shape and the first opening of film.json are used."""

import argparse
import json
import os
import re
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
from config import CHUNK, FILM, OPENINGS, at

SEC, FPS = FILM["seconds"], FILM["fps"]
OUT, PIC = ROOT / "out", ROOT / "picture"
ADD = {  # make.py add: npm packages with the versions this kit was tried with; package.json then remembers them
    "transitions": ["gl-transitions@3.9.0", "playwright"],
    "three": ["three@0.188.0", "playwright"],
    "physics": ["@dimforge/rapier2d-deterministic-compat@0.21.0"],
}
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
    def __init__(s, lang, shape, opening=""):
        s.tag = f"-{opening}" if opening and opening != OPENINGS[0] else ""
        s.lang, s.shape, s.name = lang, shape, f"{lang}-{shape}{s.tag}"
        s.env = dict(FILM_LANG=lang, FILM_SHAPE=shape, FILM_OPENING=opening)
        s.file = OUT / f"{FILM['name']}-{s.name}.mp4"
        s.work = ROOT / "build" / (lang + s.tag)
        s.chunks = ROOT / "build" / s.name / "chunks"
        s.film = Version(lang, shape, OPENINGS[0]) if s.tag else None  # the version that this one is another opening of

    def py(s, f, *a, quiet=False):
        return run(sys.executable, "-B", f, *a, env=s.env, cwd=(ROOT / f).parent, quiet=quiet)

    def timing(s, quiet=True):
        if FILM.get("clips"):
            s.py(ROOT / "clips.py")
        return s.py(ROOT / "timing.py", quiet=quiet)

    def cutout(s, *times):  # the recorded person without the room; a still only needs its own moments
        if not any(c.get("cutout") for c in FILM.get("clips", {}).values()):
            return
        if subprocess.run([sys.executable, "-c", "import cv2, ai_edge_litert"], capture_output=True).returncode:
            if not VENV.exists():
                sys.exit("run python3 make.py setup first")
            print("installing what cutting out needs (once)", flush=True)
            run(VENV, "-m", "pip", "install", "-q", "--disable-pip-version-check", "opencv-python-headless>=4.10", "ai-edge-litert>=1.3")
        s.py(ROOT / "cutout.py", *times)

    def still(s, times, o):
        s.timing()
        s.cutout(*[at(t) for t in times if not t.startswith("--")])
        o = Path(o or OUT / f"still-{s.name}.png").absolute()
        o.parent.mkdir(parents=True, exist_ok=True)
        run("node", PIC / "still.js", o, *times, env=s.env)
        print(o)

    def plan(s, what):  # is it a film on paper already?
        OUT.mkdir(exist_ok=True)
        o, box = OUT / f"{FILM['name']}-plan.png", ROOT / "build" / s.name / "plan"
        if what and what != ["drawn"]:
            sys.exit("python3 make.py plan, or: python3 make.py plan drawn")
        if what and (ROOT / "plan.json").exists():
            s.timing()
            s.cutout()
            shutil.rmtree(box, ignore_errors=True)
            box.mkdir(parents=True)
            t = [at(q["at"]) for q in json.loads((ROOT / "plan.json").read_text(encoding="utf-8"))["shots"]] + [SEC]
            with ThreadPoolExecutor(3) as p:  # each shot when it has been on for two thirds of its time
                list(p.map(lambda i: run("node", PIC / "still.js", box / f"{i:02d}.png", f"{t[i] + (t[i + 1] - t[i]) * 0.65:.3f}", env=s.env), range(len(t) - 1)))
        print(s.py(ROOT / "checks/plan.py", o, *[box] * bool(what), quiet=True), end="")
        if not (ROOT / "brief.md").exists():
            print("  << there is no brief.md: python3 make.py brief. Shots are easy to change, the film they belong to is not")
        print("look at", o)

    def viewers(s):  # somebody who has never heard of the film, and must not hear of it either
        f = s.file if s.file.exists() else s.file.with_name(s.file.stem + "-draft.mp4")
        if not f.exists():
            sys.exit("nothing to show yet: python3 make.py draft")
        s.timing()
        box = OUT / f"viewers-{s.name}"
        shutil.rmtree(box, ignore_errors=True)
        box.mkdir(parents=True)
        s.py(ROOT / "checks/viewers.py", f, box)
        print(f"give {box} to somebody who knows nothing about the film")

    def through(s, what):  # which transition suits this cut? A sheet of them, drawn on it
        s.timing()
        s.cutout(at(what[0]) - 0.02, at(what[0]) + 1.2)
        OUT.mkdir(exist_ok=True)
        o = OUT / f"transitions-{s.name}.png"
        run("node", PIC / "through_sheet.js", o, *what, env=s.env)
        print(f"look at {o}")

    def looks(s, what):  # the same scene in every look: in which world does this film play?
        s.timing()
        OUT.mkdir(exist_ok=True)
        o = OUT / f"looks-{s.name}.png"
        run("node", PIC / "looks_sheet.js", o, *what, env=s.env)
        print(f"look at {o}")

    def sound(s, score=True):
        s.timing(quiet=False)
        if falls():
            run("node", PIC / "hits.js", env=s.env)  # the moments at which something lands
        parts = ["voice.py", "sfx.py"] + ["music.py"] * score
        with ThreadPoolExecutor(3) as p:
            for r in p.map(lambda f: s.py(ROOT / "sound" / f, quiet=True), parts):
                print(r, end="")
        s.py(ROOT / "sound/mix.py")
        OUT.mkdir(exist_ok=True)
        s.py(ROOT / "checks/sound.py", o := OUT / f"{FILM['name']}-{s.lang}{s.tag}-sound.png")
        print("look at", o)

    def picture(s, only=(), draft=False):
        s.timing()
        s.cutout()
        box, env = (s.chunks.with_name("draft"), {**s.env, "FILM_DRAFT": "1"}) if draft else (s.chunks, s.env)
        box.mkdir(parents=True, exist_ok=True)
        total, size = round(SEC * FPS), CHUNK * FPS
        count = -(-total // size)
        if not only:
            for f in box.glob("*.mp4"):  # a shorter film must not keep old chunks
                f.unlink()
        if s.film and not only:
            only = range(count - len(s.share(draft)))

        def one(n):
            f = box / f"{n:03d}.mp4"
            t = f.with_suffix(".tmp.mp4")
            r = run("node", PIC / "render.js", n * size, min(total, (n + 1) * size), t, env=env, quiet=True)
            t.replace(f)
            print(r, end="", flush=True)

        with ThreadPoolExecutor(int(os.environ.get("FILM_JOBS") or min(8, os.cpu_count() or 4))) as p:
            list(p.map(one, [int(n) for n in only] or range(count)))

    def share(s, draft=False):  # after its opening this is the same film: take the chunks that are there already
        size = "draft" if draft else "chunks"
        box, have = (v.chunks.with_name(size) for v in (s, s.film))
        names = [f"{n:03d}.mp4" for n in range(-(-round(at(FILM["openings"]["until"]) * 1000) // (CHUNK * 1000)), -(-round(SEC * 1000) // (CHUNK * 1000)))]
        if lack := [n for n in names if not (have / n).exists()]:
            step = "draft" if draft else "picture"
            sys.exit(f"{s.film.name} comes first, {s.name} takes {', '.join(lack)} from it: python3 make.py {step}")
        for n in names:
            if (box / n).exists() and (box / n).stat().st_mtime == (have / n).stat().st_mtime:
                continue
            (box / n).unlink(missing_ok=True)
            shutil.copy2(have / n, box / n)
        return names

    def draft(s):  # is it full, does it move? Known in seconds, and before the sound is ready
        s.picture(draft=True)
        box, o = s.chunks.with_name("draft"), s.file.with_name(s.file.stem + "-draft.mp4")
        parts, mix = sorted(box.glob("[0-9][0-9][0-9].mp4")), s.work / "mix.wav"
        (box / "list.txt").write_text("".join(f"file '{f.name}'\n" for f in parts))
        OUT.mkdir(exist_ok=True)
        sound = ["-i", mix, "-c:a", "aac"] if mix.exists() else []
        src = ["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", box / "list.txt"]
        run(*src, *sound, "-c:v", "copy", "-t", SEC, o)
        s.look(o, max(0.5, SEC / 60), 0.5, draft=True)

    def blows(s):  # does the finger touch it? The moments of "sync" very near, drawn now, without the film
        s.timing()
        s.cutout(*[q for m in FILM.get("sync", []) for q in (max(0, at(m) - 0.2), at(m), at(m) + 0.07)])
        OUT.mkdir(exist_ok=True)
        o = OUT / f"{s.file.stem}-blows.png"
        print(s.py(ROOT / "checks/blows.py", "--drawn", o, quiet=True), end="")
        print(f"look at {o}" if o.exists() else 'no blow to show: name what is pressed, cut or struck in film.json "sync"')

    def look(s, f, every, step, *more, draft=False):  # runs the checks side by side; prints what they found and which pictures to look at
        sheet, cuts, blows = (f.with_name(f"{f.stem}-{n}.png") for n in ("sheet", "cuts", "blows"))
        eye = f.with_name(f"{f.stem}-direct.png")
        jobs = [*more, ("sheet.py", f, sheet, every), ("cuts.py", f, cuts), ("blows.py", "--drawn" if draft else f, blows), ("pace.py", f), ("direct.py", f, eye)]
        if (s.work / "speech.json").exists() and (s.work / "vox.npy").exists():
            jobs.append(("person.py", f))
        with ThreadPoolExecutor(4) as p:
            land = p.submit(run, "node", PIC / "hits.js", "--check", env=s.env, quiet=True) if falls() else None
            text = p.submit(run, "node", ROOT / "checks/text.js", step, env=s.env, quiet=True)
            body = p.submit(run, "node", ROOT / "checks/parts.js", env=s.env, quiet=True)
            found = "".join(p.map(lambda j: s.py(ROOT / "checks" / j[0], *j[1:], quiet=True), jobs))
            print(f"{s.name}\n{s.same()}{found}{land.result() if land else ''}{body.result()}{text.result()}look at      {sheet}")
        for o in (cuts, blows, eye):
            if o.exists():
                print(f"             {o}")

    def same(s):  # is it really the same film once the opening is over? Its chunks after that come from there
        if not s.film:
            return ""
        t = at(FILM["openings"]["until"])
        times = [t + 1 / FPS, t + 0.2, t + 0.5, t + 1, (t + SEC) / 2, SEC - 0.5]
        a, b = (run("node", ROOT / "checks/same.js", *times, env=v.env, quiet=True).split() for v in (s.film, s))
        bad = [f"{q:.2f}" for q, x, y in zip(times, a, b) if x != y]
        note = f"  << another picture at {', '.join(bad)} s: move \"until\" in film.json" if bad else ""
        return f"opening      the same film as {s.film.name} from {t:.2f} s on{note}\n"

    def master(s):
        if s.film:
            s.share()
        parts, mix = sorted(s.chunks.glob("[0-9][0-9][0-9].mp4")), s.work / "mix.wav"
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

    def strip(s, a, b):
        o = OUT / f"strip-{s.name}.png"
        s.py(ROOT / "checks/sheet.py", s.file, o, 0, at(a), at(b))
        print(o)

    def cover(s):
        from PIL import Image

        s.timing()
        s.cutout()
        OUT.mkdir(exist_ok=True)
        o = s.file.with_name(s.file.stem + "-cover.png")
        run("node", PIC / "still.js", o, "--cover", env=s.env)
        Image.open(o).convert("RGB").save(o.with_suffix(".jpg"), quality=93, subsampling=0, optimize=True)
        print(o.with_suffix(".jpg"))


def preview(versions, host, port):
    for w in {v.work: v for v in versions}.values():
        w.timing()
        w.cutout()
    what = dict(versions=[dict(name=v.name, work=v.work.name, env=v.env) for v in versions], host=host, port=port, python=sys.executable, jobs=int(os.environ.get("FILM_JOBS") or min(4, max(1, (os.cpu_count() or 2) - 1))))
    try:
        subprocess.run(["node", PIC / "preview/server.js", json.dumps(what)], cwd=ROOT)
    except KeyboardInterrupt:
        pass


def falls():  # does a scene work with things that fall?
    return any(re.search(r"F\.(physics|bounce)\(", f.read_text(encoding="utf-8")) for d in ("", "scenes") for f in (PIC / d).glob("*.js"))


def have(name):  # is this npm package there, here or in a folder above?
    return not subprocess.run(["node", "-e", f"require.resolve('{name}')"], cwd=ROOT, capture_output=True).returncode


def add(names):
    if bad := [n for n in names if n not in ADD] or not names:
        sys.exit(f"{f'there is no {bad[0]}' if names else 'what?'}: add takes {', '.join(ADD)}")
    want = [p for n in names for p in ADD[n]]
    if lack := [p for p in dict.fromkeys(want) if not have(p.rpartition("@")[0] or p)]:
        npm = [shutil.which("npm"), "install", "--save-exact", "--no-audit", "--no-fund", "--loglevel=error", *lack]
        run(*npm, quiet=True)
    if "playwright" in want and not os.environ.get("FILM_BROWSER"):  # the browser itself is a download of its own
        there = "process.exit(require('fs').existsSync(require('playwright').chromium.executablePath()) ? 0 : 1)"
        if subprocess.run(["node", "-e", there], cwd=ROOT, capture_output=True).returncode:
            print("getting the browser (once, about 150 MB)", flush=True)
            run(shutil.which("npx"), "playwright", "install", "chromium")
    print(f"ready: {', '.join(names)}")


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
    if real := sorted({c["file"] for c in FILM.get("clips", {}).values()}):
        print(f"  {', '.join(real)} is in it: give it to nobody without the consent of the people who can be seen or heard")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("step", choices="setup deal brief plan viewers add still blows preview draft sound music picture master check cover build pack transitions looks recording words cutout strip".split())
    p.add_argument("what", nargs="*", help="times for still and strip, chunk numbers for picture, names for music, looks and add, a second and words for transitions, a file for recording, a clip and a file for words")
    p.add_argument("--lang", default=FILM["languages"][0])
    p.add_argument("--shape", default=next(iter(FILM["shapes"])))
    p.add_argument("--opening", default=next(iter(OPENINGS), ""))
    p.add_argument("-o")
    p.add_argument("--crop")
    p.add_argument("--tight", action="store_true")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=0)
    a = p.parse_intermixed_args()
    if a.step in ("setup", "pack"):
        return setup() if a.step == "setup" else pack()
    if a.step == "add":
        return add(a.what)
    if a.step == "deal":
        run(sys.executable, "-B", ROOT / "checks/deal.py", *a.what)
        return
    if a.step == "brief":
        run(sys.executable, "-B", ROOT / "checks/brief.py", env=dict(FILM_LANG=FILM["languages"][0] if a.lang == "all" else a.lang))
        return
    if a.step == "transitions" and not a.what:
        sys.exit("at which cut? python3 make.py transitions 8.7 paper")
    if a.step == "recording":
        OUT.mkdir(exist_ok=True)
        for f in a.what or sys.exit("which file? python3 make.py recording talk.mov"):
            f = next((q for q in (Path(f), ROOT / "assets" / f) if q.exists()), None) or sys.exit(f"assets/{f} is missing")
            run(sys.executable, "-B", ROOT / "checks/recording.py", f.absolute(), OUT / f"recording-{f.stem}.png")
        return
    if a.step == "words":
        if len(a.what) < 2 or a.what[0] not in FILM.get("clips", {}):
            sys.exit("which clip of film.json, which file? python3 make.py words talk text.txt")
        f = Path(a.what[1]).absolute()
        run(sys.executable, "-B", ROOT / "words.py", f, *a.what[2:], "--clip", a.what[0], *["--tight"] * a.tight, env=dict(FILM_LANG=a.lang))
        return
    if a.step == "strip" and len(a.what) != 2:
        sys.exit("from when to when? python3 make.py strip 35.2 36.1")
    if a.o and "all" in (a.lang, a.shape, a.opening):
        sys.exit("-o names one file; leave it out to get one still per version")
    langs = FILM["languages"] if a.lang == "all" else [a.lang]
    shapes = list(FILM["shapes"]) if a.shape == "all" else [a.shape]
    openings = (OPENINGS or [""]) if a.opening == "all" else [a.opening]
    if bad := [v for v in langs + shapes if v not in FILM["languages"] and v not in FILM["shapes"]]:
        sys.exit(f"film.json has no {bad[0]}")
    if a.opening and a.opening not in [*OPENINGS, "all"]:
        sys.exit(f"film.json has no opening {a.opening}; it has: {', '.join(OPENINGS) or 'none'}")
    if a.step == "preview":
        return preview([Version(l, s, o) for o in openings for l in langs for s in shapes], a.host, a.port)
    start = time.time()
    for opening in openings:
        for lang in langs:
            for i, shape in enumerate(shapes):
                v = Version(lang, shape, opening)
                if a.step in ("sound", "build") and i == 0:  # one sound for all shapes of a language
                    v.sound(score=lang == langs[0])  # the languages share the score
                if a.step == "music" and lang == langs[0] and i == 0 and not v.tag:
                    v.py(ROOT / "sound/brand.py", *a.what)
                if a.step == "still":
                    v.still(spread(a.what) + ([f"--crop={a.crop}"] if a.crop else []), a.o)
                if a.step in ("plan", "viewers") and i == 0:
                    v.plan(a.what) if a.step == "plan" else v.viewers()
                if a.step == "transitions":
                    v.through(a.what)
                if a.step == "looks":
                    v.looks(a.what)
                if a.step == "blows":
                    v.blows()
                if a.step == "draft":
                    v.draft()
                if a.step == "cutout" and i == 0:
                    v.timing()
                    v.cutout()
                if a.step == "strip":
                    v.strip(*a.what)
                if a.step in ("picture", "build"):
                    v.picture(a.what)
                for k in ("master", "check", "cover"):
                    if a.step in (k, "build"):
                        getattr(v, k)()
    if a.step not in ("still", "strip", "transitions", "looks", "plan", "viewers"):
        print(f"{a.step}: {time.time() - start:.0f} s")


if __name__ == "__main__":
    main()
