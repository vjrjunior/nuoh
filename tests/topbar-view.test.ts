import { beforeEach, describe, expect, test } from "bun:test";
import { byKey, calls, click, herdr, makeCx, type Node, svgs, texts, walk } from "./app-mocks";

const { default: Topbar } = await import("../mods/topbar/main.js");

let role: string | undefined = "title";
let sidebarPx = 268;
let spaceList: Record<string, unknown>[] = [];
let focus: Record<string, unknown> | null = null;
let paneList: Record<string, unknown>[] = [];
let store: Record<string, unknown> = {};
let runs: [string, unknown][] = [];
let overlays: Record<string, any>[] = [];
let closed: unknown[] = [];
let options: Record<string, unknown> = {};

beforeEach(() => {
  role = "title";
  sidebarPx = 268;
  spaceList = [
    { id: "s0", name: "other", active: false, machine: null, branch: "main", tabs: [{ id: "t0" }] },
    { id: "s1", name: "nuoh", active: true, machine: null, branch: "main", tabs: [{ id: "t1" }] },
  ];
  focus = { space: "s1", tab: "t1", pane: "p1" };
  paneList = [{ pane: "p1", tab: "t1", branch: "feat/nuoh-frame" }];
  store = { "space.colors": { s1: "ansi4" } };
  runs = [];
  overlays = [];
  closed = [];
  options = {};
  Object.assign(herdr, {
    layoutOptions: () => options,
    machines: () => [{ name: null, layout: "ready" }],
    openOverlay: (spec: Record<string, any>) => overlays.push(spec),
    closeOverlay: (id: unknown) => closed.push(id),
    checking: () => true,
    theme: () => new Proxy({}, { get: (_x, p) => (typeof p === "string" ? `t.${p}` : undefined) }),
    props: () => (role == null ? {} : { role }),
    layout: () => ({ id: "root", children: [{ id: "sidebar", size: { px: sidebarPx } }] }),
    spaces: () => spaceList,
    focused: () => focus,
    panes: () => paneList,
    shared: (key: string) => store[key],
    setShared: (key: string, value: unknown) => (store[key] = value),
    run: (name: string, args: unknown) => runs.push([name, args]),
  });
});

const draw = () => new Topbar().render() as Node;
const press = (node: Node) => {
  let stopped = false;
  node.handlers["down:left"]?.[0]?.({}, { stop_propagation: () => (stopped = true) });
  return stopped;
};

describe("the title", () => {
  test("shows the fold button, the space's avatar in its color, its name and the focused pane's branch", () => {
    const root = draw();
    expect(svgs(root)).toEqual(["mods/kit/icons/panel-left.svg", "mods/kit/icons/git-branch.svg"]);
    expect(texts(root)).toEqual(["N", "nuoh", "feat/nuoh-frame"]);
    const avatar = walk(root).find((node) => node.texts.includes("N")) as Node;
    expect(calls(avatar, "bg")).toEqual(["#5b8def"]);
    expect(calls(avatar, "size")).toEqual([28]);
    expect(calls(avatar, "rounded")).toEqual([8]);
  });

  test("the name is 17 px semibold in the foreground color", () => {
    const name = walk(draw()).find((node) => node.texts.includes("nuoh")) as Node;
    expect(calls(name, "text_size")).toEqual([17]);
    expect(calls(name, "font_semibold")).toHaveLength(1);
    expect(calls(name, "text_color")).toEqual(["t.foreground"]);
  });

  test("the branch is the kit's tag, with the branch icon in a quieter gray", () => {
    const chip = byKey(draw(), "branch");
    expect(calls(chip, "bg")).toEqual(["t.foreground0D"]);
    expect(calls(chip, "h")).toEqual([22]);
    expect(calls(chip, "tooltip")).toEqual(["feat/nuoh-frame"]);
    expect(calls(chip.kids[0] as Node, "text_color")).toEqual(["t.unknown"]);
  });

  test("a space outside git shows no chip", () => {
    spaceList = [{ id: "s1", name: "~", active: true, machine: null, branch: null, tabs: [{ id: "t1" }] }];
    paneList = [{ pane: "p1", tab: "t1", branch: null }];
    expect(() => byKey(draw(), "branch")).toThrow("no element branch");
    expect(texts(draw())).toEqual(["~", "~"]);
  });

  test("folded, only the fold button shows, centered", () => {
    sidebarPx = 44;
    const root = draw();
    expect(svgs(root)).toEqual(["mods/kit/icons/panel-left.svg"]);
    expect(texts(root)).toEqual([]);
    expect(calls(root, "justify_center")).toHaveLength(1);
    expect(calls(byKey(root, "sidebar-toggle"), "tooltip")).toEqual(["Expand sidebar"]);
  });

  test("with no space yet, only the fold button shows", () => {
    spaceList = [];
    expect(texts(draw())).toEqual([]);
  });
});

describe("the fold button", () => {
  test("folds an open sidebar to 44 px and keeps its width", () => {
    const toggle = byKey(draw(), "sidebar-toggle");
    expect(calls(toggle, "tooltip")).toEqual(["Collapse sidebar"]);
    click(toggle, makeCx());
    expect(store["sidebar.width.nuoh"]).toBe(268);
    expect(store["sidebar.collapsed"]).toBe(true);
    expect(runs).toEqual([["layout.resize", { id: "sidebar", px: 44 }]]);
  });

  test("opens a folded sidebar to the width it had", () => {
    sidebarPx = 44;
    store["sidebar.width"] = 320;
    click(byKey(draw(), "sidebar-toggle"), makeCx());
    expect(store["sidebar.width"]).toBe(320);
    expect(store["sidebar.collapsed"]).toBe(false);
    expect(runs).toEqual([["layout.resize", { id: "sidebar", px: 320 }]]);
  });

  test("a press on it never drags the window", () => {
    expect(press(byKey(draw(), "sidebar-toggle"))).toBe(true);
  });
});

describe("the machine pill", () => {
  beforeEach(() => {
    role = "machine";
  });

  test("names this computer with a monitor and a chevron, at the right end", () => {
    const root = draw();
    expect(calls(root, "justify_end")).toHaveLength(1);
    expect(texts(root)).toEqual(["This computer"]);
    expect(svgs(root)).toEqual(["mods/kit/icons/monitor.svg", "mods/kit/icons/chevron-down.svg"]);
    const pill = byKey(root, "machine");
    expect(calls(pill, "h")).toEqual([34]);
    expect(calls(pill, "bg")).toEqual(["t.surface"]);
    expect(calls(pill, "border_color")).toEqual(["t.foreground12"]);
    expect(calls(pill, "tooltip")).toEqual(["Machines"]);
  });

  test("names the shown space's machine with a server", () => {
    spaceList = [{ id: "s1", name: "api", active: true, machine: "vps", branch: null, tabs: [] }];
    const root = draw();
    expect(texts(root)).toEqual(["vps"]);
    expect(svgs(root)[0]).toBe("mods/kit/icons/server.svg");
  });

  test("a click opens the machines menu, and a press never drags the window", () => {
    const pill = byKey(draw(), "machine");
    expect(press(pill)).toBe(true);
    click(pill, makeCx());
    expect(overlays).toEqual([{ mod: "topbar", kind: "popup", width: 250, height: 118, props: { role: "machines" } }]);
  });
});

describe("the band under the traffic lights", () => {
  test("draws nothing", () => {
    role = "lights";
    const root = draw();
    expect(root.kids).toEqual([]);
    expect(texts(root)).toEqual([]);
    expect(calls(root, "bg")).toEqual([]);
  });

  test("is what a block without a role shows", () => {
    role = undefined;
    expect(draw().kids).toEqual([]);
  });
});

describe("the sidebar button set to Hide", () => {
  test("hides the sidebar instead of folding it, and says so", () => {
    options = { sidebar_button: "hide" };
    const toggle = byKey(draw(), "sidebar-toggle");
    expect(calls(toggle, "tooltip")).toEqual(["Hide sidebar"]);
    click(toggle, makeCx());
    expect(runs).toEqual([["layout.hide", { id: "sidebar" }]]);
  });

  test("a width saved before nuoh kept one per layout still opens the sidebar", () => {
    sidebarPx = 44;
    store["sidebar.width"] = 300;
    click(byKey(draw(), "sidebar-toggle"), makeCx());
    expect(runs).toEqual([["layout.resize", { id: "sidebar", px: 300 }]]);
  });
});

describe("the machines menu", () => {
  const open = () => {
    role = "machines";
    const view = new Topbar();
    view.init({ role: "machines" }, makeCx());
    return view;
  };

  beforeEach(() => {
    spaceList = [...spaceList, { id: "s2", name: "api", active: false, machine: "vps", branch: null, tabs: [] }];
    herdr.machines = () => [{ name: null, layout: "ready" }, { name: "vps", layout: "ready" }, { name: "box", layout: "ready" }];
  });

  test("lists this computer with a check, then each machine, then Add and Manage", () => {
    const root = open().render() as Node;
    expect(texts(root)).toEqual(["This computer", "box", "vps", "Add machine…", "Manage machines…"]);
    expect(svgs(byKey(root, "machine-local"))).toContain("mods/kit/icons/check.svg");
  });

  test("picking a machine shows its first space, or makes one there", () => {
    const view = open();
    click(byKey(view.render() as Node, "machine-vps"), makeCx());
    expect(runs).toEqual([["space.select", { id: "s2" }]]);
    runs = [];
    click(byKey(view.render() as Node, "machine-box"), makeCx());
    expect(runs).toEqual([["space.new", { machine: "box" }]]);
  });

  test("Add machine and Manage machines open Herdr's own screens", () => {
    const view = open();
    click(byKey(view.render() as Node, "machine-add"), makeCx());
    click(byKey(view.render() as Node, "machine-manage"), makeCx());
    expect(runs).toEqual([
      ["mod.open", { name: "machine-add" }],
      ["app.settings", { section: "machines" }],
    ]);
  });
});
