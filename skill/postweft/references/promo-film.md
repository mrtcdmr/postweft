# Promo Film Studio Guide (`video/film/`)

Use this workflow when the user asks for a flagship product launch film, trailer, teaser, or bespoke brand video (not just a quick Reel/carousel from `video/templates/`).

The goal is **not** a slideshow that *lists* features, but a short film where the viewer *experiences* the product's promise. Order of work: **idea → words → sound → picture**. Good drawing cannot rescue a weak idea.

**Start with [directing.md](directing.md)**, before you copy the folder or write a line of code: it finds the idea, writes and directs it, and has the questions for every look round; [directing-kinds.md](directing-kinds.md) has the spine for a short, a launch, an explainer, a how-to and a brand film. This page is the workshop that builds it.

## 1. Setup & Workspace

Never build the film inside the product's own source repository. Copy `video/film/` into a working folder (e.g. `work/<product>-film/`):

```bash
cp -r video/film work/<product>-film
cd work/<product>-film
python3 make.py setup      # installs Node/Python packages and Google Fonts from film.json
python3 make.py still 1    # renders a test frame
python3 make.py preview    # the film in a browser; every file you save shows up by itself
```

Requires Node 20+, Python 3.11+, FFmpeg (`libx264`), and visual inspection of generated frames.

## 2. Research, Brand Kit & `notes.md` (Claim → Source)

Read the product's docs, UI, repo, and name/logo story. **Collect the product's own brand materials first** (SVG logo, official colors, fonts, visual style, real screenshots with sample data, and any sound motifs) — build the film from those rather than inventing an unrelated costume. Keep `notes.md` in the film folder with:
1. **One-sentence promise:** `[Who]`, `[at what moment]`, now `[what no longer happens / what becomes possible]`.
2. **Claim → Source table:** Every claim in the film and captions must map to a verified source. Cut any line without a source, no matter how good it sounds.
3. **Feature triage:** List the product's notable features and mark each **in film** or **left out** (and why). If an important feature is left out, tell the user upfront or at delivery.
4. **Ask missing blockers once:** Ask only what you cannot deduce and what changes the output (destination URL, anything off-limits, paid voice-over cost confirmation). Decide the rest yourself and state your choices.

## 3. Idea & Script (Make the Promise Happen to the Film)

The idea comes from [directing.md](directing.md): the truth, 12 ideas through different doors, the tests, three ideas for the user to choose from (or the boldest one, if the user leaves it to you). When it is chosen, direct it on one page: `python3 make.py brief`, show the answers to the user, and compare the film with `brief.md` in every look round: ideas shrink while they are built. Then:
- Avoid: *"Tired of X? Meet Y!"*, opening with a logo, bulleted feature lists, *"game-changer"*, *"not just a tool, a companion"*, or cramming two ideas into one film.
- Structure (15s / 30s / 60s): **Hook** (something unexpected in the first 2s, no product name) → **World** (viewer feels the problem) → **Turn** (the promise happens inside the film, preceded by a beat of silence/pause) → **Proof** (at most 3 concrete beats, shown not listed) → **Name** (brand, 1 sentence, where to find it, held ≥ 3s).
- Name key moments in `film.json` under `marks` (`"turn": 8.7`) so picture, sound, and sync checks all reference the same timeline.
- Without a really good voice, make a **silent kinetic-text film**; a robotic one ruins a flagship film. Whether a voice is good enough is decided by ear, not by you: let the user hear a line of the script with `node video/compare-voices.mjs "line" ahenk edge-tts:VOICE "Now=take.mp3"` before you build on it. For Turkish, Ahenk is free and speaks on this machine: `work/ahenk/venv/bin/python video/ahenk.py "Line." work/<film>/narration/tr/1.wav --style calm` also writes `1.json` with the times of the words, and `python3 words.py narration/tr/1.json --take 1.wav --voice 1` turns that into a line of the script. A film with an AI voice is queued with `--ai-label yes`, and Ahenk's license asks for a credit in the caption (see `setup.md`).

## 4. Visual World (Unique to the Product)

Derive the film's material, light, palette (3–5 colors, saving one accent color exclusively for the turning point), and Google Fonts pairing from the product itself.
- **Avoid generic AI looks:** purple-blue gradients, floating neon dots/grids, glassmorphism cards, or copying another film's exact palette/motif. Every film should look only like its own product.
- **Pure function of time:** Every scene `(x, t, u)` must depend *only* on `t` (use `F.rng(seed)` / `F.fbm1/2`, never `Math.random()` or mutable state across frames), because `make.py picture` renders 5-second chunks in parallel.
- **Single stills first:** Render key moments side-by-side (`python3 make.py still 0.5 3 8.7 13 --shape tall`), inspect visually, critique ruthlessly, and iterate at least three times *before* rendering all chunks.
- **Vertical is redesigned, not cropped:** Use `F.pick(wide, tall)` and `F.tx(...)` so vertical (`9:16`) re-lays out scenes cleanly inside the safe zone (10%–80% vertical, 12% right margin clear of Reels/Shorts/TikTok UI). If the vertical cut will also run as a **paid social ad**, keep text inside `14%–65%` vertically so ad captions and CTA buttons never cover it.
- **Real physics:** Never hand-animate falling, stacking or colliding objects. `F.physics` and `F.bounce` work them out before the first frame and hand every hit to the sound, see 4d.
- **Real footage:** A screen recording or a phone video belongs in the film when it proves something a drawing cannot. Name the part in `film.json` → `clips` and show it with `F.clip(x, "demo", t - F.at("proof"), X, Y, w, h, { r: 40 })`: inside a drawn phone, under a drawn hand, or as the whole picture. Its sound comes with `clip("demo")` in `sfx.py`. Record with sample data; no real names, messages or numbers.
- **Somebody who speaks:** a recording of a person can carry the whole film, in their own room or cut out into a drawn world, edited by its words. Read [recorded-person.md](recorded-person.md) first.
- **Store badges:** Use `F.badges(x, ["app-store.svg", "google-play.svg"], { y, h })` to render unmodified store badges side-by-side at matching height.

## 4b. A Full Frame That Moves

This page is a summary. If the `tanitim-videosu` skill is installed next to this one, read all of its references and look at its example sheets before you start.

- **Shot list before drawing:** `plan.json`, checked and drawn as a storyboard by `python3 make.py plan`, see [directing.md](directing.md). A new picture at least every 3 seconds. Change the distance from shot to shot, and let the hero fill more than half of the frame in a third of them.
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

## 4d. Tools for What Drawing Cannot Do

Each of them is optional and belongs in a film only when the idea asks for it; a spinning phone does not rescue a weak one. `README.md` in the film folder (Turkish) has every setting, and the comment at the top of the named file says the same in English.

| The idea needs | Use | File |
|---|---|---|
| A whole world of one material, when the product has none of its own | `python3 make.py looks [paper chalk …]` shows one scene in all of them, then `const P = F.look("paper", { main: "#2457C5" })`: `P.ground`, `P.put` + `P.piece`, `P.line`, `P.words`, `P.finish`. One look per film ([all eight side by side](../../../docs/looks.jpg)). Set its font in `film.json` first | `picture/lib/look.js`, `picture/looks/` |
| One cut that is part of the story: paper tears, ink spreads, a curtain opens | `make.py add transitions`, then `make.py transitions 8.7 paper ink` shows the ready ones on the film's own cut. In `film.js`: `{ from: "turn", …, through: "PaperTear", over: 0.7 }`; the scene before runs on until then | `picture/lib/through.js` |
| The product as a thing: a phone with the real screen, a parcel, a card, solid letters, the logo, a `.glb` of the product | `make.py add three`, `F.three(x, { model: "phone", x, y, h, turn, tilt, screen })`. Also there: `ball` (brass), `string` (a twisted cord between two pegs that bends where it is struck), `bar` (of a glockenspiel), `finger` (a forefinger that presses; `x, y` is its tip, `press` 0…1). The film's own models go into `picture/models/` | `picture/lib/solid.js` |
| Things that fall, pile up, or fly apart and come together again | `make.py add physics`, `F.physics("coins", { … })` at the top of the scene file | `picture/lib/physics.js` |
| Something that lands on the beat or on a word | `F.bounce("ball", [[second, x, y], …])`; `ball.stands` says where a thing must stand, and how it must be turned, to send it on | `picture/lib/physics.js` |
| A small animation somebody already made (check its license) | `F.lottie(x, "heart.json", t - F.at("like"), cx, cy, h, { colors })` | `picture/lib/lottie.js` |
| An hour, a mood, a shadow: the picture is lit instead of coloured in | `F.light(x, { ...F.mood(t, [["turn", "night"], ["turn+1.2", "morning"]]), lights, shade })`, last of all, after `F.view` | `picture/lib/light.js` |
| Somebody who puts, takes, pushes, turns a page | `F.hand(x, { x, y, k, r, pose: ["open", "pinch", u], color, sleeve })`, without a colour as a shadow | `picture/lib/hand.js` |
| Paper that folds, turns, stands up; a door, a letter, a pop-up book | `F.fold(x, canvas, { x, y, w, h, hinge, a, curl, folds, back })` | `picture/lib/fold.js` |
| A camera that goes into the picture, past things that are out of focus | `F.depth(x, F.fly(t, stations), planes, { haze, blur })` | `picture/lib/depth.js` |
| Real instruments | `from orchestra import *`, see section 5 | `sound/orchestra.py` |

- **Two ways to tie picture and sound.** What the eye follows obeys the beat: write the seconds and places of its hits, `F.bounce` finds the way between them and how everything that is hit must stand, and the score takes its notes from `zip(hits("ball"), TUNE)`. A crowd obeys physics: let it fall, and give every hit a note of the chord of that moment. `example-orchestra/` does both; `picture/scenes/world.js` is the place to begin.
- **Metal is what it mirrors, depth is one shadow.** `metal: 0.95, rough: 0.22` shines because the studio puts a room around it. Give all things of a shot to one `F.three` call, with one light and one wall (`shadow: { wall: -46 }`): a card that rises while it turns then throws a larger, softer shadow without being told.
- **What was struck swings and dies away:** `a * Math.exp(-4 * u) * Math.sin(2 * Math.PI * 8 * u)`, with the force of the hit in `a`.
- **One or two transitions in a whole film,** kept for the turning point and chosen by the film's material. All other cuts are cuts. They begin gently; one that comes with a hit in the sound needs `ease: F.E.outQ`, or the picture trails behind it (`sync` in `make.py check` shows by how much).
- **What is hit is heard.** `for h in hits("coins"): S.add(…, h.t, -20 + h.db, h.pan)` gives every hit its sound, as loud and as far left as it is seen. Take a note of the chord of that moment and the rain of things becomes part of the music.
- **Put the film's own drawings on the things:** the screen of a phone, the front of a card and the side of a box take any canvas (a small one of its own, not `F.layer`), drawn again in every frame if you like. A Lottie heart drawn on that canvas turns with the phone.
- **Give the wall a place** when things turn over, come or go: `F.three(x, things, { shadow: { wall: -60 } })`. Otherwise it moves with them and the shadows jump.
- **Light, hands, paper and depth need nothing to be installed** and go together: `example/` is a small scene with all four, its plan and its sound. Copy it over a fresh film folder (`cp -r example/. .`) and look at it before you write your own. A thing that is scaled, faded or slid into the picture is nearly always better unfolded, dropped or put down by a hand.
- Such frames take 0.2 to 0.9 seconds each without a graphics card. Look at stills and the draft first; `FILM_GPU=1` uses a graphics card, `FILM_BROWSER=/usr/bin/chromium` a browser that is already there.

## 5. Procedural Sound & Brand Music (`sound/music.py`, `sound/sfx.py`, `sound/brand.py`)

- Build music from the product's world using `sound/instruments.py` (`pizz`, `marimba`, `bell`, `ens`, `whoosh`, `click`, `tick`, `paper`, `metal`, etc.) and `sound/players.py` (stage, street and kitchen: clarinet, accordion, frame drum, applause, curtain, a breaking vase) on a tempo grid aligned to `marks`.
- **A real orchestra:** `sound/orchestra.py` plays recorded instruments (strings bowed, short and plucked, harp, woodwinds, brass, piano, timpani, drums, cymbals): `play("violins", ["D4", "F#4"], 2.4)`, `play("cellos short", "D2", force=0.8, seed=k)`, `hit("cymbal swell", 1.5)`. `python3 sound/orchestra.py` lists them with their reach. The recordings (VSCO 2 Community Edition, CC0) are fetched one by one when first used. Change `seed` and `force` from note to note, and begin with one instrument: the entry of the others is the effect.
- Use real silence (`film.json` → `silences`) before the turning point for contrast.
- Sync every visual hit in `sound/sfx.py` to the exact same `marks` or word timestamps, varying seed/pitch slightly on repeated hits. List everything that is pressed, cut or hit in `film.json` → `sync`, so that `make.py check` proves it is both seen and heard. A small bell that is struck is `dome(1400)`, its second blow `dome(1400, back=1)`.
- `make.py sound` auto-ducks music under speech, masters to `-14.5` LUFS, and writes `out/<name>-<lang>-sound.png` (levels + spectrogram + red mark lines) so you can inspect pacing and balance visually even without speakers.
- **Standalone brand music (`python3 make.py music`):** `sound/brand.py` + `sound/export.py` export the film's score, a seamless background loop (for Stories/Reels), and a short sonic logo/signature from the exact same instruments.

## 6. Checks & Delivery (`python3 make.py check`)

Run `python3 make.py check` (or `make.py build`) to verify:
- `frames` (exact frame count), `odd frames` (single-frame glitches), `black` / `frozen` stretches
- `loudness` (~`-14.5` LUFS, peak `< -0.5` dBTP), `hiss` (seconds of steady noise, mostly an instrument that got wrong notes), `silence` floor, `sync` (< 50 ms audio/visual offset on `sync` marks)
- `text` (`checks/text.js` — flags overlapping labels, text too small on a 390px phone, text clipped by the frame or an inner `ctx.clip()`, text under app controls, obscured words, and repeated title placement) and `ground` (the world ends inside the picture).
- For a planted character, call `contact(ctx, "rear foot", footY, floorY)` from `picture/lib/layout-audit.js` while the foot should be on its support. Pass coordinates in the current scene transform. Skip a declared jump. Use `widthLimit(ctx, "prop", propWidth, maxScreenPixels)` on a prop with a shot-specific size budget. Both checks report time ranges in the same layout scan as text.
- Label competing foreground sounds in `Stem.add(..., lead="short name")` (Python keyword argument). `sound` and `build` flag differently labelled parts in the same stem when both stay audible at similar levels for at least 100 ms. Use the same label for one intentional phrase, keep accompaniment unlabelled, and listen to the result.
- `reading` (`checks/text.js`: a line of three words or more that is gone before a first reader is through with it, unless it is spoken at the same time)
- `out/<name>-<lang>-<shape>-blows.png` (`checks/blows.py`: the place of every `sync` mark very near, 0.2 and 0.07 s before, at, and 0.07 s after the blow) — look at every row: does the finger really touch, does the thing answer at once? It looks where most of the picture changes. Tell it where the touch is: `film.json` → `"places": { "tap": [837, 1180] }` in pixels of the film, two points as `[[x, y], [x, y]]`, one per shape as `{ "tall": […], "wide": […] }`. `python3 make.py blows` draws the sheet alone, and a draft draws it with every frame of the film too
- `directing` and `out/<name>-<lang>-<shape>-direct.png` (`checks/direct.py`: the first picture, light and ground, the moment, what lives after it, the breath before it, balance, the last picture). It asks a director's questions, and a good film may answer one of them differently: then write why into `review.md`
- `parts` (`checks/parts.js` — a character that is in the picture without a part of its list; fix it, or say `hide` when it cannot be seen on purpose; also seconds in which the edge of a recording shows)
- `jumps` and `lips` (only with a recorded speaker: a jump of the picture that nothing covers, and voice against lips)
- `cuts` and `out/<name>-<lang>-<shape>-cuts.png` (both sides of every cut) — look at every pair: nothing the hero has gained may vanish, and with a `plan.json` every change that no shot announced is marked `<<`: a teleporting arm, prop, shadow or background, or a shot missing in the plan (cuts inside a shot go into its `"cuts": [3.2]`)
- `out/<name>-<lang>-<shape>-sheet.png` (1 frame per second overview) **plus watching/listening to the actual `.mp4`** — inspect motion and audio directly to catch rubber/extra limbs (never stretch an arm or spawn an extra paw/hand while resting limbs remain planted; never shrink a character to zero scale in place to exit), burst rays drawn over text, or harsh Foley effects.
- **Flashing:** run `node video/check.mjs work/<film>/out/<file>.mp4` on the finished film. A line that starts with `FLASHING` names seconds with more than three flashes a second over a quarter of the picture. That can set off a seizure, so slow them down, soften them or make them smaller.
- **Show it:** `node bin/review.mjs NAME --film work/<film>/out/<file>.mp4` puts the draft or the finished film on the private review page, and `node bin/review.mjs NAME PRIVATE_IP` opens the page. The user writes notes there while watching, each with its second. Read them with `node bin/review.mjs NAME --notes`, change the film, answer each note with `--done n1 "what has changed"` and put the new version on the page; an open note keeps the new version out.
- Always tell the user honestly what was verified and what was not (e.g., audio verified by measurement/spectrogram, ask them to listen once with headphones).
