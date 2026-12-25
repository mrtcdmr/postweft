# Visual Storytelling Guide for Video Templates

> Sections 3 and 4 are for daily clips. For a promo film, follow promo-film.md, section 4b.

Use this pattern when turning a topic into a documentary-style vertical video (`video/templates/explainer` is the built-in starter).

## 1. Hook & Pacing Structure

1. **Tension hook (`0.0–3.5s`):** Open with the high-stakes number, paradox, or turning point instead of a generic title or raw calendar date. Keep the on-screen headline to 5–6 punchy words. When running a chronological/anniversary series, combine a short time-capsule anchor (`"X years ago today"`) directly with the tension headline.
2. **Optional audio-visual micro-intro (`1.2–1.5s`):** After the opening hook lands, drop a fast mechanical date/chapter lock backed by `{ at, sfx: "telex", volume: 0.45 }` and `{ at, sfx: "stamp", volume: 0.50 }` so the channel stamp registers without hurting the 3-second hold rate.
3. **Visual progression:** Instead of static bullet cards, combine document camera zooms (`Story.cameraAt`), animated hand-drawn callouts (`Story.sketchUnderline`, `Story.sketchEllipse`), world/regional map routes (`Story.renderMap` + `Story.routeArc`), and tabular counters (`Story.countAt`).
4. **Honest CTA:** End with the next episode cliffhanger plus an episode-specific question or memory prompt. Never promise bonus custom videos you do not plan to actually produce.

## 2. Deterministic Browser Helpers (`/_lib/story.js`)

`capture.mjs` renders frame-by-frame (`window.render(t)`), so never rely on wall-clock CSS transitions or `setInterval`. Load `<script src="/_lib/story.js"></script>` inside `video.html`:

- **Sketch annotations (SVG):** Call `sketchUnderline`, `sketchEllipse`, `sketchBox`, `sketchBracket`, or `sketchArrow` inside `window.ready` after `document.fonts.ready`, then animate deterministically in `window.render(t)` via `Story.drawAt(handle, t, startSec, durSec)`.
- **World & regional maps (CC0 Public Domain):** Fetch `/_lib/world-110m.json` (or any local GeoJSON/TopoJSON inside `./assets/`) and render with `Story.renderMap(svg, data, { projection: "naturalEarth" | "mercator", fit: [lonMin, latMin, lonMax, latMax], extent, style })`. Draw animated corridors using `Story.routeArc(svg, proj(from), proj(to))` + `Story.drawAt(...)`.
- **Virtual document camera & tabular counters:** Use `Story.cameraAt(el, t, [{ at, x, y, s }, ...])` with `transform-origin` near your focal anchor (`6% 24%`) to avoid clipping the left edge, and set `font-variant-numeric: tabular-nums` on animated `Story.countAt(...)` readouts.
- **Illustrations:** Prefer line/ink editorial illustrations or vector diagrams in `./assets/` rather than synthetic photorealistic images pretending to be archival photography.

## 3. Minimal Editorial Design (Avoid the "AI Template" Look)

Short-form viewers scan a frame in under two seconds; they do not pause to read dense dashboards. Keep every scene editorial and uncluttered:

- **Skip eyebrow titles:** Avoid tiny all-caps kickers stacked above every heading (`BRIEFING #01`, `DATA REALITY CHECK`, etc.). Let the main headline stand on its own.
- **Skip colored card accent bars:** Avoid thick `border-left` / `border-top` colored stripes on cards — they are an instant visual tell of generic AI-generated layouts. Prefer clean typography, generous whitespace, and quiet hairline rules.
- **Avoid monospace overload:** Do not set every label, date, and tag in monospace (`JetBrains Mono`, `Courier New`). Pair one editorial serif (or strong display face) with one clean humanist sans in normal case.
- **One focus per scene, zero repetition:** Show at most one focal visual or 2–3 headline numbers per scene. Never repeat the same date twice on one frame, and never print long body paragraphs or closing question cards that merely repeat what the voice-over and captions already say.
- **Single focal stamp over lists:** When marking a list of items (e.g., 5 events or companies), keep the list clean and slam **one** central stamp across it rather than repeating small badges on every row.

## 4. Safe Zones & Single-Strip Captions

- Leave the right `~140 px` clear for platform action buttons.
- When scenes carry Whisper word-by-word captions (`CAPTION_TOP = 1450`), keep cards and maps inside a clean `.safe-cap` region (`inset: 96px 140px 510px 68px`) so captions never collide with visuals.
- Hook, micro-intro, and closing CTA (`t >= END`, skipped by `captions.mjs`) can use up to `bottom: 350px`.
- **Single-strip captions (default):** `CAPTION_STYLE = "strip"` renders captions inside one continuous translucent bar with only the spoken word highlighted by color (`--caption-fg`, `--caption-on-fg`, `--caption-bg`), avoiding choppy per-word pill boxes. Set `export const CAPTION_STYLE = "pills"` in `timeline.mjs` if a template explicitly wants separate word pills.

## 5. SFX Bus, Partial Re-Renders & Ad-Safety Pre-Check

- **SFX cues in `timeline.mjs`:** Use `{ at: 3.85, sfx: "stamp", volume: 0.5 }` (`stamp | telex | marker | whoosh | pop | shutter | cut`) or `{ at, file: "assets/sfx/custom.wav", sfx: true, volume: 0.4 }`. `mix.mjs` routes SFX through a dedicated uncompressed bus so voice makeup gain (`2.2x`) never over-amplifies sound effects.
- **Partial scene re-renders:** After editing only late scenes or CTA text, rebuild faster without re-capturing untouched opening frames:
  ```bash
  bash video/build.sh work/<dir> --from 13
  ```
- **Pre-TTS ad-safety check:** Audit narration lines before calling paid TTS providers:
  ```bash
  node bin/verify-copy.mjs --ad-safe --timeline work/<dir>
  ```
  If sensitive words trigger ad-suitability warnings, switch narration to neutral documentary phrasing and apply editorial masking on screen cards.

## 6. Cinema-Grade Multi-World Motion Craft (`/_lib/motion.js`)

For flagship brand films or silent kinetic-caption videos, go beyond stacked UI cards:

- **Build a visual metaphor, not a feature list:** Give each act a distinct physical world (e.g., Night/Myth → Warm Fibrous Paper → Architectural Blueprint) connected by a living motif (a drawn line, shuttle, compass, or character) and unite all worlds in a split-screen finale.
- **Integrate typography directly into each world (no floating dark box):** Pair real embedded `.ttf`/`.woff2` fonts in `assets/fonts/` — an editorial serif (e.g. Cormorant Garamond) for atmospheric openings, a bold grotesque (e.g. Bricolage Grotesque) for kinetic paper scenes, and a clean mono (e.g. IBM Plex Mono) with a blinking cursor for technical/audit scenes. Place words directly onto the canvas via `PostWeftMotion.drawKineticLine` or `drawTypeCursor` instead of putting a dark rectangle at the bottom.
- **Use physical motion & organic transitions:** Load `<script src="/_lib/motion.js"></script>` for damped springs (`spring`), overshoot easing (`E.outB`), procedural film grain (`applyGrain`), paper fiber (`paperCanvas`), ink-bleed wipes (`bleedMask`), smooth splines (`smooth` + `poly`), and multi-language/aspect helpers (`tx`, `pick`).
- **Inspect before full render & QA after:** Run `node video/capture.mjs work/<dir> sheet` to review 12 keyframes on one contact sheet before rendering all frames at 60 fps, then verify the final MP4 with `node video/check.mjs work/<dir>.mp4` (BT.709 color tags, LUFS/peak, zero single-frame glitches or freezes, no flashing). `build.sh` runs it by itself.
