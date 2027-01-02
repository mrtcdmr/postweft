# Generated Clips: Decide Before It Costs

Clips from a model (here with `bin/generate-media.mjs`, or by the user's own hand in Google Flow, Veo, Kling and the like) cost money for every attempt, good or bad. Nearly everything that goes wrong can be seen in the words or in a still beforehand.

## Generate at All?

Generate what cannot be drawn and need not be exact: weather, water, cloth, animals, a landscape, a material up close. Do **not** generate the product, its interface, its logo, writing, numbers, a real person or a proof of anything; those come from real pictures and from `video/film/`. One good clip inside a drawn film is worth more than eight that do not fit together.

## One File for All Clips

```text
@Mira: a woman of about sixty, grey plait, green wool coat
@Shop: a narrow repair shop, workbench under the window on the left, shelves of clocks behind it

## 1 The letter (8 s)
Close-up, the camera slowly pushes in. @Mira opens an envelope at the bench in the @Shop.
She reads, and her hand stops. Warm lamplight from the left, rain on the window.
We hear paper and the clocks. No music.
```

- `node bin/check-prompts.mjs clips.md --shape 9:16` names what contradicts itself, what is missing and who is described nowhere.
- `node bin/check-prompts.mjs clips.md --write` prints the finished prompts, with every `@name` written out in the same words each time.

The check reads English. An objection may be wrong; then keep the prompt and know why. No objection does not mean that the idea is good: for that there is [directing.md](directing.md).

## What a Clip Needs to Know

1. **Distance and camera:** one distance, one movement or none. "Pushes in while panning" gives neither.
2. **Who does what:** one event, and time to see what comes of it. The next event is the next clip.
3. **Where everything stands:** window left, door behind. Otherwise the room is built anew every time.
4. **The state of things now:** wet coat, half-eaten apple, lamp already lit. The model remembers nothing; "as before" means nothing to it.
5. **Light:** where from, hard or soft, what hour. In words: numbers such as 3200K can end up as writing in the picture.
6. **Sound:** what is heard, or silence. Spoken words fit at a little over two a second.
7. **The last picture:** how it stands at the end, if the next clip goes on from there.

## Keeping People and Places the Same

- **Pictures hold, words drift.** Whoever appears twice or is seen near needs a reference picture first, before a plain ground, one figure, not a whole sheet of views. Places and things that matter as well.
- What the picture shows is not described again; two versions of a face quarrel. Words then say only what is different and what happens.
- Decide for every seam: **a cut** (another distance, another place, said openly) or **it goes on** (the last frame of the clip before is the first of the next). Half of each is what does not fit together.
- Crowds need it too: the same people in the same clothes, from one picture of the group.

## Stills First

Make one still for each clip, lay them side by side and show them to the user. Wrong face, wrong room, wrong light: all of it is visible there, for a fraction of the price. Only then the clips, drafts on the cheapest level, the chosen ones once more on the best. Say beforehand how many attempts are meant and what they cost. Lengths, shapes and the number of reference pictures differ from model to model and change often; look them up in the tool itself on the day, before the shots are written.

When a clip fails, change **one** thing and say which. If the same fault comes three times, the shot is wrong, not the wording: another distance, a cut, or drawn instead.

## Where This Comes From

The order of work and the checks are PostWeft's own; the experience behind the rules was gathered from [google-flow-scripting-skill](https://github.com/agbelemi/google-flow-scripting-skill) (numbers in the picture, looking back, the state of things, stills first), [veo-tools](https://github.com/kdowswell/veo-tools) (one movement, opposites, the same words in every clip) and [google-flow-prompting](https://github.com/krishamaze/skills) (the picture defines, the word describes), all MIT.
