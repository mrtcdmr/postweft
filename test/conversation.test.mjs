import { test } from "node:test";
import assert from "node:assert/strict";
import { openInThread } from "../lib/conversation.mjs";

// "ada: text" lines in the order they were written; "us" is the brand
const thread = (...lines) => lines.map((line, i) => {
  const [, name, text] = /^(\w+): (.*)$/.exec(line);
  return { id: "m" + i, user: name, name, text, at: new Date(i * 60e3).toISOString(), mine: name === "us" };
});
const open = (lines, seen = []) => {
  const [top, ...replies] = thread(...lines);
  return openInThread(top, replies, Object.fromEntries(seen.map((i) => ["m" + i, 1]))).map((q) => [q.user, q.text, q.mention]);
};

test("before we have said anything only the writer of the comment talks to us, after that everybody", () => {
  assert.deepEqual(open(["ada: Open today?", "bo: I wonder too"]), [["ada", "Open today?", false]]);
  assert.deepEqual(open(["ada: Open today?", "bo: I wonder too", "us: Yes", "cem: And tomorrow?", "ada: Thanks"]), [["ada", "Thanks", false], ["cem", "And tomorrow?", true]]);
  assert.deepEqual(open(["us: Ask us anything", "bo: Do you ship?"]), [["bo", "Do you ship?", true]]);
});

test("an answer by hand settles what stands before it, for the person it names or for everybody", () => {
  const talk = ["ada: Open today?", "us: Yes", "bo: Do you ship?", "cem: Is it vegan?"];
  assert.deepEqual(open([...talk, "us: Yes to both"]), []);
  assert.deepEqual(open([...talk, "us: @bo Yes, we do"]), [["cem", "Is it vegan?", true]]);
  assert.deepEqual(open([...talk, "us: Cem it is"]), [["bo", "Do you ship?", true]], "Facebook puts the name there without the sign");
  assert.deepEqual(open([...talk, "us: Boxes leave on Monday"]), [], "a word that begins like a name is no name");
});

test("an automatic answer settles only the message it belongs to", () => {
  const talk = ["ada: Open today?", "us: Yes", "bo: Do you ship?", "ada: Until when?", "us: Until six"];
  assert.deepEqual(open(talk, [0, 1, 3, 4]), [["bo", "Do you ship?", true]]);
  assert.deepEqual(open(talk, [0, 1, 2, 3, 4]), []);
});
