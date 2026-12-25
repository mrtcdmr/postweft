# real videos for the film (a screen recording, a phone): film.json "clips" -> single pictures in build/clips/<name>/.
# "clips": { "demo": { "file": "demo.mp4", "from": 3.2, "to": 8, "width": 900 } } with the file in assets/. A frame of the
# film may only depend on its time, so the video is taken apart once, and F.clip() finds the picture for every moment
import json
import shutil
import subprocess
import sys
from config import FILM, ROOT


def probe(f):
    ask = "stream=width,height,avg_frame_rate,color_transfer,color_space:stream_side_data=rotation:format=duration"
    c = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", ask, "-of", "json", str(f)]
    r = json.loads(subprocess.run(c, capture_output=True, text=True, check=True).stdout)
    v = r["streams"][0]
    a, _, b = v["avg_frame_rate"].partition("/")
    turned = any(abs(int(d.get("rotation", 0))) % 180 == 90 for d in v.get("side_data_list", []))
    w, h = (v["height"], v["width"]) if turned else (v["width"], v["height"])
    return w, h, float(a) / float(b or 1) if float(b or 1) else 30, float(r["format"]["duration"]), v


def take(name, c):
    src, box = ROOT / "assets" / c["file"], ROOT / "build" / "clips" / name
    if not src.exists():
        sys.exit(f"clip {name}: assets/{c['file']} is missing")
    key = f"{json.dumps(c, sort_keys=True)} {FILM['fps']} {src.stat().st_size} {src.stat().st_mtime_ns}"
    info = box / "clip.json"
    if info.exists() and json.loads(info.read_text())["key"] == key:
        return
    w, h, rate, long, v = probe(src)
    a, b = float(c.get("from", 0)), min(float(c.get("to", long)), long)
    if a >= b - 0.05:
        sys.exit(f"clip {name}: {c['file']} is only {long:.1f} s long")
    fps = min(FILM["fps"], max(1, round(rate)))
    count = round((b - a) * fps)
    wide = min(int(c.get("width", max(s[0] for s in FILM["shapes"].values()))), w) // 2 * 2
    # phones film in HDR: without tone mapping such a video looks grey next to the drawn picture
    hdr = v.get("color_transfer") in ("arib-std-b67", "smpte2084")
    matrix = {"bt709": "bt709", "smpte170m": "bt601", "bt470bg": "bt601"}.get(v.get("color_space"), "bt709" if h >= 720 else "bt601")
    light = "zscale=t=linear:npl=203,format=gbrpf32le,tonemap=mobius:desat=0,zscale=p=bt709:t=bt709:m=gbr:r=pc,format=gbrp," if hdr else f"scale=in_color_matrix={matrix}:out_range=pc,format=gbrp,"
    size = f"scale={wide}:-2:flags=lanczos:out_color_matrix=bt601:out_range=pc,format=yuvj444p"  # what JPEG expects
    shutil.rmtree(box, ignore_errors=True)
    box.mkdir(parents=True)
    c = ["ffmpeg", "-v", "error", "-ss", f"{a:.4f}", "-i", src, "-an", "-vf", f"fps={fps}:start_time=0,{light}{size}"]
    r = subprocess.run([*map(str, c), "-frames:v", str(count), "-q:v", "2", "-start_number", "0", str(box / "%05d.jpg")], capture_output=True, text=True)
    made = sorted(box.glob("*.jpg"))
    if r.returncode or not made:
        sys.exit(f"clip {name}: {r.stderr.strip()[-300:] or 'no pictures'}")
    data = dict(key=key, fps=fps, count=len(made), w=wide, h=round(h * wide / w / 2) * 2)
    info.write_text(json.dumps(data))
    size = sum(f.stat().st_size for f in made) / 1e6
    print(f"clip {name}: {len(made)} pictures, {fps} a second, {wide} px wide, {size:.0f} MB{', HDR toned down' if hdr else ''}")


if __name__ == "__main__":
    for name, c in FILM.get("clips", {}).items():
        take(name, c)
