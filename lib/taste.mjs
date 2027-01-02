// What the user said about finished films, in their own words: <POSTWEFT_HOME>/taste.md. A film is made better by ten real reactions
// than by a hundred rules, and a reaction that is not written down is asked for again with the next film.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { HOME } from "./config.mjs";
import { films, noteTime } from "./review.mjs";

export const TASTE_FILE = join(HOME, "taste.md");
const line = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const HEAD = `# What this user likes and does not like in films

Their own words, each with the film and with what they were looking at. A reaction counts for that film and for its like, it is no law.
`;

export function addTaste({ film, words, about, liked }, file = TASTE_FILE) {
  const [f, w, a] = [film, words, about].map(line);
  if (!f || !w) throw new Error("Which film, and what did they say?");
  if (!a) throw new Error("What were they looking at, and what follows from it? Without that, nobody can use the sentence later.");
  if (typeof liked !== "boolean") throw new Error("Say --liked or --disliked.");
  mkdirSync(dirname(file), { recursive: true });
  const row = `- ${new Date().toISOString().slice(0, 10)} · ${f} · ${liked ? "liked" : "did not like"}: "${w}" → ${a}`;
  appendFileSync(file, `${existsSync(file) ? "" : `${HEAD}\n`}${row}\n`, { mode: 0o600 });
  return row;
}

// the notes of the review page are reactions as well: the newest ones of all films
export function filmNotes(most = 30, dir = join(HOME, "reviews")) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => films(d.name).flatMap((f) => (f.notes || []).map((n) => ({ ...n, film: f.film }))))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, most)
    .map((n) => `- ${String(n.date).slice(0, 10)} · ${n.film} ${noteTime(n.at)}: "${line(n.text)}"${n.done ? ` → ${line(n.done)}` : ""}`);
}

export function readTaste(file = TASTE_FILE) {
  const said = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  const notes = filmNotes();
  return [said, notes.length ? `## Notes on the review page, newest first\n\n${notes.join("\n")}` : ""].filter(Boolean).join("\n\n");
}
