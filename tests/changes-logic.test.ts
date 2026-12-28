import { describe, expect, test } from "bun:test";
import { signatureOf } from "../mods/changes/git.js";
import { commitLabel, groupsOf, isViewed, MOST_BRANCHES, nextWait, reviewIn, sameFile, stepFile, storeKey, toggleViewed, totals, withReview } from "../mods/changes/logic.js";

const file = (path: string, group = "work", more = {}) => ({ path, group, letter: "M", add: 1, del: 2, before: "100644:a", mode: "100644", after: null, ...more }) as any;
const signed = (path: string, group = "work", hash = "b") => {
  const one = file(path, group);
  return { ...one, signature: signatureOf(one, hash) };
};

describe("viewed files", () => {
  test("the mark goes when the content changes and comes back with it", () => {
    const viewed = toggleViewed({}, signed("a.ts"));
    expect(isViewed(signed("a.ts"), viewed)).toBe(true);
    expect(isViewed(signed("a.ts", "work", "c"), viewed)).toBe(false);
    expect(isViewed(file("a.ts"), viewed)).toBe(false);
  });

  test("staging the whole file, or comparing the branch, keeps it; marking again takes it away", () => {
    const viewed = toggleViewed({}, signed("a.ts"));
    const staged = { ...file("a.ts", "staged", { after: "100644:b" }) };
    staged.signature = signatureOf(staged, null);
    expect(isViewed(staged, viewed)).toBe(true);
    expect(toggleViewed(viewed, staged)).toEqual({});
    expect(toggleViewed({}, file("link"))).toEqual({});
  });

  test("the next file is the next one not viewed, going round, or none", () => {
    const files = [signed("a"), signed("b"), signed("c")];
    const viewed = toggleViewed(toggleViewed({}, files[1]), files[2]);
    expect(stepFile(files, "work:b", 1, viewed)?.path).toBe("a");
    expect(stepFile(files, "work:a", 1, viewed)).toBeNull();
    expect(stepFile(files, "work:a", 1)?.path).toBe("b");
    expect(stepFile(files, "work:c", 1)?.path).toBe("c");
    expect(stepFile(files, null, 1)?.path).toBe("a");
    expect(stepFile([], null, 1)).toBeNull();
  });
});

describe("what is kept", () => {
  test("each branch of each place has its own review, and an empty one isn't kept", () => {
    const one = storeKey({ on: null, root: "/r", branch: "a" });
    const two = storeKey({ on: "vps", root: "/r", branch: "a" });
    const store = withReview(withReview(undefined, one, { viewed: { x: "1" } }, 1), two, { viewed: { y: "2" } }, 2);
    expect(reviewIn(store, one).viewed).toEqual({ x: "1" });
    expect(Object.keys(withReview(store, one, { viewed: {} }, 3))).toEqual([two]);
    expect(reviewIn(undefined, one)).toEqual({ viewed: {}, notes: [] });
  });

  test("the oldest branches go first past the limit", () => {
    let store: Record<string, unknown> = {};
    for (let at = 0; at < MOST_BRANCHES + 5; at++) store = withReview(store, `k${at}`, { viewed: { x: "1" } }, at);
    expect(Object.keys(store)).toHaveLength(MOST_BRANCHES);
    expect(store.k4).toBeUndefined();
    expect(store.k5).toBeDefined();
  });
});

test("files go in their groups, and the shown one is followed when it is staged", () => {
  const files = [file("a", "staged"), file("a"), file("b")];
  expect(groupsOf(files, null).map((group) => [group.label, group.files.length])).toEqual([["Staged", 1], ["Changes", 2]]);
  expect(groupsOf([file("a", "branch")], "origin/main")[0].label).toBe("Changes since origin/main");
  expect(sameFile(files, "work:a")).toBe(files[1]);
  expect(sameFile([files[0]], "work:a")).toBe(files[0]);
  expect(sameFile(files, "work:gone")).toBeNull();
  expect(totals(files)).toEqual({ add: 3, del: 6 });
  expect([commitLabel(files, false), commitLabel([files[1]], false), commitLabel(files, true)]).toEqual(["Commit staged", "Commit all", "Committing…"]);
});

test("a slow repository is read less often, up to a minute apart", () => {
  expect([nextWait(10, 10000), nextWait(4000, 10000), nextWait(60000, 10000)]).toEqual([10000, 20000, 60000]);
});
