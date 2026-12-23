// film.json for the drawing side, and the version being drawn: FILM_LANG and FILM_SHAPE (make.py sets them)
const film = require("../../film.json");
const shapes = Object.keys(film.shapes);
const LANG = process.env.FILM_LANG || film.languages[0],
  SHAPE = process.env.FILM_SHAPE || shapes[0];
const li = film.languages.indexOf(LANG),
  si = shapes.indexOf(SHAPE);
if (li < 0 || si < 0) throw new Error(`film.json has no version ${LANG}-${SHAPE}`);
const [W, H] = film.shapes[SHAPE];
const choose =
  (name, list, i) =>
  (...v) => {
    if (i >= v.length)
      throw new Error(`${name}(${v.map((q) => JSON.stringify(q)).join(", ")}) has no value for ${list[i]}`);
    return v[i];
  };
// on-screen words, in the order of "languages": tx("Türkçe", "English")
const tx = choose("tx", film.languages, li);
// a value for each picture shape, in the order of "shapes": pick(wide, tall)
const pick = choose("pick", shapes, si);
module.exports = { film, LANG, SHAPE, TALL: H > W, W, H, FPS: film.fps, tx, pick };
