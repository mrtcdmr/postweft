# one small frame per second from the finished file, to see the whole film at a glance: sheet.py film.mp4 out.png [step]
import subprocess
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

f, out, step = sys.argv[1], sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
q = ["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", f]
W, H = map(int, subprocess.run(q, capture_output=True, text=True, check=True).stdout.strip().split(",")[:2])
w, cols = (270, 6) if W > H else (150, 10)
h = w * H // W
pick = f"select='isnan(prev_selected_t)+gte(t-prev_selected_t,{step}-0.004)',scale={w}:{h},setpts=N/25/TB"
c = ["ffmpeg", "-v", "error", "-i", f, "-vf", pick, "-r", "25", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
r = subprocess.run(c, capture_output=True, check=True).stdout
a = np.frombuffer(r, np.uint8).reshape(-1, h, w, 3)
o = Image.new("RGB", (min(cols, len(a)) * w, -(-len(a) // cols) * h))
d, font = ImageDraw.Draw(o), ImageFont.load_default(13)
for i, im in enumerate(a):
    x, y = i % cols * w, i // cols * h
    o.paste(Image.fromarray(im), (x, y))
    d.rectangle((x, y, x + 38, y + 16), fill="black")
    d.text((x + 3, y + 1), f"{i * step:g}", fill="white", font=font)
o.save(out)
