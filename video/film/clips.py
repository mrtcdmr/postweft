# real videos in the film: film.json "clips": { "demo": { "file": "demo.mp4", "from": 3.2, "to": 8, "width": 900 } }, the file
# in assets/. A frame of the film may only depend on its time, so a video is taken apart into single pictures in
# build/clips/<name>/. A screen recording simply plays: F.clip(). A clip that lines of the script take their words from
# ("clip": "talk") is a recorded person: speech.py says which of its pictures are seen, and only those are made
import json
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from config import FILM, LANG, ROOT


def probe(f):
    ask = "stream=width,height,avg_frame_rate,color_transfer,color_space:stream_side_data=rotation:format=duration"
    c = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", ask, "-of", "json", str(f)]
    r = json.loads(subprocess.run(c, capture_output=True, text=True, check=True).stdout)
    v = r["streams"][0]
    a, _, b = v["avg_frame_rate"].partition("/")
    turned = any(abs(int(d.get("rotation", 0))) % 180 == 90 for d in v.get("side_data_list", []))
    w, h = (v["height"], v["width"]) if turned else (v["width"], v["height"])
    return w, h, float(a) / float(b or 1) if float(b or 1) else 30, float(r["format"]["duration"]), v


@lru_cache
def facts(name):  # what is known about a clip before it is taken apart
    c = FILM.get("clips", {}).get(name)
    if not c:
        sys.exit(f'film.json has no clip "{name}"; it has: {", ".join(FILM.get("clips", {})) or "none"}')
    src = ROOT / "assets" / c["file"]
    if not src.exists():
        sys.exit(f"clip {name}: assets/{c['file']} is missing")
    w, h, rate, long, v = probe(src)
    a, b = float(c.get("from", 0)), min(float(c.get("to", long)), long)
    if a >= b - 0.05:
        sys.exit(f"clip {name}: {c['file']} is only {long:.1f} s long")
    fps = min(FILM["fps"], max(1, round(rate)))
    wide = min(int(c.get("width", max(s[0] for s in FILM["shapes"].values()))), w) // 2 * 2
    look = {k: c.get(k) for k in ("file", "from", "to", "width")}
    if c.get("color"):  # like another clip: then that one counts too
        other = FILM["clips"].get(c["color"]["like"]) if isinstance(c["color"], dict) else None
        look["color"] = [c["color"], other and {k: other.get(k) for k in ("file", "from", "to")}]
    key = f"{json.dumps(look, sort_keys=True)} {FILM['fps']} {src.stat().st_size} {src.stat().st_mtime_ns}"
    size = dict(w=wide, h=round(h * wide / w / 2) * 2)
    return dict(src=src, a=a, b=b, long=long, fps=fps, count=round((b - a) * fps), key=key, tall=h, v=v, **size)


def rgb(v, tall):  # the filter that turns a video into red, green and blue; is it HDR?
    # phones film in HDR: without tone mapping such a video looks grey next to the drawn picture
    hdr = v.get("color_transfer") in ("arib-std-b67", "smpte2084")
    matrix = {"bt709": "bt709", "smpte170m": "bt601", "bt470bg": "bt601"}.get(v.get("color_space"), "bt709" if tall >= 720 else "bt601")
    return "zscale=t=linear:npl=203,format=gbrpf32le,tonemap=mobius:desat=0,zscale=p=bt709:t=bt709:m=gbr:r=pc,format=gbrp," if hdr else f"scale=in_color_matrix={matrix}:out_range=pc,format=gbrp,", hdr


@lru_cache
def corrected(name):  # the filter for "color" of a clip, and what it does
    want = FILM["clips"][name].get("color")
    if not want:
        return "", ""
    import color

    seen = lambda n: color.measure(color.pictures(facts(n)["src"], facts(n)["a"], facts(n)["b"], rgb(facts(n)["v"], facts(n)["tall"])[0]))
    m = seen(name)
    c = color.correct(m, seen(want["like"]) if isinstance(want, dict) else None)
    return color.as_filter(c), f"; colours: {color.words(m, c) or 'nothing to correct'}"


def pull(name, first, count):  # pictures [first, first + count) of a clip as files
    f, box = facts(name), ROOT / "build" / "clips" / name
    light, hdr = rgb(f["v"], f["tall"])
    light += corrected(name)[0]
    size = f"scale={f['w']}:-2:flags=lanczos:out_color_matrix=bt601:out_range=pc,format=yuvj444p"  # what JPEG expects
    t = f["a"] + first / f["fps"]
    s = max(0, t - 0.5)  # starts reading a little earlier: a picture right at the seek point can get lost
    c = ["ffmpeg", "-v", "error", "-ss", f"{s:.5f}", "-i", f["src"], "-an", "-vf", f"fps={f['fps']}:start_time={t - s:.5f},setpts=PTS-STARTPTS,{light}{size}"]
    c += ["-fps_mode", "passthrough", "-frames:v", count, "-q:v", "2", "-start_number", first, box / "%05d.jpg"]
    r = subprocess.run([str(q) for q in c], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"clip {name}: {r.stderr.strip()[-300:]}")
    return ", HDR toned down" if hdr else ""


def ready(name):  # its folder in build/, emptied if the file or its settings are others than last time
    f, box = facts(name), ROOT / "build" / "clips" / name
    info = box / "clip.json"
    if info.exists() and json.loads(info.read_text())["key"] == f["key"]:
        return box, True
    shutil.rmtree(box, ignore_errors=True)
    box.mkdir(parents=True)
    return box, False


def note(name, count):
    f = facts(name)
    data = {k: f[k] for k in ("key", "fps", "w", "h")} | dict(count=count)
    (ROOT / "build" / "clips" / name / "clip.json").write_text(json.dumps(data))


def size(files):
    return f"{sum(f.stat().st_size for f in files) / 1e6:.0f} MB"


def take(name):  # a clip that plays: all of its pictures
    box, there = ready(name)
    if there:
        return
    f = facts(name)
    hdr = pull(name, 0, f["count"])
    made = sorted(box.glob("*.jpg"))
    if not made:
        sys.exit(f"clip {name}: no pictures")
    note(name, len(made))
    print(f"clip {name}: {len(made)} pictures, {f['fps']} a second, {f['w']} px wide, {size(made)}{hdr}{corrected(name)[1]}")


def fetch(name, wanted):  # a clip that speaks: only the pictures that the film needs
    box, there = ready(name)
    f = facts(name)
    if not there:
        note(name, f["count"])
    corrected(name)  # once, before several of them are pulled at the same time
    lack = [i for i in sorted(wanted) if not (box / f"{i:05d}.jpg").exists()]
    if not lack:
        return
    runs = [[lack[0], lack[0]]]
    for i in lack[1:]:
        if i - runs[-1][1] > 12 or i - runs[-1][0] >= 240:
            runs.append([i, i])
        runs[-1][1] = i
    with ThreadPoolExecutor(4) as p:
        hdr = list(p.map(lambda r: pull(name, r[0], r[1] - r[0] + 1), runs))[0]
    last = None
    for i in sorted(wanted):  # the very end of a recording can be a picture short
        q = box / f"{i:05d}.jpg"
        if q.exists():
            last = q
        elif last:
            shutil.copy2(last, q)
    print(f"clip {name}: {len(lack)} new pictures, {f['fps']} a second, {f['w']} px wide, {size(box.glob('*.jpg'))}{hdr}{corrected(name)[1]}")


def sound(name, rate, filters=""):  # the sound of the whole recording, one channel; second 0 is second 0 of its picture
    import numpy as np

    c = ["ffmpeg", "-v", "error", "-i", facts(name)["src"], "-vn", "-af", "aresample=async=1:first_pts=0" + filters]
    r = subprocess.run([*map(str, c), "-f", "f32le", "-ac", "1", "-ar", str(rate), "-"], capture_output=True)
    if r.returncode or not r.stdout:
        sys.exit(f"clip {name}: {facts(name)['src'].name} has no sound")
    return np.frombuffer(r.stdout, np.float32)


@lru_cache
def level(name):  # how loud the recording is, in dB, every 10 ms, and from which level on it is somebody speaking
    import numpy as np

    x = sound(name, 16000, ",highpass=f=120,lowpass=f=6000")
    e = 10 * np.log10((x[: len(x) // 160 * 160].reshape(-1, 160) ** 2).mean(1) + 1e-10)
    low, high = np.percentile(e, 10), np.percentile(e, 95)
    return e, low + 0.42 * (high - low)


def speaking():  # the clips that the script takes words or shots from
    return {l["clip"] for l in json.loads((ROOT / "script" / f"{LANG}.json").read_text(encoding="utf-8")) if "clip" in l}


if __name__ == "__main__":
    for name in FILM.get("clips", {}):
        if name not in speaking():
            take(name)
