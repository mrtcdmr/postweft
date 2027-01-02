# Directing: Shots by What They Make Us Feel

For the shot list (`plan.json`), when the idea is chosen. Look up the **feeling**, not the effect. A card is a starting point: design it once more with things that exist only in this film's world. Two or three cards carry a film; a film made of ten is a showreel.

Every card names the tools of the film studio. `example/` in the film folder is a small scene that uses light, a hand, folding paper and a flight together; read its code before you write your first one. `example-orchestra/` is a whole film in which a ball plays everything it hits: for metal, cord, paper that tears, and sound that comes out of the picture.

## Closeness and Tension

| Feeling | What happens | How | Beware |
|---|---|---|---|
| Curiosity | We see the end of something first: a hand lets go, a thing still rocks, steam over a cup nobody drinks | Begin at a negative second of the movement: `u = tw(t, -0.4, 0.9)` | The first picture must already show what it is about |
| A secret | So near that we do not recognise it; it becomes clear only when the camera goes back | `F.shot` from `z: 6` to `z: 1.2`, slow, one cut fewer than you want | Texture has to hold at that size: grain, fibres, scratches |
| Unease | Everything stands still except one small thing | A still camera, one moving part, a low tone that stops | More than two seconds only if the sound changes |
| Pressure | The room gets smaller: things come into the frame from all sides and stay | `F.physics`, or planes that move towards the middle in `F.depth` | Keep a way for the eye to the hero |
| Expectation | It begins three times, and each time it stops a little later | The same movement cut off at 30, 60, 90 percent, the tune with it | The fourth time must be another event, not the whole of the same one |

## The Moment

| Feeling | What happens | How | Beware |
|---|---|---|---|
| Wonder | Something flat turns out to be a world, and we go in | `F.fold` with `hinge: "bottom"` from -88 to 0, piece by piece, then `F.fly` between the same drawings in `F.depth` | Do not show the opened thing as a poster: go in within a second and a half |
| Relief | The light comes back | `F.mood(t, [["turn", "night"], ["turn+1.2", "morning"]])`, a window or a door that opens | Dark long enough before, or nobody notices |
| Shock | The sound is cut and one thing lands | `silences`, then one hit; `F.bounce` or a hand that puts it down | Once in a film |
| Being caught | The shadow is there before the one who throws it | `F.light` with `shade: [{ up: 200, draw: hand }]`, the hand itself a second later | The shadow must be readable: a simple outline |
| Recognition | What we took for a sign of the app was a real thing all along: it makes its sound, and the world it belongs to opens around it | One thing in two worlds, see below | The thing itself may not jump, fade or be swapped while the world changes |
| Triumph | What was small fills the picture, and the camera has to step back | The hero grows out of the frame, then a cut to `vast` | Needs a small one before it |
| Irony | The picture does the opposite of the sentence | Words and event fall apart on the same beat | Never explain it |

## Afterwards

| Feeling | What happens | How | Beware |
|---|---|---|---|
| It was real | Something from the other world is still lying there | A single object that falls into the last shot, with its shadow meeting it on the ground | Do not point at it |
| Missing | An empty place that has the shape of what was there | Light falls on it, dust or a ring marks it; the rest of the table is full | A drawn frame of dashes looks like a layout mistake |
| Calm | The first shot again, at another hour | The same camera, another `F.mood`, one thing changed | The changed thing must be the point of the film |
| Longing | The hero gets smaller and does not turn round | `vast`, the camera stands, the tune loses its instruments one by one | Let it end before it is over |

## Between Two Shots

- **Cut on the movement.** The hand reaches out here and takes there. The eye forgives everything while something moves.
- **Two sizes apart.** From close to medium nobody sees a cut, only a jump; from close to wide it is a statement. One size is enough if the angle changes as well.
- **One movement of the camera, one event.** If a shot needs two, it is two shots.
- **The same shape** on both sides of the cut (a cup from above, then the sun) ties two worlds together without a transition.
- **The sound comes first.** Let the next place be heard half a second before it is seen.

## One Thing That Means Something

The strongest thread through a film is one simple thing from the product, a ring, a thread, a dot, a card, whose **states mean something**, always the same. Write them down before the first shot:

| State | Means | In shot |
|---|---|---|
| the ring is open | somebody is still waiting | 1, 3 |
| the ring closes | it has arrived | 5 |
| the ring closes around the name | that is who did it | 7 |

The second time the viewers have learnt it, the third time it needs no words. Something that only floats along is decoration: give it a state or take it out. The same goes for the ground. Write its row down (dark, dark, light, dark, light) and let it turn with the story, not for variety.

After a picture full of things comes one that is nearly empty, with one line or one thing in it. Two crowded ones in a row are one too many.

## One Thing in Two Worlds

The best surprise of a short film: the basket on a button fills up, and it is the basket on somebody's arm at the market. Nothing is explained, because the sound and the picture keep the same secret. Look for it where the product uses a **word or a sign that is also a thing**: bell, basket, key, drawer, thread, board, stamp.

1. Draw the whole last picture first, with the thing where it really belongs. It is one drawing from the first frame to the last, in the measures of that world.
2. Put the camera so near that only the thing fits in, about ten times. Go back with `F.shot` (its zoom is even to the eye) or with keys on the logarithm of the zoom.
3. Lay the first world over the other one: `F.hole(x, cx, cy, u, () => cover(x))`, and after it draw the thing **once more at the same place**. What holds it (bar, hook, hand) stays under the cover, or the secret is out in the first second.
4. Let the blow open the hole. A ring along its edge is the sound made visible.
5. Show the other world once before, small and where nobody looks for it: as a reflection in the metal, a colour, a pattern.
6. Move the background less than the thing while the camera goes back, and keep the thing in the picture until the eye has found its new place.

**Two blows, two jobs.** If something rings, knocks or stamps twice, the first says *what* happened (a number, a mark), the second changes the world. Put the strongest change of the picture on the second mark itself; a change that gathers speed slowly is seen a tenth of a second late.

## Draw the One Thing with Care

A film is believed for the one thing we see near. Draw that one three times as richly as the rest, and everything that stands next to it with the same line.

- **Lines twice:** every bar, wire and tube is the same path three times: dark and wide, then its colour, then a thin light line moved a little towards the light. Outline, body and shine without a filter.
- **Metal is contrast:** a gradient across the form with five to eight stops in which dark and light alternate sharply. Two stops look like plastic.
- **Light in hard shapes:** clip to the body and lay large shapes of three tones over it, one nearly white spot, and a reflection of the place it stands in.
- **It has to work:** a pin it turns on, a spring, a screw, a cable that ends somewhere. Parts keep their length. Work out the angle at which it touches from its measures; do not try it by eye.
- **Details where the eye rests:** the mark of a maker, rivets, weave, a worn edge. Three places, not everywhere.
- Look at it alone and large before it moves (`still 1 --crop=x,y,w,h`). A weak drawing does not get better by moving.

## The Last Picture

It is seen longest, it is the one people take a screenshot of, and it is usually built last and tired. Go through it once as if it were a photograph:

- **Everything rests on something.** What fell lies flat or leans against something that can hold it. Balancing on one corner is over when the film is.
- **Whoever speaks is there.** The tail of a speech bubble ends at the one who says it. A bubble that points at the wallpaper is a label.
- **The same air on both sides.** No hero is cut by the edge while the other side is empty, unless it is going that way.
- **The name stands alone.** One thing above or below it, never three sentences in a pile.
- **Something is still alive:** steam, a tail, a light. And one of them looks at us.

## Light Tells the Hour

Decide before drawing at what hour the film begins and at what hour it ends. If both are the same, the film has not gone anywhere.

- `F.light` comes last and lies over everything that is lit: the drawing underneath stays in plain daylight colours. Text that must be read is drawn after it.
- The dark parts are blue, violet or brown, never grey or black, and the light has the opposite colour. The hours in `F.mood` are built that way.
- Something always stands between the light and us: window bars, a hand, leaves, somebody who walks past. A shadow is the cheapest way to say that there is a world outside the frame.
- A thing that glows also lights what is next to it. Put a `lamp` on it.

## Somebody Is There

Things that move by themselves are software. Things that are moved are a story (see the one hard rule in [directing.md](directing.md)). `F.hand` puts, takes, pushes, points and turns pages; often its shadow is enough. Let it come in while it already moves, work with it in the lit part of the picture, and let it leave faster than it came. Give it one detail that tells who it is: a sleeve, flour, ink, a ring, a plaster.

## When a Shot Does Not Work

Go up this ladder and stop where it gets better: timing → size and framing → light → what happens before it → the event itself. If the same shot is among the weakest after three attempts, the event is wrong. Find another one with the same feeling, or cut it.

## Two Things in One Frame

A product film rarely has two actors, but it nearly always has two things: the work and the one who has it, the mess and the box, the old way and the new one. Where they stand tells who is stronger before anything happens.

| What they are to each other | How they stand | What can change |
|---|---|---|
| Opponents | At both edges, the same size, emptiness between them | One crosses the middle |
| One is stronger | One near and cut by the frame, the other small behind it | The small one comes forward until it fills the picture |
| A threat | The one whose size grows from shot to shot while the other keeps its place | It stops at the last moment, or passes by |
| Separated | Something between them: a door, a counter, the edge of the paper | It is opened from the side nobody expected |
| Together | The same direction, the same speed, one light on both | One falls behind; the other waits |
| A secret | One in front, its back to us; the other sees what we do not | It turns round |
| A way to go | One at the bottom, the goal at the top, steps in between | Every step costs more; the last one is missing |
| A passage | The camera stands still, one comes out of the depth, passes very near and is gone | What is left behind it |

Keep them on their sides of the frame from cut to cut. Whoever walked to the right goes on to the right, until the turn of the story also turns the direction.
