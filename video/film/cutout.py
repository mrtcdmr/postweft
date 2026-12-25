# cuts a recorded person out of the pictures that the film shows: film.json "clips": { "talk": { ..., "cutout": true } }.
# Nothing leaves this computer: a small open model (Apache 2.0, from Google's MediaPipe) says where the person is, and the
# picture itself says how the edge runs. Started by make.py: `still` cuts out the moments it shows, everything else the rest.
# "cutout": "face" only looks where the face is, a matter of seconds, so that F.talk can place it; nothing is cut out
# "room": "room.jpg" (in assets/): the same place without the person, camera not moved; hair gets a little finer with it
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from concurrent.futures import ProcessPoolExecutor
import cv2
import numpy as np
from PIL import Image
from clips import facts
from config import FILM, ROOT, WORK

URL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite"
SUM = "c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0"
MODEL = ROOT / "build" / "model" / "person.tflite"
VERSION = 1  # another way of cutting: do it again
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
blur = lambda x, s: cv2.GaussianBlur(x, (0, 0), s)


def fetch_model():
    good = lambda: MODEL.exists() and hashlib.sha256(MODEL.read_bytes()).hexdigest() == SUM
    if good():
        return
    MODEL.parent.mkdir(parents=True, exist_ok=True)
    try:
        MODEL.write_bytes(urllib.request.urlopen(URL, timeout=60).read())
    except OSError:
        subprocess.run(["curl", "-sfL", "-m", "120", "-o", str(MODEL), URL])
    if not good():
        MODEL.unlink(missing_ok=True)
        sys.exit(f"cutout: the model could not be loaded. Get it by hand and save it as {MODEL}:\n{URL}")


class Model:  # for every spot: 0 background, 1 hair, 2 skin of the body, 3 skin of the face, 4 clothes, 5 things worn
    def __init__(s):
        from ai_edge_litert.interpreter import Interpreter

        err = os.dup(2)  # it greets on stderr, once in every process
        os.dup2(os.open(os.devnull, os.O_WRONLY), 2)
        s.i = Interpreter(str(MODEL), num_threads=1)
        s.i.allocate_tensors()
        os.dup2(err, 2)
        s.a, s.o = s.i.get_input_details()[0]["index"], s.i.get_output_details()[0]["index"]

    def run(s, f):
        s.i.set_tensor(s.a, cv2.resize(f, (256, 256), interpolation=cv2.INTER_AREA).astype(np.float32)[None] / 255)
        s.i.invoke()
        y = s.i.get_tensor(s.o)[0]
        if y.min() < -0.01 or y.max() > 1.01:
            y = np.exp(y - y.max(-1, keepdims=True))
            y /= y.sum(-1, keepdims=True)
        return y

    def look(s, f, squares=()):  # the whole picture, then the same again from closer up, where the person is
        h, w = f.shape[:2]
        q = min(1, 640 / max(w, h))
        o = cv2.resize(s.run(f), (round(w * q), round(h * q))) * 0.6
        n = np.full((*o.shape[:2], 1), 0.6, np.float32)
        for x, y, b in squares:
            X, Y, B = round(x * q), round(y * q), round(b * q)
            p = cv2.resize(s.run(f[y : y + b, x : x + b]), (B, B))
            r = np.minimum(np.arange(B) + 1, B - np.arange(B)) / (0.09 * B)
            rx, ry = r.copy(), r.copy()  # softer towards the sides of the square, except where the picture ends too
            for v, lo, hi in ((rx, x == 0, x + b >= w), (ry, y == 0, y + b >= h)):
                v[: B // 2] = 1 if lo else v[: B // 2]
                v[B // 2 :] = 1 if hi else v[B // 2 :]
            r = (np.clip(ry, 0.02, 1)[:, None] * np.clip(rx, 0.02, 1)[None])[..., None].astype(np.float32) * 1.4
            p, r = p[: o.shape[0] - Y, : o.shape[1] - X], r[: o.shape[0] - Y, : o.shape[1] - X]
            o[Y : Y + B, X : X + B] += p * r
            n[Y : Y + B, X : X + B] += r
        return o / n


def picture(clip, i):
    f = cv2.imread(str(ROOT / "build/clips" / clip / f"{i:05d}.jpg"))
    return None if f is None else f[..., ::-1].copy()


def square(x0, y0, x1, y1, w, h):  # squares inside the picture that cover this box
    b = int(min(w, h, max(200, min(max(x1 - x0, y1 - y0), max(min(x1 - x0, y1 - y0), min(w, h))))))
    put = lambda a, z, side: [int(np.clip(v, 0, side - b)) for v in ([(a + z - b) / 2] if z - a <= b else [a, z - b])]
    return [(x, y, b) for x in put(x0, x1, w) for y in put(y0, y1, h)]


def measure(clip, some):  # where the person and the face are in this part of the film: middle values of a few pictures
    m, P, H, S = tool(), [], [], []
    for i in some:
        f = picture(clip, i)
        if f is None:
            continue
        h, w = f.shape[:2]
        y = m.look(f)
        q = y.shape[1] / w
        who, face = 1 - y[..., 0] > 0.5, (y[..., 3] > 0.5).astype(np.uint8)
        if who.sum() > 60:
            r, c = np.where(who)
            P.append([v / q for v in (*np.percentile(c, [1, 99]), *np.percentile(r, [0.5, 99.5]))])
            S.append([who[:, :2].any(1).mean() > 0.02, who[:, -2:].any(1).mean() > 0.02])
        n, _, st, mid = cv2.connectedComponentsWithStats(face)
        if n > 1 and (k := 1 + int(st[1:, 4].argmax())) and st[k, 4] > 40:
            size = np.sqrt(st[k, 4] * 4 / np.pi * 1.3)  # height of an ellipse of this area: hairline to chin
            col = who[:, max(0, int(mid[k][0] - size * 0.3)) : int(mid[k][0] + size * 0.3) + 1].any(1)
            H.append([mid[k][0] / q, mid[k][1] / q, size / q, int(col.argmax()) / q])
    if not P:
        return None
    x0, x1, y0, y1 = np.median(P, 0)
    zoom = square(max(0, x0 - 0.06 * w), max(0, y0 - 0.04 * h), min(w, x1 + 0.06 * w), min(h, y1), w, h)
    o = dict(sides=[round(float(v), 2) for v in np.mean(S, 0)])
    if H:
        cx, cy, size, top = (float(v) for v in np.median(H, 0))
        o.update(x=round(cx, 1), y=round(cy, 1), size=round(size, 1), top=round(top, 1))
        a = 1.25 * size
        head = square(max(0, cx - a), max(0, cy - a), min(w, cx + a), min(h, cy + a), w, h)[0]
        zoom += [head] if head[2] < 0.75 * zoom[0][2] else []  # only if it really is closer
    return o | dict(zoom=zoom)


def guided(g, p, r, eps):  # lets the edge of a mask follow the edges of the picture
    box = lambda x: cv2.blur(x, (2 * r + 1, 2 * r + 1), borderType=cv2.BORDER_REFLECT)
    mg, mp = box(g), box(p)
    a = (box(g * p) - mg * mp) / (box(g * g) - mg * mg + eps)
    return box(a) * g + box(mp - a * mg)


def unsure(small, chin):  # a pale sleeve in front of a pale wall: the model gives it 0.1 … 0.5, but the bare wall gets 0
    disc = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))
    band = ((small > 0.09) & (small < 0.5)).astype(np.uint8)
    band = cv2.copyMakeBorder(band, 6, 6, 6, 6, cv2.BORDER_REPLICATE)
    thick = cv2.dilate(cv2.morphologyEx(band, cv2.MORPH_OPEN, disc(7)), disc(7))[6:-6, 6:-6]  # a sure edge is a thin band
    more = (thick > 0) & (small > 0.09)
    more[: max(0, int(chin))] = False  # hair is soft all by itself
    n, lab, st, _ = cv2.connectedComponentsWithStats(((small < 0.5) & ~more).astype(np.uint8))
    for j in range(1, n):  # what is left inside: small spots go, a real gap between arm and body stays open
        x, y, a, b = st[j, :4]
        shut = y > max(0, chin) or (x > 0 and y > 0 and x + a < small.shape[1] and y + b < small.shape[0])
        if shut and (st[j, 4] < 60 or np.percentile(small[lab == j], 15) > 0.04) and st[j, 4] < 0.1 * small.size:
            more |= lab == j
    over = cv2.dilate(more.astype(np.uint8), disc(7)) > 0  # a little into what is sure, or a seam shows between the two
    return more | (over & (small > 0.3))


def cut(f, m, room, k, chin):  # picture, (person, hair) from the model, empty room or None, scale -> colour, alpha
    h, w = f.shape[:2]
    low = lambda x: cv2.resize(x, (max(1, w // 4), max(1, h // 4)), interpolation=cv2.INTER_AREA)
    high = lambda x: cv2.resize(x.astype(np.float32), (w, h))
    P, hair = np.clip(m[..., 0], 0, 1), np.clip(m[..., 1], 0, 1)
    g = cv2.cvtColor(f, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
    more = unsure(low(P), chin / 4)
    if more.any():
        P = np.maximum(P, blur(high(more), 2 * k))
    ins = (P > 0.5).astype(np.uint8)
    din, dout = (cv2.distanceTransform(v, cv2.DIST_L2, 5) / k for v in (ins, 1 - ins))
    tiny = low(f).astype(np.float32)

    def local(mask, s):  # the colour around every spot, taken only from where the mask is; a wide blur needs few pixels
        q = low(mask.astype(np.float32))
        n = blur(q, s / 4)
        return blur(tiny * q[..., None], s / 4) / np.maximum(n, 1e-3)[..., None], n[..., None]

    skin = smooth(0.30, 0.74, guided(g, P, max(3, round(7 * k)), 0.0006))
    skin = np.maximum(skin, smooth(6, 12, din)) * (1 - smooth(5, 10, dout))
    core = hair > 0.8
    H, n = local(core, 16 * k)
    q = np.clip(n * 6, 0, 1)
    H = H * q + (f[core].mean(0) if core.any() else 0) * (1 - q)
    fine = np.maximum(smooth(0.10, 0.90, guided(g, P, max(4, round(10 * k)), 0.0002)), smooth(7, 16, din)) * (1 - smooth(12, 24, dout))
    if room is not None:  # how far is the colour on its way from the known wall to the hair?
        D = room - high(H)
        far = (D * D).sum(-1)
        sure = smooth(900, 3600, far)
        known = np.clip((((room - f) * D).sum(-1) / (far + 30) - 0.075) / 0.785, 0, 1)
        fine = fine * (1 - sure) + sure * np.maximum(known, smooth(5, 16, din)) * (1 - smooth(20, 34, dout))
    a, b = (blur(low(q), 7 * k / 4) for q in (hair, np.clip(P - hair, 0, 1)))
    share = smooth(0.25, 0.62, a / (a + b + 0.02))
    part = high(share)
    A = fine * part + skin * (1 - part)
    A[A < 0.012] = 0
    # along the edge: the colour of the person without the wall that shines through
    F, e = f.astype(np.float32), (A > 0) & (A < 0.985)
    own, n = local(din > 4, 9 * k)
    own = np.where(n > 0.02, own * (1 - share[..., None]) + H * share[..., None], tiny)
    back = high(local(dout > 7, 13 * k)[0]) if room is None else room
    a = A[e][:, None]
    s = smooth(0.25, 0.8, a)
    F[e] = np.clip((F[e] - (1 - a) * back[e]) / np.maximum(a, 0.06), 0, 255) * s + high(own)[e] * (1 - s)
    return F, A


_tool = None


def tool():
    global _tool
    if _tool is None:
        cv2.setNumThreads(1)
        _tool = Model()
    return _tool


def work(job):  # some pictures in a row
    clip, todo, head = job
    zoom, chin = head.get("zoom", []), head.get("y", 1e9) + 0.9 * head.get("size", 0)
    fps, box, seen = facts(clip)["fps"], ROOT / "build/cutout" / clip, {}
    room = FILM["clips"][clip].get("room")
    if room:
        room = cv2.imread(str(ROOT / "assets" / room))
        if room is None:
            sys.exit(f'clip {clip}: "room" is not a picture in assets/')
        room = cv2.resize(room[..., ::-1].astype(np.float32), (facts(clip)["w"], facts(clip)["h"]), interpolation=cv2.INTER_AREA)
    near = [(d, np.exp(-((d / fps) ** 2) / (2 * 0.02**2))) for d in range(-2, 3)]  # the model trembles from picture to picture
    step = 2 if fps >= 48 else 1  # of a quick recording every second picture tells enough

    def mask(i):
        if i not in seen:
            f = picture(clip, i)
            y = None if f is None else tool().look(f, zoom)
            # the model rests at 0.08 where it is sure that nobody is there
            seen[i] = None if y is None else np.clip((np.stack([1 - y[..., 0], y[..., 1]], -1) - [0.098, 0.03]) / [0.87, 0.9], 0, 1)
            for old in [q for q in seen if q < i - 5]:
                del seen[old]
        return seen[i]

    for i in todo:
        f = picture(clip, i)
        got = [(mask(i + d), v) for d, v in near if i + d >= 0 and v > 0.03 and (i + d) % step == 0]
        got = [(m, v) for m, v in got if m is not None] or [(mask(i), 1)]
        m = sum(m * v for m, v in got) / sum(v for _, v in got)
        h, w = f.shape[:2]
        r, c = np.where(m[..., 0] > 0.02)  # the rest of the picture stays empty
        q, pad = m.shape[1] / w, 40 * max(w, h) / 1280
        x0, x1, y0, y1 = (c.min() / q, c.max() / q, r.min() / q, r.max() / q) if len(r) else (0, 8, 0, 8)
        x0, y0, x1, y1 = int(max(0, x0 - pad)), int(max(0, y0 - pad)), int(min(w, x1 + pad)), int(min(h, y1 + pad))
        part = np.s_[y0:y1, x0:x1]
        big = cv2.resize(m.astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
        F, A = np.zeros((h, w, 3), np.float32), np.zeros((h, w), np.float32)
        F[part], A[part] = cut(f[part], big[part], None if room is None else room[part], max(w, h) / 1280, chin - y0)
        if f.shape[1] < max(s[0] for s in FILM["shapes"].values()):  # it will be enlarged: a little crisper
            F = cv2.addWeighted(F, 1.5, blur(F, 1.1), -0.5, 0)
        A, F = (A * 255 + 0.5).astype(np.uint8), np.clip(F, 0, 255).astype(np.uint8)
        F[A == 0] = 0
        o = box / f"{i:05d}.tmp"
        Image.fromarray(np.dstack([F, A])).save(o, "WEBP", quality=93, method=1)
        o.replace(box / f"{i:05d}.webp")
    return len(todo)


def look_at(job):
    return measure(*job)


def main(times):
    S = json.loads((WORK / "speech.json").read_text(encoding="utf-8")) if (WORK / "speech.json").exists() else dict(parts=[], frames=[])
    cutting = {k for k, c in FILM.get("clips", {}).items() if c.get("cutout")}
    whole = {k for k in cutting if FILM["clips"][k]["cutout"] != "face"}
    use = [sorted({i for q in S["frames"] if q and q[0] == k for i, _ in q[1]}) for k in range(len(S["parts"]))]
    at = {round(t * FILM["fps"]) for t in times}
    now = {(q[0], i) for n, q in enumerate(S["frames"]) if q and (not times or n in at) for i, _ in q[1]}
    now = {(k, i) for k, i in now if S["parts"][k]["clip"] in whole}
    for clip in cutting:
        box, key = ROOT / "build/cutout" / clip, f"{VERSION} {facts(clip)['key']} {FILM['clips'][clip].get('room')}"
        if not (box / "key.txt").exists() or (box / "key.txt").read_text() != key:
            shutil.rmtree(box, ignore_errors=True)
            box.mkdir(parents=True)
            (box / "key.txt").write_text(key)
    jobs = int(os.environ.get("FILM_JOBS") or min(8, os.cpu_count() or 4))
    heads, start = [None] * len(S["parts"]), time.time()
    with ProcessPoolExecutor(jobs) as pool:
        ask = {}
        for k, p in enumerate(S["parts"]):
            if p["clip"] not in cutting or not use[k]:
                continue
            some = [use[k][round(v)] for v in np.linspace(0, len(use[k]) - 1, min(12, len(use[k])))]
            f = ROOT / "build/cutout" / p["clip"] / f"head-{hashlib.sha1(json.dumps(some).encode()).hexdigest()[:12]}.json"
            ask[k] = (f, (p["clip"], some))
        new = [k for k, (f, _) in ask.items() if not f.exists()]
        if new or any(not (ROOT / "build/cutout" / S["parts"][k]["clip"] / f"{i:05d}.webp").exists() for k, i in now if k in ask):
            fetch_model()
        for k, o in zip(new, pool.map(look_at, [ask[k][1] for k in new])):
            ask[k][0].write_text(json.dumps(o))
        todo, note = [], []
        for k, (f, (clip, _)) in ask.items():
            heads[k] = json.loads(f.read_text())
            if not heads[k] or "x" not in heads[k]:
                heads[k] = heads[k] or {}
                note.append(f"  << {S['parts'][k]['from']:.2f}–{S['parts'][k]['to']:.2f} s: no face found, the person cannot be placed by it")
            lack = [i for i in use[k] if (k, i) in now and not (ROOT / "build/cutout" / clip / f"{i:05d}.webp").exists()]
            lack = [i for i in lack if not any(c == clip and i in t for c, t, _ in todo)]
            while lack:
                n = next((j for j in range(1, len(lack)) if lack[j] - lack[j - 1] > 4 or j >= 40), len(lack))
                todo.append((clip, lack[:n], heads[k] or {}))
                lack = lack[n:]
        total, done, said = sum(len(t) for _, t, _ in todo), 0, time.time()
        for n in pool.map(work, todo):
            done += n
            if time.time() - said > 20:
                said = time.time()
                print(f"cutout       {done} of {total} pictures, {(said - start) / done:.2f} s each", flush=True)
    new = WORK / f"heads-{os.getpid()}.json"
    new.write_text(json.dumps(heads))
    new.replace(WORK / "heads.json")
    if total:
        print(f"cutout       {total} pictures in {time.time() - start:.0f} s")
    print("\n".join(note), end="\n" if note else "")


if __name__ == "__main__":
    main([float(v) for v in sys.argv[1:]])
