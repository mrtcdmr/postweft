# Directing: Which Film Is Worth Making?

Read this **before** any code, still or shot, for every film, ad, trailer or video idea, whatever it is about. The engine can draw a film. This page decides which one deserves it. [promo-film.md](promo-film.md) then says how to build it.

A plain film is rarely a lack of skill. The first idea that comes to mind is the most likely one, and the most likely one is what everybody has already seen. Then comes "how do I code this?", and the idea shrinks towards whatever is easy to draw. This page works against both: stopping at the first idea, and cutting the idea down to the tools.

Read [directing-examples.md](directing-examples.md) too. Not to take its ideas, but to see how an idea walks from ordinary to unforgettable.

## Three People, One After Another

Do not try to be all of them at once; each asks something else.

1. **Writer:** What happens? To whom? Why should I care?
2. **Director:** From where, how close, in which light do I see it?
3. **Editor:** Does it work without this? Then it goes.

The programmer is the fourth, and enters when the shot list is finished. Until then nobody says "that is hard to draw". The hard part is often the part that makes the film.

## 1. Find the Truth

Ideas need material. Study the product, what its owner says, the story of its name and logo, a day of the person who uses it. Then write four sentences into `notes.md`:

- **Moment:** In whose life, at exactly which moment, does it make a difference? Not "small businesses" but "the last night of the month, a box of receipts on the table, the child asleep".
- **Verb:** What does the product really do, in one verb? It hands over, waits, matches, keeps, remembers, sorts.
- **Feeling:** What does the person feel in that moment, and what afterwards? "Convenience" is not a feeling. Relief, shame, curiosity, pride and longing are.
- **Material:** Which things, textures, sounds and lights belong to this world? A till roll, flour, chalk, the sound of a lift, the only lit window at four in the morning.

Every claim that is spoken or shown must be true. Imagination is for the way it is told, not for things the product cannot do.

## 2. Find the Idea

A topic or a visual style is not an idea. An idea is **an event** that fits into one sentence. "A modern, dynamic promo" is not one. "The whole film takes place on a single receipt coming out of a printer" is.

Write 12 ideas, through at least four of these doors:

1. **Let it happen to the film itself.** The problem breaks the film, and what the product does saves it.
2. **Take the figure of speech literally.** If somebody is "drowning in receipts", the room really fills with them. Set the rule and follow it to the end.
3. **Change who tells it.** The thing, what got lost, the one who waits, the problem itself.
4. **Turn it round.** Time, cause, size, who is the strong one.
5. **Tie your hands.** One shot, one object, one word, only sound, a screen that is almost dark.
6. **Show what would be missing.** Take it out of the world, piece by piece.
7. **Do it to the viewers.** Do not tell them the promise; let it happen to them while they watch.

Throw away the first four. Not because they are bad, but because the viewer has seen them.

Out from the start: a turning phone as the whole idea, flying icons, feature cards one after another, a glowing logo, a slogan that types itself, "Tired of …?", handshakes, rising charts, purple-blue light, particles without a cause.

### Test What Is Left

- **Retelling:** Said in one sentence, does the other person ask "wait, how?"
- **Rival:** Does the film still work with a competitor's name on it? Out.
- **No words:** Take all text away. Is there still an event? Does it work with the sound off?
- **Guess:** Do I know the ending in the third second? Out.
- **Tomorrow:** Which single moment will somebody remember tomorrow? No answer, no film.
- **Product:** Does the event need the product, or is the product glued to the end?

Do not hide the risky part of an idea; name it. An idea without a risky part has probably been seen before.

### Bring Three Ideas, Then Stop

Show the user three ideas that really differ, each with:

- the film in one sentence
- the first two seconds: what do I see, and why do I keep looking?
- the unforgettable moment: what exactly happens, and what does the sound do?
- who or what is the hero, and what happens to it?
- the world: material, light, colours, and why it belongs only to this product
- the riskiest part

Say which one you would take and why, then wait for the choice. If the user said "you decide" or "surprise me", do not wait: take the boldest one that passes the tests and give the reason in one sentence.

## 3. Write It

- **Put a question into the viewer's head** and delay the answer. A film is watched for as long as that question lives.
- **Join scenes with "but" and "therefore", never with "and then".** A scene that can be taken out without breaking anything is one too many.
- **Set a rule, use it, break it.** The viewers learn the rule of the world in the first seconds, guess right once, and are wrong the next time.
- **Sow first, harvest later.** What matters at the end looks unimportant at the beginning.
- **Give two plus two; let the viewer find four.** People remember what they worked out and forget what they were told.
- **Raise it every time.** If something happens three times, each time costs more.
- **Words are for what the picture cannot show.** Delete each sentence and look; if nothing is missing, leave it out. What stays is short and sounds like a person.
- **The last line does not explain the film.** It gives what happened a new meaning, or only says the name.

Even a short film has five things: something odd that stops the thumb, a rule, a break, a turn, a rest. The name usually comes after the turn, as if it were the answer.

## 4. Direct It

**The one hard rule: slide nothing. If something moves, whatever pushes, pulls or throws it is in the picture too, and the blow leaves its mark on both: one gives way, the other changes its course, and it is heard at that very moment.** Ask of every movement: who did that? If the answer is "easing", the shot is a box that slides, and neither a shadow nor a third dimension will save it. Easing is for what comes after a blow (a card that turns over because it was struck), never in its place.

The shot list comes before drawing, as `plan.json` in the film folder: what is seen, how close, what the camera does, at what hour, how strong, what the viewer feels, what is heard, what makes it move (`by`), and whether "but" or "so" ties it to the shot before. The first lines of `checks/plan.py` show the form; [directing-shots.md](directing-shots.md) helps to find the event for a feeling. `python3 make.py plan` says what a director would object to and draws the storyboard. Look at the row of blocks on top of it: if it is flat, the film will be flat. An objection you disagree with may stay, if you can say why in `notes.md`.

- **Distance is feeling.** Very close: a secret, pressure, touch. Very far: loneliness, size. A film that always stays in the middle looks like a slide show.
- **The camera has a reason.** It follows something, reveals something or flees. Without a reason it stands still.
- **One thing matters in a frame.** Light, emptiness, colour or movement leads the eye there.
- **Save the strongest colour** for the turn. Nobody sees it before.
- **Things have weight, material and a past.** Light comes from somewhere, an edge is worn, paper is creased. A flawless flat shape looks like a draft.
- **Nothing simply appears.** It falls, is pulled, pushed, torn, seeps in.
- **Enter a scene late, leave it early.**
- **Know how to stand still.** A big moment is as big as the calm before it.
- **Let the last frame rest.** An ending nobody has time to look at is forgotten.

Design an important moment three times and shoot the third: first what comes to mind, then something more tangible, then what could only happen in this world.

## 5. Sound Is Not Added Afterwards

Sound is half of the film and is born with the idea. Let the music come out of what happens instead of lying under it: what hits is a note, the printer is the rhythm. Find a small tune that belongs to this film; it stays unfinished at the beginning and is completed at the end. Cut the sound right before the turn. Silence is the cheapest and strongest effect there is.

## 6. Make It, Then Look Without Mercy

1. **Prove the world in three seconds.** One thing falls, strikes three others, and three notes sound: with its real material, light and shadow, not with grey boxes that will be made beautiful later. If these three seconds do not please, no further scene will. `example-orchestra/` shows such a world; take its chain of cause and effect, not its ball.
2. **Make the unforgettable moment first.** Do not go on to other scenes until that frame could hang on a wall as a poster. If the moment does not work, the film does not, and it is good to know early.
3. **See the whole film roughly.** Beautiful stills hide a bad rhythm.
4. **At least three rounds.** Really open the stills and the draft. Look as if somebody else had made the film and wanted to sell it to you; write down the five weakest things, fix them, look again.

Ask in every round:

- What looks like a template, and why?
- Where did my eye wander, where was I bored?
- Where do words do the work the picture should do?
- With the sound off, is it understood? With the picture off, is it felt?
- Is the idea still as bold as on paper, or did it shrink while it was made?

Two tools look with you:

- **`python3 make.py plan drawn`** puts what was drawn under what was wished, shot by shot. Where the sentence is stronger than the picture, the picture is not finished.
- **`draft` and `check` end with `directing`:** an empty first picture, one light from beginning to end, a moment that is no greater than the rest or hangs there like a poster afterwards, no breath before it, everything on one side. `…-direct.png` shows the colours, the movement and the loudness of the whole film in one strip.

### Show It to Somebody Who Knows Nothing

You cannot see your own film: you see what you meant. `python3 make.py viewers` writes a folder with the pictures of the film and seven questions, without a word about the idea. Give **only this folder** to a fresh agent without this conversation (a subagent, a new session), or to a person. Do not explain, do not defend. Then compare the answers with `notes.md`:

- The one sentence does not tell your idea → the film does not tell it either. Repair the event, do not add words.
- Nobody names the unforgettable moment, or they name another one → build the film around the one they saw, or make yours greater.
- "Seen a hundred times" → that is the next thing to go.

Change what the answers show and ask another fresh viewer. Stop when two in a row can retell the film.

If a scene is among the weakest twice, stop polishing and think it up again. The checks say that a film is not broken, never that it is good.

At the end, hand it over with the part you still find weakest. One last question: *would somebody who has nothing to do with this product send it to a friend?* If not, you know what is missing; go back.

## Limits

- Do not copy a known film, ad or director. Learn the way of thinking, leave the look.
- Never show real people saying or doing what they did not; no invented reviews, numbers or awards.
- Bold does not mean unclear. At the end the viewer knows what happened and who it comes from.
