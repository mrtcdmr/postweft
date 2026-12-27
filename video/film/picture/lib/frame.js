// film.json for the drawing side, and the version being drawn: FILM_LANG, FILM_SHAPE and FILM_OPENING (make.py sets them)
const film = require("../../film.json");
const shapes = Object.keys(film.shapes);
const LANG = process.env.FILM_LANG || film.languages[0],
  SHAPE = process.env.FILM_SHAPE || shapes[0];
const li = film.languages.indexOf(LANG),
  si = shapes.indexOf(SHAPE);
if (li < 0 || si < 0) throw new Error(`film.json has no version ${LANG}-${SHAPE}`);
const [W, H] = film.shapes[SHAPE];
const openings = film.openings?.names || [],
  OPENING = process.env.FILM_OPENING || openings[0] || "";
if (OPENING && !openings.includes(OPENING)) throw new Error(`film.json has no opening "${OPENING}"; it has: ${openings.join(", ")}`);
const WORK = LANG + (OPENING && OPENING !== openings[0] ? "-" + OPENING : ""); // folder of this version in build/
// what this opening of the film shows or says: opening({ question: ask, object: thing })
const opening = (o) => {
  for (const n of openings) if (!(n in o)) throw new Error(`opening({ ${Object.keys(o).join(", ")} }) has nothing for "${n}"`);
  return o[OPENING];
};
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
// what lies outside is partly covered in Reels, Shorts and TikTok. A paid ad has a caption and a button on top of that:
// "ad": true in film.json keeps the space free that Meta recommends (14% above, 35% below, 6% at the sides)
const CLEAR = film.ad ? { top: 0.14, bottom: 0.65, side: 0.06 } : { top: 0.1, bottom: 0.8, side: 0 };
module.exports = { CLEAR, film, LANG, SHAPE, OPENING, WORK, TALL: H > W, W, H, FPS: film.fps, tx, pick, opening };
