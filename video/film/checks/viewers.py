# The first viewers: viewers.py film.mp4 folder. Whoever made a film sees what was meant; a stranger sees what is there. This puts
# the film as one picture every half second into a folder, with nothing that gives the idea away, and seven questions to it.
import subprocess
import sys
from pathlib import Path

f, box = sys.argv[1], Path(sys.argv[2])
q = ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]
sec = float(subprocess.run(q, capture_output=True, text=True, check=True).stdout)
q = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f]
W, H = map(int, subprocess.run(q, capture_output=True, text=True, check=True).stdout.strip().split(",")[:2])
w, cols, rows = (300, 5, 2) if H > W else (480, 3, 4)
step = max(0.5, sec / 60)
vf = f"fps=1/{step},scale={w}:-2,tile={cols}x{rows}:padding=6:color=white"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f, "-an", "-vf", vf, str(box / "pictures-%02d.png")], check=True)
(box / "questions.md").write_text(
    f"""# Seven Questions

You see a short film as pictures, one every {step:g} seconds, from left to right and from top to bottom (`pictures-01.png`, `-02`, …). You do
not know what it is about, and nobody will tell you. Look at all of it once, then answer from memory, honestly and without
politeness. Do not guess what was meant; say what is there.

1. What happens in this film? One sentence.
2. After the first four pictures: what did you want to know? If nothing, say so.
3. Which single moment do you still see before you? Describe it. If there is none, say so.
4. At which picture did you lose interest, or not understand what was going on?
5. What have you seen a hundred times before, in other films and templates?
6. Who made this, and what do they want from you? Could another company's name stand at the end?
7. What would you take out first? What would you want to see more of?

Then give the three weakest places, the worst one first, each with the number of its picture.
""",
    encoding="utf-8",
)
