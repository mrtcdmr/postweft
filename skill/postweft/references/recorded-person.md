# A Film From a Recording of a Person (`video/film/`)

Somebody recorded a person who speaks: a lesson, an introduction, a story. This guide turns it into a film that people want to watch. Set up the film folder as in [promo-film.md](promo-film.md) first; everything there about idea, shots, look rounds and delivery holds here too.

**What was asked for?**
- If the user wants a **fast turnaround** (cut pauses and fillers, reframe to 9:16, clean the voice, burn in captions, or assemble the best lines from multiple takes) without custom animated scenes, use the single-pass CLI tools directly:
  - `node bin/quick-edit.mjs talk.mp4 --transcript words.json --no-pauses --no-fillers --for reels --focus auto --captions auto --clean -o out.mp4` (run `--sentences` first to pick lines with `--keep 1,3,5`, or `--max-seconds 30` to prompt for selection; `--focus auto` tracks the speaker's face/subject smoothly).
  - `node bin/highlights.mjs talk.mp4 --transcript words.json --lang tr --count 3 --render --for reels` to pull the top short clips out of a long recording automatically.
  - `node bin/takes.mjs scan <dir> --lang tr` → `plan --picks "take1:1,take2:2" -o edl.json` → `render edl.json -o out.mp4 --for reels --captions auto --clean` (or `export edl.json --format fcpxml -o cut.fcpxml` / `--format otio` for DaVinci Resolve, Premiere, or Final Cut).
  - `node bin/review.mjs NAME --film talk.mp4 --transcript words.json` lets the reviewer click words in the browser to strike them out, preview playback skipping those stretches, and save cuts (`node bin/review.mjs NAME --cuts`).
- If the user wants a full film ("make it interesting", "surprise me", custom backgrounds, cutouts, props, original score), follow the full `video/film/` studio workflow below.

## 1. The Person First

A drawn teapot does not have to live with the film afterwards. A person does.

| Free to do | Never |
|---|---|
| Shorten pauses, change the framing | Speed up or pitch the voice, make them say what they did not say |
| Change background, light, colours | Change the face, the body, the age, the expression |
| Put them on a stage that is plainly drawn | Show them in a real place, at an event or next to somebody where they were not |
| Lower the hiss, lift a word that falls away | Cut and join sentences so that they mean something else |
| Leave out "um", breaths and dead air | Leave out a hesitation that says something: a pause before a hard word is part of it |

- **Joke with the person, never about them.** A slip of the tongue or a half-closed eye is not material. The scene, an object or the timing is funny; the person stays in charge.
- Nothing passes in front of the face or chest, and nothing falls on them.
- **Ask before the recording leaves the machine.** Uploading it for transcription, voice or picture work is sharing it. Everything in this kit (word times, cutting out, cleaning the voice) runs locally.
- Children or bystanders in the picture: ask the user whether they agreed; without a yes, leave those moments out.
- Work on a copy. Do not guess name, gender or job from the picture.

## 2. Know the Recording

```bash
python3 make.py recording talk.mov     # the file lies in assets/
```

It prints old cuts, quiet places, noise and the frame rate that suits the film, and makes a sheet with one picture a second. Look at it, then write a table into `notes.md`: *second · what they say · what can be seen · unusable (why)*. Also note what stands behind them, where they raise a hand, smile or look into the camera, and into how many parts the content falls.

- **It was edited before:** list old transitions, burnt-in text and the reach for the camera under `skip`. If text or music lies over all of it, ask for the original instead of cleaning it.
- **Frame rate:** the film's `fps` is the recording's rate or twice that. 60 pictures a second in a film with 24 stutter.
- **Resolution** limits how close you can go: a recording 720 pixels wide gets soft when the face fills the frame.

## 3. The Idea Is Already in the Recording

Transitions, labels and stickers make a recording faster, not more interesting. A good idea brings out something that is already there:

| Look at | It becomes | Example |
|---|---|---|
| A thing behind them | The place of the film | A curtain in the room: the film plays in a theatre |
| A word with two meanings | Both are shown | An *act* is a part of a play and something you do |
| The shape of the content | The shape of the film | Seven rules: seven acts, seven lamps, seven notes |
| A gesture | It starts something | The hand goes up and the light goes on |
| What they say | It happens at that moment | "Things like that happen", and the vase breaks behind them |
| Contrast | Calm person, busy surroundings | The set is built in a hurry while they talk on |

Do not dress another recording in these examples; ask the same questions about yours. Three things then make a film of it:

1. **One running joke in three beats:** set it up, let it grow, pay it off where nobody expects it.
2. **Every part gets its own small world** under one rule that never changes.
3. **An end that gathers everything,** and then one useful picture (the whole list, the recipe) that stands still for at least three seconds. People save that one.

An order that worked for a list of seven items in 52 seconds: title and promise on the very first frame, voice within 0.2 s; an opening of 7 s in which all items appear in rhythm; 5-7 s for each item (name, reveal, one object that does one thing, close); once in the middle the pattern breaks; the joke pays off in the item before the last; everybody comes back for 2 s; the list stands for 3.5 s.

**Test:** take your additions away. If the content is as clear as before, they were decoration. If the eye does not go to the person first, the scene is too full. Keep a list of all words that you wrote for the screen yourself; the user has to see it.

## 4. When Is Every Word Said?

| Way | When |
|---|---|
| A transcription tool on this machine (`faster-whisper`, `whisper.cpp`) | First choice: free, nothing is uploaded, and it writes the words too |
| The text alone | No tool. Take the words from the user or from captions in the recording, with a new row wherever the speaker breathes |
| A service | Only after the user agreed |

```bash
python3 make.py words talk transcript.json    # or talk.txt; prints lines for script/<lang>.json
```

With `--tight` (transcript only) the lines come out already cut: without "um" or "ııı", without dead air, one right after the other. It lists what it left out and names repeated or doubtful words, but does not cut those: listen, or ask. Tight is for tips and announcements; a story needs its pauses (`--pause 0.6` leaves more).

A transcript is any JSON with a list of words and their start and end. Correct words that were heard wrongly, leave the times alone. With text alone the beginning and end of every row are measured, but the words inside a row are estimated: good enough for captions that light up, not for a cut in the middle of a row.

## 5. Editing

`film.json` → `"clips": { "talk": { "file": "talk.mov", "cutout": "face", "skip": [[7.1, 8.5]] } }`. Every line of the script is one breath of speech with the times of the recording, and `at` is its place in the film:

```json
{ "id": "say1", "clip": "talk", "at": "act1+0.5", "words": "The 8.76 8.90|first 8.90 9.30|is 9.30 9.44|easy. 9.44 10.10" }
```

- **Voice and action within two seconds.** Leave out the greeting and the breath before it. A strong sentence may move to the front if it still means the same there.
- **Put the words on the beat.** Choose the tempo and set `at` on beats or half beats. Speech keeps its own speed and only the gaps shrink; that alone makes the film feel quick.
- **Things happen between the words.** Calm scene while they speak; in the pause the set changes, an object falls, the music comes forward.
- **Leave some gaps on purpose:** half a second after a joke, silence before the crash.

`make.py sound` prints the seconds at which the picture has to jump (`F.jumps`). A jump is no mistake, a naked one is:

| Cover | Mind |
|---|---|
| A cut | The face gets at least a quarter larger or smaller, or clearly moves. Half a difference looks like a stutter. `F.talk(x, t, { punch: 1.3 })` does that at every second jump |
| Something that passes in front or closes | Change on the frame on which it hides everything |
| A new set, a turning stage | On the same frame |
| Another picture (object, screen, text) | The voice goes on without the person, for at least one second |

There is only one of them in any frame: a dissolve between two takes shows the person twice.

## 6. Picture

**In their room or cut out?** If the idea puts the person into another world, cut them out (`"cutout": true`, `F.person`). If not, leave them in the room (`"cutout": "face"`, `F.talk`): more natural and much faster.

```js
const F = require("../base");
const { H, K, L, TALL } = F;
module.exports = (x, t) => {
  F.talk(x, t, { punch: 1.3, up: 0.4 }); // closer at every second jump, which makes it a cut
  K.captions(x, t, L, { y: H * (TALL ? 0.72 : 0.82), col: "#fff", hl: "#ffd23f", box: "#111" }); // a few words at a time
};
```

**Pale, dark or yellowish?** `"color": true` at the clip in `film.json` puts light and colours right, gently; a good recording hardly changes. `"color": { "like": "other" }` makes it match another clip, for two takes in one film. `make.py recording` prints a `colours` row and shows before and after in `…-color.png`: look at the skin. It corrects the camera, not the person.

`F.person(x, t, { x, y, size })` places the cut-out person by the middle and the height of the face:

- **Light makes them belong there:** `tint` (colour of the scene), `light`, `rim` (light from behind), `shadow`. A little of each; without them the person looks like a sticker.
- Look at the edges on a light and on a dark ground. If the hair still shows the old wall, a ground close to that colour usually solves it.
- The lower edge of the recording must not show: let the person leave the frame at the bottom, or put a table or a stage edge in front (`covered: true`).
- `python3 make.py strip 12 12.5` shows every frame of the finished film side by side: the edge of the hair must not flicker.

In both cases captions stay off the face and out of the apps' buttons, they change on the same frame as the cut, and objects next to the person have a believable size.

## 7. Sound

- **It stays their voice.** The kit lowers steady noise by up to 12 dB, removes rumble and lifts a falling word by at most 4.5 dB. If it sounds dull or watery, use less: `"voices": { "talk": { "hiss": 6 } }`.
- **Music leaves room for the words:** low and sparse under speech, the tune between the sentences. `make.py sound` names every word that is covered (`<< nearly covered`); turn the music down there, not the voice up.
- A new take begins with its picture, never before it, or the lips seem wrong.
- One big effect per part, the rest small. `sound/players.py` has instruments and noises of a stage, a street and a kitchen (clarinet, frame drum, applause, curtain, a breaking vase).

## 8. Checks and Delivery

`make.py check` has three more rows here: `jumps` (`<<`: same face, same place, same size, same surroundings; cover it), `lips` (more than 45 ms between lips and voice is noticed) and `parts` (seconds in which an edge of the recording shows). Then look yourself: every jump frame by frame with `strip`, the face on both sides of every cut and on the cover (eyes open, natural expression), the whole film without sound, and once with the eyes of the person in it. Would they smile or be embarrassed?

Tell the user:

1. The words on the screen that you wrote, and the sentences you left out.
2. That face, voice and speed are untouched, and what did change (background, pauses, left-out "um"s, colours, hiss).
3. What you measured and that you did not listen, if that is so.
4. **That the person in it should see the film before anybody else does.**

`make.py pack` puts the recording into the ZIP as well: do not pass it on without permission.
