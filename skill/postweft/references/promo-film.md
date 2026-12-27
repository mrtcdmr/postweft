# Promo Film Studio Guide (`video/film/`)

Use this workflow when the user asks for a flagship product launch film, trailer, teaser, or bespoke brand video (not just a quick Reel/carousel from `video/templates/`).

The goal is **not** a slideshow that *lists* features, but a short film where the viewer *experiences* the product's promise. Order of work: **idea → words → sound → picture**. Good drawing cannot rescue a weak idea.

## 1. Setup & Workspace

Never build the film inside the product's own source repository. Copy `video/film/` into a working folder (e.g. `work/<product>-film/`):

```bash
cp -r video/film work/<product>-film
cd work/<product>-film
python3 make.py setup      # installs Node/Python packages and Google Fonts from film.json
python3 make.py still 1    # renders a test frame
```

Requires Node 20+, Python 3.11+, FFmpeg (`libx264`), and visual inspection of generated frames.

## 2. Research, Brand Kit & `notes.md` (Claim → Source)

Read the product's docs, UI, repo, and name/logo story. **Collect the product's own brand materials first** (SVG logo, official colors, fonts, visual style, real screenshots with sample data, and any sound motifs) — build the film from those rather than inventing an unrelated costume. Keep `notes.md` in the film folder with:
1. **One-sentence promise:** `[Who]`, `[at what moment]`, now `[what no longer happens / what becomes possible]`.
2. **Claim → Source table:** Every claim in the film and captions must map to a verified source. Cut any line without a source, no matter how good it sounds.
3. **Feature triage:** List the product's notable features and mark each **in film** or **left out** (and why). If an important feature is left out, tell the user upfront or at delivery.
4. **Ask missing blockers once:** Ask only what you cannot deduce and what changes the output (destination URL, anything off-limits, paid voice-over cost confirmation). Decide the rest yourself and state your choices.

## 3. Idea & Script (Make the Promise Happen to the Film)

The strongest film lets the product's problem happen **to the film itself**, then resolves it the way the product does:
- **Write 10 ideas, throw away the first 3** (the first ideas are the ones everyone thinks of).
- Filter with five tests:
  1. When stated in one sentence, does someone ask *"wait, how?"*?
  2. If you swap in a competitor's name, does the film still work? If yes, reject it.
  3. Is there **one unforgettable turning-point moment** someone would describe to a friend?
  4. Does it still work with **sound off**?
  5. Is every beat 100% truthful to what the product actually does?
- Avoid: *"Tired of X? Meet Y!"*, opening with a logo, bulleted feature lists, *"game-changer"*, *"not just a tool, a companion"*, or cramming two ideas into one film.
- Structure (15s / 30s / 60s): **Hook** (something unexpected in the first 2s, no product name) → **World** (viewer feels the problem) → **Turn** (the promise happens inside the film, preceded by a beat of silence/pause) → **Proof** (at most 3 concrete beats, shown not listed) → **Name** (brand, 1 sentence, where to find it, held ≥ 3s).
- Name key moments in `film.json` under `marks` (`"turn": 8.7`) so picture, sound, and sync checks all reference the same timeline.
- If there is no paid/high-quality voice-over, make a **silent kinetic-text film** — never use robotic TTS for a flagship film. A film with an AI voice is queued with `--ai-label yes`.

## 4. Visual World (Unique to the Product)

Derive the film's material, light, palette (3–5 colors, saving one accent color exclusively for the turning point), and Google Fonts pairing from the product itself.
- **Avoid generic AI looks:** purple-blue gradients, floating neon dots/grids, glassmorphism cards, or copying another film's exact palette/motif. Every film should look only like its own product.
- **Pure function of time:** Every scene `(x, t, u)` must depend *only* on `t` (use `F.rng(seed)` / `F.fbm1/2`, never `Math.random()` or mutable state across frames), because `make.py picture` renders 5-second chunks in parallel.
- **Single stills first:** Render key moments side-by-side (`python3 make.py still 0.5 3 8.7 13 --shape tall`), inspect visually, critique ruthlessly, and iterate at least three times *before* rendering all chunks.
- **Vertical is redesigned, not cropped:** Use `F.pick(wide, tall)` and `F.tx(...)` so vertical (`9:16`) re-lays out scenes cleanly inside the safe zone (10%–80% vertical, 12% right margin clear of Reels/Shorts/TikTok UI). If the vertical cut will also run as a **paid social ad**, keep text inside `14%–65%` vertically so ad captions and CTA buttons never cover it.
- **Pre-bake real physics:** Never hand-animate falling, stacking, or colliding objects. Pre-compute positions/angles once with a 2D physics library (e.g. `planck`) into a JSON file and read by frame `t`, logging contact timestamps for SFX.
- **Real footage:** A screen recording or a phone video belongs in the film when it proves something a drawing cannot. Name the part in `film.json` → `clips` and show it with `F.clip(x, "demo", t - F.at("proof"), X, Y, w, h, { r: 40 })`: inside a drawn phone, under a drawn hand, or as the whole picture. Its sound comes with `clip("demo")` in `sfx.py`. Record with sample data; no real names, messages or numbers.
- **Somebody who speaks:** a recording of a person can carry the whole film, in their own room or cut out into a drawn world, edited by its words. Read [recorded-person.md](recorded-person.md) first.
- **Store badges:** Use `F.badges(x, ["app-store.svg", "google-play.svg"], { y, h })` to render unmodified store badges side-by-side at matching height.

## 4b. A Full Frame That Moves

This page is a summary. If the `tanitim-videosu` skill is installed next to this one, read all of its references and look at its example sheets before you start.

- **Shot list before drawing.** One line per shot: seconds, how close, camera move, what happens to the hero, words, sound. A new picture at least every 3 seconds. Change the distance from shot to shot, and let the hero fill more than half of the frame in a third of them.
- **One world, many cameras.** Draw the world once and read the camera from the list: `const v = F.view(x, F.shot(t, SHOTS))`. A new shot is then one line. `v` is the part of the world in view: draw grounds, horizons and lines from `v.l` to `v.r`, not from `0` to `W`, or the world ends inside the picture as soon as the camera pulls away.
- **What happened stays happened.** One function draws the hero and asks the time, not the scene, what it already carries: `if (F.since("video", t)) ...`. State that is kept inside scenes gets lost at a cut, and single stills never show it.
- **A hero with limbs gets a skeleton.** `F.skeleton(name, { bones, parts })` in `picture/lib/rig.js` keeps the joints, lengths that never change and the list of its parts; how it looks is always drawn for this film. Lead a hand with `pose({}, { hand: [x, y] })`: it does not get longer to reach something, so let the hero step closer. Name every part that must not get lost (mouth, feet, a stamp it receives at a mark). `make.py draft` and `check` then report the seconds in which the hero is in the picture without one of them.
- **Features happen to the hero.** Keep one hero from the first second to the last. A sentence that lists what the product does is a sign that the picture is not doing its job.
- **Safe zones are for text only.** The picture goes all the way to every edge. The "one focus, generous whitespace" and `.safe-cap` rules in visual-storytelling.md are for daily clips and do not apply here.
- **Look rounds.** Write down the five weakest things, fix them, look again; at least three rounds before the full render. Three pictures show three kinds of mistakes: stills of all shots side by side (composition), `...-cuts.png` from the draft (what the hero has on the left of a cut must still be there on the right), and half-second strips like `still 0..8` (words over the hero, a face outside the frame, a press that nobody can see). Passing the technical checks does not mean the film is good.
- **These rounds are your own work.** Do not ask the user to approve stills. Show the draft and the finished film.
- **The user looks last.** Before you show a film, write every flaw you found yourself into `review.md` in the film folder, one line each with its second and what you did about it: `- 4.2 s: the stamp is gone after the cut → drawn from the mark on`. The review page refuses a film without this list or with an open line on it.
- **Draft.** `python3 make.py draft` renders the whole film small and at ten frames a second (on purpose; tell the user) and checks its pace, words, ground and cuts. Fix every `<<` there; a slow film needs more and closer shots, never shaking or random motion. `make.py check` measures the finished film the same way.

## 4c. Several Openings, One Film

The first three seconds decide whether anybody sees the rest, and nobody can tell beforehand which ones work. Make two or three openings of the finished film: `"openings": { "until": "turn", "names": ["question", "object"] }` in `film.json`, `F.opening({ question: …, object: … })` in the picture and `"opening": "object"` at a line of the script. `python3 make.py build --opening all` draws only the first chunks again. Let the openings differ in the idea (a question, an object, a face, a number), not in a colour. Then publish them as a test, see "Opening tests" in SKILL.md.

## 5. Procedural Sound & Brand Music (`sound/music.py`, `sound/sfx.py`, `sound/brand.py`)

- Build music from the product's world using `sound/instruments.py` (`pizz`, `marimba`, `bell`, `ens`, `whoosh`, `click`, `tick`, `paper`, `metal`, etc.) and `sound/players.py` (stage, street and kitchen: clarinet, accordion, frame drum, applause, curtain, a breaking vase) on a tempo grid aligned to `marks`.
- Use real silence (`film.json` → `silences`) before the turning point for contrast.
- Sync every visual hit in `sound/sfx.py` to the exact same `marks` or word timestamps, varying seed/pitch slightly on repeated hits. List everything that is pressed, cut or hit in `film.json` → `sync`, so that `make.py check` proves it is both seen and heard.
- `make.py sound` auto-ducks music under speech, masters to `-14.5` LUFS, and writes `out/<name>-<lang>-sound.png` (levels + spectrogram + red mark lines) so you can inspect pacing and balance visually even without speakers.
- **Standalone brand music (`python3 make.py music`):** `sound/brand.py` + `sound/export.py` export the film's score, a seamless background loop (for Stories/Reels), and a short sonic logo/signature from the exact same instruments.

## 6. Checks & Delivery (`python3 make.py check`)

Run `python3 make.py check` (or `make.py build`) to verify:
- `frames` (exact frame count), `odd frames` (single-frame glitches), `black` / `frozen` stretches
- `loudness` (~`-14.5` LUFS, peak `< -0.5` dBTP), `hiss` (seconds of steady noise, mostly an instrument that got wrong notes), `silence` floor, `sync` (< 50 ms audio/visual offset on `sync` marks)
- `text` (`checks/text.js` — flags any text too small on a 390px phone screen, clipped by the outer frame or an inner `ctx.clip()` container edge, hidden under Reels/Shorts/TikTok buttons, hidden by what it stands on, or always in the same spot) and `ground` (the world ends inside the picture)
- `parts` (`checks/parts.js` — a character that is in the picture without a part of its list; fix it, or say `hide` when it cannot be seen on purpose; also seconds in which the edge of a recording shows)
- `jumps` and `lips` (only with a recorded speaker: a jump of the picture that nothing covers, and voice against lips)
- `cuts` and `out/<name>-<lang>-<shape>-cuts.png` (both sides of every cut) — look at every pair: nothing the hero has gained may vanish, and any unscripted timestamp in `cuts` warns of a 1-frame teleporting arm, prop, or background jump
- `out/<name>-<lang>-<shape>-sheet.png` (1 frame per second overview) **plus watching/listening to the actual `.mp4`** — inspect motion and audio directly to catch rubber/extra limbs (never stretch an arm or spawn an extra paw/hand while resting limbs remain planted; never shrink a character to zero scale in place to exit), burst rays drawn over text, or harsh Foley effects.
- **Flashing:** run `node video/check.mjs work/<film>/out/<file>.mp4` on the finished film. A line that starts with `FLASHING` names seconds with more than three flashes a second over a quarter of the picture. That can set off a seizure, so slow them down, soften them or make them smaller.
- **Show it:** `node bin/review.mjs NAME --film work/<film>/out/<file>.mp4` puts the draft or the finished film on the private review page, and `node bin/review.mjs NAME PRIVATE_IP` opens the page. The user writes notes there while watching, each with its second. Read them with `node bin/review.mjs NAME --notes`, change the film, answer each note with `--done n1 "what has changed"` and put the new version on the page; an open note keeps the new version out.
- Always tell the user honestly what was verified and what was not (e.g., audio verified by measurement/spectrogram, ask them to listen once with headphones).
