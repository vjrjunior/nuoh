import { beforeEach, describe, expect, test } from "bun:test";
import { equalizePanes, evenWeights, layoutRequest, onMachine, panesIn, treeOf } from "../lib/equalize.js";

const block = (id: string) => ({ id, type: "block", content: { terminal: id }, size: { weight: 0.5 } });
const TREE = {
  id: "tb1",
  type: "row",
  children: [block("a"), { id: "s1", type: "column", children: [{ id: "s2", type: "row", children: [block("b"), block("c")] }, block("d")] }],
};
const reply = (root: unknown, tab = "tb1") => `${JSON.stringify({ jsonrpc: "2.0", id: 1, result: { value: { spaces: [{ id: "sp0" }, { id: "sp1", tabs: [{ id: "other", root: block("x") }, { id: tab, root }] }] } } })}\n`;

type Pane = { pane: string; tab: string; zoomed?: boolean };

let list: Pane[];
let ran: [string, unknown][];
let notices: Record<string, unknown>[];
let asked: string[];
let read: (request: string) => Promise<string>;

const io = {
  panes: () => list,
  run: (name: string, args: unknown) => ran.push([name, args]),
  notify: (notice: Record<string, unknown>) => notices.push(notice),
  read: (request: string) => {
    asked.push(request);
    return read(request);
  },
};

beforeEach(() => {
  list = ["a", "b", "c", "d"].map((pane) => ({ pane, tab: "tb1" }));
  list.push({ pane: "x", tab: "other" });
  ran = [];
  notices = [];
  asked = [];
  read = async () => reply(TREE);
});

describe("the plan", () => {
  test("each side of a split weighs as many panes as it holds, however deep", () => {
    expect(panesIn(TREE)).toEqual(["a", "b", "c", "d"]);
    expect(evenWeights(TREE)).toEqual([
      { id: "a", weight: 1 },
      { id: "s1", weight: 3 },
      { id: "s2", weight: 2 },
      { id: "d", weight: 1 },
      { id: "b", weight: 1 },
      { id: "c", weight: 1 },
    ]);
  });

  test("a tab with one pane has nothing to weigh", () => {
    expect(evenWeights({ id: "tb1", type: "row", children: [block("a")] })).toEqual([]);
  });

  test("a machine's ids lose their prefix, and its layout is asked for by name", () => {
    expect(onMachine("vps/tb1")).toEqual({ machine: "vps", id: "tb1" });
    expect(onMachine("tb1")).toEqual({ machine: null, id: "tb1" });
    expect(JSON.parse(layoutRequest("vps")).params).toEqual({ name: "herdr-app", on: "vps" });
    expect(JSON.parse(layoutRequest(null)).params).toEqual({ name: "herdr-app" });
  });

  test("the tree is the tab's own, and a refused read gives none", () => {
    expect(treeOf(reply(TREE), "tb1")).toEqual(TREE);
    expect(treeOf(reply(TREE), "gone")).toBeNull();
    expect(treeOf('{"id":1,"error":{"message":"no"}}', "tb1")).toBeNull();
    expect(treeOf("", "tb1")).toBeNull();
  });
});

describe("equalizing a tab", () => {
  test("sets every weight and leaves zoom alone when nothing is zoomed", async () => {
    expect(await equalizePanes(io, "b")).toBe(true);
    expect(ran).toHaveLength(6);
    expect(ran[1]).toEqual(["layout.resize", { id: "s1", weight: 3 }]);
    expect(notices).toEqual([]);
  });

  test("a zoomed pane is unzoomed after", async () => {
    list[2].zoomed = true;
    await equalizePanes(io, "c");
    expect(ran.at(-1)).toEqual(["pane.zoom", { pane: "c" }]);
  });

  test("on another machine it asks that machine and resizes with its prefix", async () => {
    list = ["a", "b", "c", "d"].map((pane) => ({ pane: `vps/${pane}`, tab: "vps/tb1" }));
    expect(await equalizePanes(io, "vps/a")).toBe(true);
    expect(JSON.parse(asked[0]).params.on).toBe("vps");
    expect(ran[1]).toEqual(["layout.resize", { id: "vps/s1", weight: 3 }]);
  });

  test("a tab that changed during the read is left alone, with a toast", async () => {
    read = async () => {
      list.push({ pane: "e", tab: "tb1" });
      return reply(TREE);
    };
    expect(await equalizePanes(io, "a")).toBe(false);
    expect(ran).toEqual([]);
    expect(notices[0]).toMatchObject({ title: "Couldn't equalize the panes", body: "The tab changed meanwhile. Try again." });
  });

  test("a layout that can't be read changes nothing and says so", async () => {
    for (const fail of [async () => "not json", async () => "", () => Promise.reject(new Error("timeout"))]) {
      read = fail;
      expect(await equalizePanes(io, "a")).toBe(false);
    }
    expect(ran).toEqual([]);
    expect(notices).toHaveLength(3);
    expect(notices[2]).toMatchObject({ body: "Herdr's layout couldn't be read." });
  });

  test("a pane that is gone does nothing", async () => {
    expect(await equalizePanes(io, "nope")).toBe(false);
    expect(asked).toEqual([]);
  });
});
