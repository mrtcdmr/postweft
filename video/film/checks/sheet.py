# one small frame per second from the finished file, to see the whole film at a glance: sheet.py film.mp4 out.png [step]
# sheet.py film.mp4 out.png 0 35.2 36.1 shows every single picture between two seconds: flashes, jumps, what a cut looks like
import json
import subprocess
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

f, out, step = sys.argv[1], sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
a, b = map(float, sys.argv[4:6]) if len(sys.argv) > 5 else (0.0, 1e9)
q = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,avg_frame_rate:stream_side_data=rotation", "-of", "json", f]
v = json.loads(subprocess.run(q, capture_output=True, text=True, check=True).stdout)["streams"][0]
W, H, rate = v["width"], v["height"], v["avg_frame_rate"].split("/")
if any(abs(int(d.get("rotation", 0))) % 180 == 90 for d in v.get("side_data_list", [])):
    W, H = H, W  # a phone that was held upright
w, cols = (270, 6) if W > H else (150, 10)
h = w * H // W
every = step or float(rate[1]) / float(rate[0])
if not step and (b - a) / every > 121:
    sys.exit(f"every picture of {b - a:g} s is too much for one sheet; ask for two seconds or less")
part = f"between(t,{a - 0.002},{b + 0.002})*" if b < 1e9 else ""
pick = f"select='{part}(isnan(prev_selected_t)+gte(t-prev_selected_t,{step}-0.004))',scale={w}:{h},setpts=N/25/TB,fps=25"
c = ["ffmpeg", "-v", "error", "-i", f, "-an", "-vf", pick, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
r = subprocess.run(c, capture_output=True, check=True).stdout
A = np.frombuffer(r, np.uint8).reshape(-1, h, w, 3)
if not len(A):
    sys.exit(f"no pictures between {a:g} and {b:g} s")
o = Image.new("RGB", (min(cols, len(A)) * w, -(-len(A) // cols) * h))
d, font = ImageDraw.Draw(o), ImageFont.load_default(13)
for i, im in enumerate(A):
    x, y = i % cols * w, i // cols * h
    o.paste(Image.fromarray(im), (x, y))
    s = f"{-(-round(a / every, 3) // 1) * every + i * every:.3f}" if b < 1e9 else f"{i * step:g}"
    d.rectangle((x, y, x + 38 + 14 * (len(s) > 4), y + 16), fill="black")
    d.text((x + 3, y + 1), s, fill="white", font=font)
o.save(out)
