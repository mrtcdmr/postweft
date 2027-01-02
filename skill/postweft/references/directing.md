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

## 0. What Does This User Like?

`node bin/taste.mjs` prints what the user said about earlier films, in their own words, and the notes they left on the review page. Read it before the first idea. When they react to a film, good or bad, write it down the same minute: `node bin/taste.mjs add FILM "their words" "what they were looking at, and what follows" --liked` (or `--disliked`). Keep the lesson as narrow as the moment was: "the joke about the cat worked" does not mean that every film needs a cat.

## 1. Find the Truth

Ideas need material. Study the product, what its owner says, the story of its name and logo, a day of the person who uses it. Then write four sentences into `notes.md`:

- **Moment:** In whose life, at exactly which moment, does it make a difference? Not "small businesses" but "the last night of the month, a box of receipts on the table, the child asleep".
- **Verb:** What does the product really do, in one verb? It hands over, waits, matches, keeps, remembers, sorts.
- **Feeling:** What does the person feel in that moment, and what afterwards? "Convenience" is not a feeling. Relief, shame, curiosity, pride and longing are.
- **Material:** Which things, textures, sounds and lights belong to this world? A till roll, flour, chalk, the sound of a lift, the only lit window at four in the morning.

Then look at what the brand already owns. The best idea is often lying there, and no competitor has it. One line for each, "nothing" is an answer too:

| Look at | Ask |
|---|---|
| The shape of the logo | What thing or movement does it look like? A switch, a knot, a page that turns? Could it do that thing's work in the film? |
| The one control people touch | A button, a field, a slider: can the whole cause and effect hang on it? |
| What the product is full of | Receipts, songs, parcels, maps, messages: that is the material of the world |
| The moment in which it has worked | What exactly is to be seen then? Build the film backwards from there |
| Its way of talking | Read the buttons and headings aloud: dry, warm, cheeky, exact? The film talks and times itself like that |
| What its colours mean | Which one says "on", "mine", "wrong"? They mean the same in the film |
| What it would never do | A calm brand does not shake, a playful one wears no black tie |

The stage, the light, the picture for the idea may be invented. Logo, interface, words and behaviour of the product may not. A logo that only comes at the end as a sticker has been wasted.

Every claim that is spoken or shown must be true. Imagination is for the way it is told, not for things the product cannot do.

## 2. Find the Idea

A topic or a visual style is not an idea. An idea is **an event** that fits into one sentence. "A modern, dynamic promo" is not one. "The whole film takes place on a single receipt coming out of a printer" is.

Models and people in a hurry find the same three ideas for everything. So begin with `python3 make.py deal`: three cards, each with another way of telling, another door and another place in the brand. Find one idea for each card, then go on to twelve, through at least four of these doors:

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
- **Habit:** Put another logo and other colours on it. Is it the film I would make for any brand? Then it is my film, not theirs.
- **Product:** Does the event need the product, or is the product glued to the end?

**The second default.** Whoever is told "be bold, no slides" falls into the next pattern: one giant word cut by the frame, a colour that floods the picture at every cut, a dot that turns into the full stop and then into the logo, a picture inside the letters, a chain in which everything becomes the next thing, and not one moment of rest. Each of them is right when it *is* the idea. As proof of effort they are the new template.

Do not hide the risky part of an idea; name it. An idea without a risky part has probably been seen before.

### Bring Three Ideas, Then Stop

Show the user three ideas that really differ. Three looks of one idea are one idea: let them differ in the **way of telling** (a real case, a single shot, a joke, words, a collection, stillness, a chain, a letter, a trial), or in what the viewer knows and when. An archive can swallow a letter until we lose it, or the camera stays with the letter while the archive grows around it: the same things, another story. Each with:

- the film in one sentence
- the first two seconds: what do I see, and why do I keep looking?
- the unforgettable moment: what exactly happens, and what does the sound do?
- who or what is the hero, and what happens to it?
- the world: material, light, colours, and why it belongs only to this product
- the riskiest part

Say which one you would take and why, then wait for the choice. If the user said "you decide" or "surprise me", do not wait: take the boldest one that passes the tests and give the reason in one sentence.

### The Director's Brief: the Chosen Idea, Moment by Moment

Between "I take the third one" and the first line of code lies the step that is skipped most often, and most films shrink exactly there. One sentence leaves everything open, and what is left open is filled with the first thing that comes to mind. So direct the film on one page before you build it.

`python3 make.py brief` writes `brief.md` with nine questions: the film, the secret, the wait, the blow, what follows, the last picture, where the care goes, the hardest moment, what is not in this film. Answer them in the user's language, in 150 to 400 words, then run it again: it names what is empty, undecided, or praise instead of a picture. There is a finished one in [directing-examples.md](directing-examples.md).

- **Write what one sees and hears,** not how it should feel. "An exciting reveal" is a wish. "The string snaps, and in the same frame the curtain falls" is a brief.
- **One cause for everything.** At the blow, name what moves first and what answers. Two things that happen at the same time without a cause look like two films.
- **Improve the idea while you write.** Ask at each answer: could the brand do this work instead of a prop? Could the sign, the button, the name be the thing that moves? One such find is worth more than three more effects.
- **Forbid something.** The easy way out, and the trick of the film before. A series wants the same rule and another surprise.

Show the brief to the user as it is and wait for a yes. It is the cheapest moment to change the film. If they left the film to you, go on, but write it all the same: in every round of looking, compare what was drawn with it.

### From a Claim to a Picture

Once the idea stands, every sentence about the product still wants to become an icon. Do this for each of them, and above all for the **proof**, the one shot in which the viewer sees that the promise is true:

1. Ask what the thing **does** in that sentence: connects, piles up, runs out, comes back, turns into something.
2. Write eight pictures for it, one line each. Look in four places: the action itself, the real things and places it is about, a sign everybody can already read (a fuel gauge, a queue, a till), a way of drawing from another trade (a map, a wiring plan, a score). The first three are usually the same picture.
3. Cover the sentence and ask what the picture says alone. Scattered things say "many". Lines that run into one point say "everything comes through here". If it says something else than the sentence, or would suit any product with other labels, it is out. So is a picture of a **word** instead of an event: a rocket for "launch", a bulb for "idea".
4. Prefer **one thing whose state changes** to several things that appear: a light that goes out and comes back, a pile that shrinks.

Show what somebody does with the product, not its screens. Put the picture first and the word half a second later, when it can still add something.

## 3. Write It

- **Put a question into the viewer's head** and delay the answer. A film is watched for as long as that question lives.
- **Join scenes with "but" and "therefore", never with "and then".** A scene that can be taken out without breaking anything is one too many.
- **Set a rule, use it, break it.** The viewers learn the rule of the world in the first seconds, guess right once, and are wrong the next time.
- **What is begun gets its answer.** A question that is typed, a switch that is thrown, a promise: the picture of what comes of it follows at once. A film that starts five things and finishes none only looks busy.
- **The cause is seen before the reaction.** If everything flinches at the moment of the blow, nobody has seen the blow. Let the eye find it, then let the world answer. The other way round only to make somebody curious.
- **Sow first, harvest later.** What matters at the end looks unimportant at the beginning.
- **Give two plus two; let the viewer find four.** People remember what they worked out and forget what they were told.
- **Raise it every time.** If something happens three times, each time costs more.
- **Words are for what the picture cannot show.** Delete each sentence and look; if nothing is missing, leave it out. What stays is short and sounds like a person.
- **The last line does not explain the film.** It gives what happened a new meaning, or only says the name.

**What kind of film is it?** A short for a feed, a launch, an explanation, a how-to and a brand film each want another spine, another proof and another end: [directing-kinds.md](directing-kinds.md) has them, with the way to three lengths and from wide to tall. Read its section before you write the shots.

Even a short film has five things: something odd that stops the thumb, a rule, a break, a turn, a rest. The name usually comes after the turn, as if it were the answer.

## 4. Direct It

**The one hard rule: slide nothing. If something moves, whatever pushes, pulls or throws it is in the picture too, and the blow leaves its mark on both: one gives way, the other changes its course, and it is heard at that very moment.** Ask of every movement: who did that? If the answer is "easing", the shot is a box that slides, and neither a shadow nor a third dimension will save it. Easing is for what comes after a blow (a card that turns over because it was struck), never in its place.

**One world, one way of moving.** Before the first shot, decide in one sentence each, and keep to it until the end:

- **What is everything made of?** The world comes from the product. When nothing suggests itself, `python3 make.py looks` draws one small scene in eight ready worlds (cut paper, poster, black type, stickers, chalk, blueprint, two-ink print, embroidery). Take one as material, not as an idea: an embroidered slide show is still a slide show.
- **How does everything move?** (`motion` in the plan) Heavy or light, how it stops, how long the blow rings. Calm and soft, calm and hard, lively and soft or lively and hard: one of the four, chosen for the feeling.
- **What is the one "wow"?** Everything else holds back for it. Two are none.

The shot list comes before drawing, as `plan.json` in the film folder: what is seen, how close, what the camera does, at what hour, how strong, what the viewer feels, what is heard, what makes it move (`by`), and whether "but" or "so" ties it to the shot before. The first lines of `checks/plan.py` show the form; [directing-shots.md](directing-shots.md) helps to find the event for a feeling. `python3 make.py plan` says what a director would object to and draws the storyboard. Look at the row of blocks on top of it: if it is flat, the film will be flat. An objection you disagree with may stay, if you can say why in `notes.md`.

- **Something survives every cut** (`keeps` in the plan): a thing, a direction, a colour, a place in the frame, a sound. What leaves on the right comes in from the left. The eye lands where it was looking. This is what makes a film out of pictures. One cut in a film may break it, where it is meant to hurt.
- **Every shot changes something:** the feeling, the event, or the pressure. A shot that changes none of them is decoration, however beautiful it is.
- **Cut for the feeling first,** then for the story, then for the rhythm, and only then for a movement that fits exactly.
- **Rhythm is uneven:** long, shorter, shorter still, a pause, the blow. The key moment gets twice the time you would give it.
- **Distance is feeling.** Very close: a secret, pressure, touch. Very far: loneliness, size. A film that always stays in the middle looks like a slide show.
- **The camera has a reason.** It follows something, reveals something or flees. Without a reason it stands still.
- **Go nearer instead of making it larger.** An interface keeps its real proportions; the camera goes to the one line that counts and lets the rest run out of the frame. Enlarged buttons on a small card look like a slide.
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

- For each picture of the sheet, in one sentence: what is to be seen, and who is the hero? Would it pass as a slide or as the top of a website? Is there still a picture when the words are covered?
- What looks like a template, and why?
- Where did my eye wander, where was I bored?
- Where do words do the work the picture should do?
- With the sound off, is it understood? With the picture off, is it felt?
- Is the idea still as bold as on paper, or did it shrink while it was made?

Four tools look with you:

- **`python3 make.py plan drawn`** puts what was drawn under what was wished, shot by shot. Where the sentence is stronger than the picture, the picture is not finished.
- **`cuts` compares the film with the plan.** A change from one frame to the next that no shot announced is either missing there or a mistake: something jumped, a shadow went out, a letter changed its colour. Look at both pictures.
- **`…-blows.png` shows what happens at every mark of `sync`,** very near, just before, at and after it. Does the finger touch the button, or stop above it? Does what is struck answer at once, and not a moment too soon? No other picture shows this: it happens in the middle of a shot. So put everything that is pressed, cut or struck into `sync`, and where it touches into `places`. `python3 make.py blows` draws only these moments, in seconds and without the film: repair, look again, repair.
- **`draft` and `check` end with `directing`:** an empty first picture, one light from beginning to end, a moment that is no greater than the rest or hangs there like a poster afterwards, no breath before it, everything on one side. `…-direct.png` shows the colours, the movement and the loudness of the whole film in one strip.

### Show It to Somebody Who Knows Nothing

You cannot see your own film: you see what you meant. `python3 make.py viewers` writes a folder with the pictures of the film and seven questions, without a word about the idea. Give **only this folder** to a fresh agent without this conversation (a subagent, a new session), or to a person. Do not explain, do not defend. Then compare the answers with `notes.md`:

- The one sentence does not tell your idea → the film does not tell it either. Repair the event, do not add words.
- Nobody names the unforgettable moment, or they name another one → build the film around the one they saw, or make yours greater.
- "Seen a hundred times" → that is the next thing to go.

Change what the answers show and ask another fresh viewer. Stop when two in a row can retell the film.

### When Somebody Gives You a Note

1. **Find it in the frames first.** Look at the strip around that second (`make.py strip 35.2 36.1`) and say in one sentence what is wrong there. A note names where it hurts, seldom what causes it: "boring" is often a shot before with nothing in it.
2. Repair the cause, as a still first. Then look for the same mistake in the rest of the film.
3. Write note, cause and decision into `notes.md`, so that round five does not undo round two.
4. After every third round of repairs, do one **round of ideas** instead: which shot has become correct and dull? Write eight pictures for it again. Repairs alone only make a film smoother.

If a scene is among the weakest twice, stop polishing and think it up again. The checks say that a film is not broken, never that it is good.

At the end, hand it over with the part you still find weakest. One last question: *would somebody who has nothing to do with this product send it to a friend?* If not, you know what is missing; go back.

## Where This Comes From

Some of the working rules above were learned from other people's guides for agents and written anew for this studio: the beat method, notes in frames, the round of ideas, the kinds of films, time to read and the look at every blow from [video-director](https://github.com/SallyRS/video-director) (MIT), what a shot has to change and the uneven rhythm from [visual-skills](https://github.com/smixs/visual-skills) by smixs (CC BY 4.0), the look into what a brand owns, the second default, reactions as memory and the camera that goes nearer from [motionmaxxing](https://github.com/Tejashmakwana/motionmaxxing) (Apache 2.0), cause before reaction and what the viewer knows when from [motion-design](https://github.com/Dankosik/motion-design) by Dankosik (MIT), the dealt cards, the thing with states and the plan of grounds from [unparalleled-motion-design](https://github.com/Phantom-Con-Artist/unparalleled-motion-design) (MIT), one language of movement from [motion-skills](https://github.com/iart-ai/motion-skills) (MIT), staging from [DirectorSKILL](https://github.com/wuwangzhang1216/DirectorSKILL) (MIT). They are good further reading.

## Limits

- Do not copy a known film, ad or director. Learn the way of thinking, leave the look.
- Never show real people saying or doing what they did not; no invented reviews, numbers or awards.
- Bold does not mean unclear. At the end the viewer knows what happened and who it comes from.
