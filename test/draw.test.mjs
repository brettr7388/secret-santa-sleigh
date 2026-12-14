import test from "node:test";
import assert from "node:assert/strict";
import { derange, makeGroup, openMatch, encodeGroup, decodeGroup, cleanPeople } from "../draw.js";

test("draw is a full derangement across many random runs", () => {
  for (let n = 2; n <= 14; n++) {
    for (let run = 0; run < 2000; run++) {
      const p = derange(n);
      assert.equal(p.length, n);
      assert.equal(new Set(p).size, n, "every person is drawn exactly once");
      assert.ok(p.every((to, i) => to >= 0 && to < n && to !== i), "nobody draws themselves");
    }
  }
});

test("all 9 derangements of 4 people show up", () => {
  const seen = new Set();
  for (let i = 0; i < 5000; i++) seen.add(derange(4).join());
  assert.equal(seen.size, 9);
});

test("makeGroup: each person's code opens only their own match", async () => {
  const people = ["Ana", "Ben", "Cy", "Di"].map((name) => ({ name, wish: name + " wants socks" }));
  const { payload, codes } = await makeGroup({ title: "T", budget: "$20", people });
  const link = decodeGroup(encodeGroup(payload));
  const to = [];
  for (let i = 0; i < 4; i++) {
    const m = await openMatch(link, i, codes[i]);
    assert.notEqual(m.to, people[i].name);
    assert.equal(m.wish, m.to + " wants socks");
    to.push(m.to);
    for (let j = 0; j < 4; j++) if (j !== i) await assert.rejects(openMatch(link, i, codes[j]), /wrong code/);
  }
  assert.equal(new Set(to).size, 4, "everyone gets exactly one gift");
  assert.ok(!JSON.stringify(payload).includes("wants socks"), "wishlists are not in the shared link in the clear");
});

test("input checks", () => {
  assert.throws(() => cleanPeople([{ name: "a" }, { name: "b" }]), /at least 3/);
  assert.throws(() => cleanPeople([{ name: "a" }, { name: "A" }, { name: "c" }]), /called/);
  assert.throws(() => decodeGroup("nope"), /broken/);
});
