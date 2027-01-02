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
We hear paper and the clocks. No music, nobody speaks.
```

- `node bin/check-prompts.mjs clips.md --shape 9:16` names what contradicts itself, what is missing and who is described nowhere.
- `node bin/check-prompts.mjs clips.md --write` prints the finished prompts, with every `@name` written out in the same words each time.

- `node bin/check-prompts.mjs clips.md --made "1 The letter (8 s)"` notes that this clip exists. From then on the check also says which clips to **keep**, which to **look at again** because their own prompt has changed since (with the sentences that changed), and which are still to be made. A change in one clip does not mean that all later ones are made again; if the finished clip already shows the new detail, keep it and note it again.

The check reads English. An objection may be wrong; then keep the prompt and know why. No objection does not mean that the idea is good: for that there is [directing.md](directing.md).

## What a Clip Needs to Know

1. **Distance and camera:** one distance, one movement or none. "Pushes in while panning" gives neither.
2. **Who does what:** one event, and time to see what comes of it. The next event is the next clip.
3. **Where everything stands:** window left, door behind. Otherwise the room is built anew every time.
4. **The state of things now:** wet coat, half-eaten apple, lamp already lit. The model remembers nothing; "as before" means nothing to it.
5. **Light:** where from, hard or soft, what hour. In words: numbers such as 3200K can end up as writing in the picture.
6. **Sound:** what is heard. If nobody is to speak, say so, and do not mention mouth or lips at all: the model likes to invent words. Spoken words fit at a little over two a second, one or two short lines, no dots in the middle; write them in their own language with all its letters, say which language it is, and give the directions in English. If subtitles appear in the picture, write the line after a colon instead of in quotation marks.
7. **The last picture:** how it stands at the end, if the next clip goes on from there.

## Keeping People and Places the Same

- **Pictures hold, words drift.** Whoever appears twice or is seen near needs a reference picture first, before a plain ground, one figure, not a whole sheet of views. Places and things that matter as well.
- What the picture shows is not described again; two versions of a face quarrel. Words then say only what is different and what happens.
- Decide for every seam: **a cut** (another distance, another place, said openly) or **it goes on** (the last frame of the clip before is the first of the next). Half of each is what does not fit together.
- Crowds need it too: the same people in the same clothes, from one picture of the group.

- Before you hand the clips over, go through each pair of neighbours: does the place fit (who came in through which door)? Who holds what? Clothes, hair, wet or dry? Is everybody who is looked at in the picture? Does anybody know something they cannot know yet? The same hour? Has everything that was promised been seen?

## What Goes Wrong Again and Again

| It fails | Do this instead |
|---|---|
| A hand opens a door, a fridge, a lock; several movements of a hand in a row | Cut around it: the door is already open, the glass already full; or the hand leaves the picture, we hear it, it comes back |
| Something changes in the middle of the clip: light, clothes, place | That is a cut, not a sentence. A change only at the very end |
| Two people talk, and the listener's face melts | Near: only the speaker, the other one is not mentioned. Further away: the other one only from behind, back of the head and shoulders |
| Things float, slide, stick | One sentence on how it moves: "the coat swings after her and settles", "the cup tilts with the wrist" |
| "No ring on the hand", "no people" | Say what is there: a bare hand, an empty street |
| The camera moves although it should not | "Static shot, no camera movement", not "locked tripod": that one may stand in the picture |
| Small things that matter to the story: a ring, a switch | Draw them, film them, or tell them by sound and timing |

If the camera stands low, whoever is in the picture has the power; from above they have lost it. Choose by who should have it in that second, otherwise stay level with the eyes.

## Stills First

Make one still for each clip, lay them side by side and show them to the user. Wrong face, wrong room, wrong light: all of it is visible there, for a fraction of the price. Only then the clips, drafts on the cheapest level, the chosen ones once more on the best. Say beforehand how many attempts are meant and what they cost. Lengths, shapes and the number of reference pictures differ from model to model and change often; look them up in the tool itself on the day, before the shots are written.

When a clip fails, change **one** thing and say which. If the same fault comes three times, the shot is wrong, not the wording: another distance, a cut, or drawn instead.

## Where This Comes From

The order of work and the checks are PostWeft's own; the experience behind the rules was gathered from [google-flow-scripting-skill](https://github.com/agbelemi/google-flow-scripting-skill) (numbers in the picture, looking back, the state of things, stills first), [veo-tools](https://github.com/kdowswell/veo-tools) (one movement, opposites, the same words in every clip) and [google-flow-prompting](https://github.com/krishamaze/skills) (the picture defines, the word describes), [ai-video-prompting](https://github.com/raphaelbgr/ai-video-prompting) (invented speech, which clips to make again, what fails again and again, neighbours in pairs) and [video-director](https://github.com/uniqaiapp/video-director) by UniqAI (one sentence on how things move), all MIT. They are reports from practice, some of a single production: models change, so believe the clip before the rule.
