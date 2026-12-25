// Which comments still wait for an answer from us? Pure functions on plain messages:
//   { id, user, text, at, mine, to }   mine: written by the brand; to: the message it was written under
// They return one item per person who waits: { id, ids, user, text, at, to, thread, ours, mention }
//   ids: the messages it covers, to: where the answer belongs, thread: what was said before, ours: our answers so far

const time = (m) => Date.parse(m.at);
const byTime = (a, b) => time(a) - time(b);

function item(messages, before, to) {
  const last = messages.at(-1);
  const who = (m) => (m.mine ? "us" : m.user === last.user ? "them" : "other");
  return {
    id: last.id, ids: messages.map((m) => m.id), user: last.user, name: last.name, at: last.at, to,
    text: messages.map((m) => m.text || "").join("\n").trim(),
    thread: before.slice(-6).map((m) => ({ who: who(m), text: m.text || "" })),
    ours: before.filter((m) => m.mine).length,
  };
}

// Instagram, Facebook and YouTube keep all replies on one level below the comment, and an answer always goes to that comment.
// As long as we have said nothing there, only its writer talks to us. After that everybody who writes there does.
// An answer by hand settles what was written before it: for the person it names first ("@ada yes"), otherwise for everybody.
// Our automatic answers are in "seen". They settle nothing but the message they belong to, and that is in there as well.
export function openInThread(top, replies = [], seen = {}) {
  const all = [top, ...replies].sort(byTime), joined = all.findIndex((m) => m.mine);
  const plain = (s) => String(s || "").trim().replace(/^@/, "").toLowerCase();
  const people = new Map(all.filter((m) => !m.mine).map((m) => [m.user, plain(m.name)]));
  const starts = (text, name) => name && text.startsWith(name) && !/[\p{L}\p{N}_]/u.test(text[name.length] || "");
  const named = all.map((m) => (m.mine && !seen[m.id] ? [...people].filter(([, name]) => starts(plain(m.text), name)).map(([user]) => user) : null));
  return [...people.keys()].flatMap((user) => {
    const settled = named.findLastIndex((who) => who && (!who.length || who.includes(user)));
    const own = all.filter((m, i) => m.user === user && !seen[m.id] && i > settled && (user === top.user || (joined >= 0 && i > joined)));
    return own.length ? [{ ...item(own, all.slice(0, all.indexOf(own[0])), top.id), mention: user !== top.user }] : [];
  });
}

// Threads: replies at any depth. A message is meant for us when it stands below the post or below one of our messages,
// also when somebody first answers us and then goes on below their own reply. Readers among themselves are left alone.
export function openInTree(post, messages, seen = {}) {
  const known = new Map(messages.map((m) => [m.id, m]));
  const above = (m) => known.get(m.to);
  const path = (m) => { const list = []; for (let p = above(m); p && !list.includes(p); p = above(p)) list.unshift(p); return list; };
  const chains = new Map(); // first message of a person's own chain → all of its messages
  for (const m of [...messages].sort(byTime)) {
    if (m.mine) continue;
    const start = [...path(m), m].findLast((p) => above(p)?.user !== m.user);
    if (start.to && start.to !== post && !above(start)?.mine) continue;
    if (!chains.has(start)) chains.set(start, []);
    chains.get(start).push(m);
  }
  return [...chains].flatMap(([start, own]) => {
    const ids = new Set(own.map((m) => m.id));
    const answer = Math.max(-Infinity, ...messages.filter((m) => m.mine && ids.has(m.to)).map(time));
    const rest = own.filter((m) => time(m) > answer && !seen[m.id]);
    return rest.length ? [item(rest, [...path(start), ...own.filter((m) => !rest.includes(m) && time(m) < time(rest[0]))], rest.at(-1).id)] : [];
  });
}
