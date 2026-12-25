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
// As long as we have said nothing there, only its writer talks to us. After that everybody who writes below our last
// answer does, unless we have answered by hand in the meantime.
export function openInThread(top, replies = [], seen = {}) {
  const all = [top, ...replies].sort(byTime);
  const last = all.findLastIndex((m) => m.mine);
  const rest = (last < 0 ? all.filter((m) => m.user === top.user) : all.slice(last + 1)).filter((m) => !seen[m.id]);
  return [...new Set(rest.map((m) => m.user))].map((user) => {
    const own = rest.filter((m) => m.user === user);
    return { ...item(own, all.slice(0, all.indexOf(own[0])), top.id), mention: user !== top.user };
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
