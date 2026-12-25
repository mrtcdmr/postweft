// Which style of post do people watch more? The rank test, and the promise that equally good posts hardly ever teach anything.
import { test } from "node:test";
import assert from "node:assert/strict";
import { compareStyles, rankTest } from "../lib/styles.mjs";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} is not ${b}`);

test("the rank test is exact, two-sided and lets equal values share their rank", () => {
  near(rankTest([1, 2, 3, 4, 5], [6, 7, 8, 9, 10]).p, 2 / 252); // 252 ways to choose 5 of 10, the two extreme ones are this far apart
  near(rankTest([1, 2, 3, 7], [4, 5, 6, 8, 9]).p, 14 / 126); // U = 3: seven of 126 ways on each side
  near(rankTest([1, 2, 3, 7], [4, 5, 6, 8, 9]).above, 3 / 20);
  assert.deepEqual(rankTest([5, 5, 5], [5, 5, 5, 5]), { p: 1, above: 0.5 });
  // every way to split a list with ties, counted one by one
  const all = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3], rank = (v) => all.filter((w) => w < v).length + (all.filter((w) => w === v).length + 1) / 2;
  const off = (list) => Math.abs(list.reduce((s, v) => s + rank(v), 0) - (4 * 11) / 2);
  let ways = 0, far = 0;
  for (let m = 0; m < 1 << 10; m++) {
    const list = all.filter((_, i) => (m >> i) & 1);
    if (list.length === 4) { ways++; if (off(list) >= off(all.slice(0, 4)) - 1e-9) far++; }
  }
  near(rankTest(all.slice(0, 4), all.slice(4)).p, far / ways);
});

test("a style needs five posts, five others of the same platform and format, and a clear difference", () => {
  const posts = (style, values, group = "instagram reel") => values.map((value) => ({ group, style, value }));
  const how = posts("how-to", [400, 420, 390, 510]), calls = posts("call", [30, 44, 52, 61, 38, 47, 55, 29]), other = posts("other", [20, 25, 70, 33, 41, 36]);
  assert.deepEqual(compareStyles([...how, ...other]), [], "four posts are not enough");
  const [first, second, ...rest] = compareStyles([...how, ...posts("how-to", [470]), ...calls, ...other, ...posts("how-to", [1, 2, 3, 4, 5], "threads text"), { group: "instagram reel", value: 1 }]);
  assert.deepEqual([first.style, first.clear, first.count, first.others, first.median, first.otherMedian, first.above], ["how-to", true, 5, 14, 420, 39.5, 1]);
  assert.deepEqual([second.style, second.clear], ["call", false]);
  assert.deepEqual(rest, [], "nothing to compare the texts on Threads with, and `other` is not a style");
});

test("three months of equally good posts hardly ever teach anything, although every single comparison is often enough beyond 95 %", () => {
  let seed = 11;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const chance = () => 100 * 2 ** (Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random())); // twice or half as many views is normal
  let taught = 0, beyond95 = 0;
  for (let account = 0; account < 30; account++) {
    const posts = [];
    let clear = false, tempting = false;
    while (posts.length < 90) {
      for (let i = 0; i < 6; i++) posts.push({ group: "g", style: "abcdef"[Math.floor(random() * 6)], value: chance() });
      const rows = compareStyles(posts);
      clear ||= rows.some((r) => r.clear);
      tempting ||= rows.some((r) => r.p < 0.05);
    }
    taught += clear;
    beyond95 += tempting;
  }
  assert.ok(beyond95 > 15, `${beyond95} of 30 accounts would have learned something wrong`);
  assert.ok(taught <= 2, `${taught} of 30 accounts have learned something wrong`);
});
