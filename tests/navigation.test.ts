import { describe, expect, test } from "bun:test";
import { BRIEF_MS, create, exists, follow, HOLD_MS, load, MAX_STEPS, placeKey, placeLabel, placeNow, save, stateOf, step, visit } from "../mods/navigation/history.js";

type Place = Record<string, any>;
const tab = (id: string, more: Place = {}): Place => ({ view: "workspace", space: `s-${id}`, tab: id, pane: `p-${id}`, panel: null, ...more });
const view = (id: string): Place => ({ view: id });
const all = () => true;
const at = (h: Place) => placeKey(h.steps[h.at]);

function been(...places: Place[]) {
  const h = create();
  places.forEach((place, index) => follow(h, place, (index - places.length) * 1000));
  return h;
}

const go = (h: Place, by: number, time: number, there: (place: Place) => boolean = all) => {
  const place = step(h, by, there, time);
  if (place) follow(h, place, time + 10);
  follow(h, h.steps[h.at], time + HOLD_MS + 1);
  return place;
};

describe("the steps", () => {
  test("another tab, space or view is a step; the same one again isn't", () => {
    const h = been(tab("a"), tab("a"), tab("b"), view("canvas"), view("canvas"), tab("b"));
    expect(h.steps.map(placeKey)).toEqual(["tab a", "tab b", "view canvas", "tab b"]);
  });

  test("another pane or panel changes the step it is on", () => {
    const h = been(tab("a"), tab("a", { pane: "p2", panel: "files" }));
    expect(h.steps).toEqual([tab("a", { pane: "p2", panel: "files" })]);
    expect(follow(h, tab("a", { pane: null, panel: "files" }), 9)).toBe(false);
    expect(h.steps[0].pane).toBe("p2");
  });

  test("back and forward retrace them, with the pane and panel left there", () => {
    const h = been(tab("a", { panel: "changes" }), tab("b"), view("canvas"));
    expect(go(h, -1, 100)).toEqual(tab("b"));
    expect(go(h, -1, 5000)).toEqual(tab("a", { panel: "changes" }));
    expect(go(h, -1, 9000)).toBeNull();
    expect(go(h, 1, 12000)).toEqual(tab("b"));
    expect(h.steps).toHaveLength(3);
  });

  test("pressing back twice quickly goes two steps", () => {
    const h = been(tab("a"), tab("b"), tab("c"));
    step(h, -1, all, 100);
    expect(step(h, -1, all, 150)).toEqual(tab("a"));
    follow(h, tab("b"), 160);
    follow(h, tab("a"), 170);
    follow(h, tab("a"), 100 + 2 * HOLD_MS);
    expect(at(h)).toBe("tab a");
    expect(h.steps).toHaveLength(3);
  });

  test("while it goes, what shows on the way and the panel not yet put back aren't recorded", () => {
    const h = been(tab("a", { panel: "files" }), tab("b"));
    step(h, -1, all, 100);
    expect(follow(h, tab("b"), 110)).toBe(false);
    expect(follow(h, tab("a", { panel: null }), 120)).toBe(false);
    expect(h.steps[0].panel).toBe("files");
  });

  test("moving on right after arriving is a step of its own", () => {
    const h = been(tab("a"), tab("b"));
    step(h, -1, all, 100);
    follow(h, tab("a"), 110);
    follow(h, tab("c"), 200);
    expect(h.steps.map(placeKey)).toEqual(["tab a", "tab c"]);
  });

  test("a step that never arrives leaves the history where it was", () => {
    const h = been(tab("a"), tab("b"));
    step(h, -1, all, 100);
    follow(h, tab("b"), 101 + HOLD_MS);
    expect(at(h)).toBe("tab b");
    expect(h.steps).toHaveLength(2);
  });

  test("going somewhere new after going back drops the forward steps", () => {
    const h = been(tab("a"), tab("b"), tab("c"));
    go(h, -1, 100);
    follow(h, tab("d"), 9000);
    expect(h.steps.map(placeKey)).toEqual(["tab a", "tab b", "tab d"]);
    expect(stateOf(h, all)).toMatchObject({ back: true, forward: false });
  });

  test("a closed tab is skipped and kept, and the same place on both sides of it isn't a step", () => {
    const h = been(tab("a"), tab("b"), tab("a"));
    const open = (place: Place) => place.tab !== "b";
    expect(stateOf(h, open)).toMatchObject({ back: false, forward: false });
    expect(step(h, -1, open, 100)).toBeNull();
    expect(h.steps).toHaveLength(3);
  });

  test("tabs passed by with a key held down aren't steps, nor recent", () => {
    const h = been(tab("a"), tab("b"), tab("c"));
    ["d", "a", "b", "e"].forEach((id, index) => follow(h, tab(id), 100 + index * 80));
    expect(h.steps.map(placeKey)).toEqual(["tab a", "tab b", "tab c", "tab e"]);
    expect(h.recent.map(placeKey)).toEqual(["tab e", "tab c", "tab b", "tab a"]);
    follow(h, tab("f"), 340 + BRIEF_MS);
    expect(h.steps.map(placeKey)).toEqual(["tab a", "tab b", "tab c", "tab e", "tab f"]);
  });

  test("passing by and returning leaves the history as it was", () => {
    const h = been(tab("a"), tab("b"));
    follow(h, tab("c"), 100);
    follow(h, tab("b"), 200);
    expect(h.steps.map(placeKey)).toEqual(["tab a", "tab b"]);
    expect(h.recent.map(placeKey)).toEqual(["tab b", "tab a"]);
  });

  test("the oldest steps leave past the limit", () => {
    const h = been(...Array.from({ length: MAX_STEPS + 5 }, (_, index) => tab(`t${index}`)));
    expect(h.steps).toHaveLength(MAX_STEPS);
    expect(at(h)).toBe(`tab t${MAX_STEPS + 4}`);
  });
});

describe("recent places", () => {
  test("each shows once, latest first, without the closed ones, and picking one is a new step", () => {
    const h = been(tab("a"), tab("b"), tab("a"), view("canvas"));
    expect(stateOf(h, all).recent).toEqual([{ view: "canvas" }, { view: "workspace", space: "s-a", tab: "a" }, { view: "workspace", space: "s-b", tab: "b" }]);
    expect(stateOf(h, (place: Place) => place.tab !== "b").recent).toHaveLength(2);
    expect(visit(h, "tab b", all, 100)).toEqual(tab("b"));
    expect(h.steps.map(placeKey)).toEqual(["tab a", "tab b", "tab a", "view canvas", "tab b"]);
    expect(visit(h, "tab b", all, 200)).toBeNull();
    expect(visit(h, "tab gone", all, 200)).toBeNull();
  });

  test("a row says its space and tab, or its view, and a tab that closed has none", () => {
    const spaces = [{ id: "s-a", name: "nuoh", machine: "vps", tabs: [{ id: "a", name: "1" }] }];
    const names = { spaces, views: [{ id: "canvas", label: "Canvas", icon: "shapes" }], title: () => "fix login" };
    expect(placeLabel(tab("a"), names)).toMatchObject({ label: "nuoh › fix login", machine: "vps" });
    expect(placeLabel(view("canvas"), names)).toMatchObject({ label: "Canvas", icon: "shapes" });
    expect(placeLabel(tab("z"), names)).toBeNull();
  });
});

describe("kept between starts", () => {
  test("what is saved comes back, with where it was", () => {
    const h = been(tab("a", { panel: "files" }), view("canvas"), tab("b"));
    go(h, -1, 100);
    const back = load(save(h));
    expect(back.steps).toEqual(h.steps);
    expect(back.at).toBe(1);
    expect(back.recent).toEqual(h.recent);
  });

  test("a broken store is an empty history, and broken steps are left out", () => {
    for (const text of [null, "", "{", "7", '{"steps":3}']) expect(load(text)).toEqual(create());
    const h = load(JSON.stringify({ steps: [{ view: "workspace" }, tab("a"), null, tab("b")], at: 1, recent: ["x"] }));
    expect(h.steps.map(placeKey)).toEqual(["tab a", "tab b"]);
    expect(h.at).toBe(0);
    expect(h.recent).toEqual([]);
  });
});

describe("where the person is", () => {
  const spaces = [{ id: "s1", active: true, tabs: [{ id: "t1" }, { id: "t2", active: true }] }];
  const root = (active: string, panel: Place | null) => ({
    children: [{ id: "views", active, children: [{ id: "workspace", children: panel ? [{ id: "panel", ...panel, children: [{ id: "panel-body", active: "changes" }] }] : [] }, { id: "canvas" }] }],
  });

  test("the tab shown, its focused pane and the open panel", () => {
    expect(placeNow(root("workspace", { hidden: false }), { tab: "t2", pane: "p9" }, spaces)).toEqual({ view: "workspace", space: "s1", tab: "t2", pane: "p9", panel: "changes" });
    expect(placeNow(root("workspace", { hidden: true }), null, spaces)).toMatchObject({ pane: null, panel: null });
    expect(placeNow(root("workspace", null), { tab: "t1", pane: "p1" }, spaces)).toEqual({ view: "workspace", space: "s1", tab: "t2", pane: null });
  });

  test("another view is a place without a tab, and nothing shown is none", () => {
    expect(placeNow(root("canvas", null), { tab: "t2", pane: "p9" }, spaces)).toEqual({ view: "canvas" });
    expect(placeNow(root("workspace", null), null, [])).toBeNull();
    expect(placeNow(null, null, spaces)).toBeNull();
  });

  test("a place exists while its tab or its view does", () => {
    expect(exists(tab("t1"), spaces, [])).toBe(true);
    expect(exists(tab("t7"), spaces, [])).toBe(false);
    expect(exists(view("canvas"), spaces, ["canvas"])).toBe(true);
    expect(exists(view("gone"), spaces, ["canvas"])).toBe(false);
  });
});
