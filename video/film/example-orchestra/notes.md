# "Ortaya bir fikir at": the film of PostWeft itself, 20 seconds

One idea: the dot of the i in "fikir" (idea) drops out of its word, plays everything it hits, and ends as the end of the thread in the logo.

| Where to look | What it shows |
|---|---|
| `picture/scenes/world.js`, `HITS` | the beat comes first: second and place of every hit; `F.bounce` works out the way of the ball and how each string must stand |
| `picture/scenes/fall.js` | what is hit gives way: strings bend where they are struck, the letter bows, posts turn over, the thread is pulled tight |
| `picture/scenes/letters.js` | the other way round: `F.physics` lets 36 balls rain, the sound follows wherever they land |
| `picture/scenes/posts.js` | 45 cards turn over in rings, rise from the wall while they do, and spiral into one ball |
| `sound/music.py`, `sound/sfx.py` | `hits("ball")` and `hits("rain")`: one note for every hit |

The weakest place is the phone (`phone.js`): things are shown there instead of happening. Do not learn from it.

Run it in a fresh film folder: `cp -r example-orchestra/. .`, `python3 make.py setup`, `python3 make.py add transitions three physics`, `python3 make.py sound`, `python3 make.py draft`. The first `sound` downloads the recordings of the orchestra.

Everything on the cards and in the phone is made up for the film. What it says about PostWeft stands in the README of the repository.
