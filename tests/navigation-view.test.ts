import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { byKey, calls, click, flush, herdr, makeCx, type Node, texts } from "./app-mocks";

const { default: Navigation } = await import("../mods/navigation/main.js");

let store: Map<string, string>;
let state: Record<string, any>;
let ran: [string, any][];
let opened: Record<string, any>[];
let closed: string[];
let commands: ((command: string) => void)[];
let shown: { view: string; tab: string; pane: string; panel: string | null };
const before = (globalThis as Record<string, unknown>).localStorage;
const TABS: Record<string, string> = { t1: "s1", t2: "s2" };

beforeEach(() => {
  store = new Map();
  state = {};
  ran = [];
  opened = [];
  closed = [];
  commands = [];
  shown = { view: "workspace", tab: "t1", pane: "p1", panel: null };
  (globalThis as Record<string, unknown>).localStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) };
  Object.assign(herdr, {
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? `t.${prop}` : undefined) }),
    checking: () => false,
    props: () => ({}),
    window: () => ({ platform: "macos" }),
    keys: () => [{ action: "navigation.back", keys: "ctrl-cmd-left" }],
    focused: () => ({ tab: shown.tab, pane: shown.pane }),
    panes: () => [
      { pane: "p1", tab: "t1", terminal: "a1", title: "x", program: { name: "zsh" } },
      { pane: "p2", tab: "t2", terminal: "a2", title: "y", program: { name: "vim" } },
    ],
    spaces: () => Object.entries(TABS).map(([tab, id]) => ({ id, name: `space ${id}`, machine: null, active: tab === shown.tab, tabs: [{ id: tab, name: "1", active: true }] })),
    layout: () => ({
      children: [
        { id: "rail", content: { props: { views: [{ id: "canvas", label: "Canvas", icon: "shapes" }] } } },
        { id: "views", active: shown.view, children: [{ id: "workspace", children: [{ id: "panel", hidden: shown.panel == null, children: [{ id: "panel-body", active: shown.panel ?? "files", children: [{ id: "files" }, { id: "changes" }] }] }] }, { id: "canvas" }] },
      ],
    }),
    shared: (key: string) => state[key],
    setShared: (key: string, value: unknown) => {
      state[key] = value;
    },
    run: (name: string, args: any) => {
      ran.push([name, args]);
      if (name === "tab.select") Object.assign(shown, { tab: args.id });
      if (name === "pane.focus") shown.pane = args.pane;
      if (name === "layout.select" && args.stack === "views") shown.view = args.child;
    },
    nextCommand: () => new Promise((resolve) => commands.push(resolve as (command: string) => void)),
    openOverlay: (options: Record<string, unknown>) => opened.push(options),
    closeOverlay: (id: string) => closed.push(id),
  });
});

afterEach(() => {
  (globalThis as Record<string, unknown>).localStorage = before;
});

const settle = (cx: Record<string, any>) => {
  for (const work of cx.afters.splice(0)) work(cx);
};

function start(role: string, more: Record<string, unknown> = {}) {
  const cx = makeCx();
  const mod = new Navigation() as Record<string, any>;
  mod.init({ role, ...more }, cx);
  const draw = (): Node => mod.render(cx);
  return { mod, cx, draw };
}

async function worker() {
  const { mod, cx, draw } = start("worker");
  const look = () => {
    draw();
    settle(cx);
  };
  look();
  await flush();
  const send = async (command: string) => {
    commands.shift()?.(command);
    await flush();
  };
  return { mod, cx, draw, look, send };
}

describe("the worker", () => {
  test("publishes from a timer, not while it draws, and only what changed", async () => {
    let writes = 0;
    const set = herdr.setShared as (key: string, value: unknown) => void;
    herdr.setShared = ((key: string, value: unknown) => (writes++, set(key, value))) as never;
    const { cx, draw } = start("worker");
    draw();
    expect(writes).toBe(0);
    settle(cx);
    draw();
    settle(cx);
    expect(writes).toBe(1);
    expect(state["navigation.state"]).toMatchObject({ back: false, forward: false });
  });

  test("back selects the tab, its pane and, later, its panel", async () => {
    shown.panel = "changes";
    const { cx, look, send } = await worker();
    Object.assign(shown, { tab: "t2", pane: "p2", panel: null });
    look();
    expect(state["navigation.state"]).toMatchObject({ back: true, forward: false });
    await send("back");
    expect(ran).toEqual([
      ["tab.select", { id: "t1" }],
      ["pane.focus", { pane: "p1" }],
    ]);
    settle(cx);
    expect(ran.slice(2)).toEqual([
      ["layout.select", { stack: "panel-body", child: "changes" }],
      ["layout.show", { id: "panel" }],
    ]);
    expect(state["navigation.state"]).toMatchObject({ back: false, forward: true });
  });

  test("the panel stays when the person has moved on", async () => {
    shown.panel = "changes";
    const { cx, look, send } = await worker();
    Object.assign(shown, { tab: "t2", pane: "p2", panel: null });
    look();
    await send("back");
    Object.assign(shown, { tab: "t2", pane: "p2" });
    settle(cx);
    expect(ran.map(([name]) => name)).toEqual(["tab.select", "pane.focus"]);
  });

  test("a view is only selected, with no pane focused, and leaving it selects the Workspace first", async () => {
    const { look, send, cx } = await worker();
    shown.view = "canvas";
    look();
    await send("back");
    expect(ran.map(([name, args]) => [name, args.child ?? args.id ?? args.pane])).toEqual([
      ["layout.select", "workspace"],
      ["tab.select", "t1"],
      ["pane.focus", "p1"],
    ]);
    settle(cx);
    ran = [];
    await send("forward");
    expect(ran).toEqual([["layout.select", { stack: "views", child: "canvas" }]]);
  });

  test("the mouse's side buttons step too, and the history is there after a restart", async () => {
    const first = await worker();
    Object.assign(shown, { tab: "t2", pane: "p2" });
    first.look();
    const { cx, draw } = start("worker");
    const root = draw();
    settle(cx);
    const release = root.calls.filter(([name]) => name === "on_window_mouse_up").map(([, args]) => args as [string, (event: unknown, cx: unknown) => void]);
    expect(release.map(([button]) => button)).toEqual(["back", "forward"]);
    release[0][1]({}, cx);
    expect(ran[0]).toEqual(["tab.select", { id: "t1" }]);
  });
});

describe("the arrows", () => {
  test("run their command only when there is somewhere to go, and name their key", () => {
    state["navigation.state"] = { back: true, forward: false, recent: [] };
    const root = start("buttons").draw();
    click(byKey(root, "navigation-back"), makeCx());
    click(byKey(root, "navigation-forward"), makeCx());
    expect(ran.map(([name]) => name)).toEqual(["navigation.back"]);
    expect(calls(byKey(root, "navigation-back"), "tooltip")).toEqual(["Back  ⌃⌘←"]);
    expect(root.kids.map((kid) => calls(kid, "opacity")[0])).toEqual([1, 0.4]);
  });

  test("a right-click lists the recent places and the click that follows it does nothing", () => {
    state["navigation.state"] = { back: true, forward: false, recent: [{ view: "canvas" }, { view: "workspace", space: "s1", tab: "t1" }] };
    const cx = makeCx();
    const root = start("buttons").draw();
    root.kids[0].handlers["down:right"][0]({}, cx);
    click(byKey(root, "navigation-back"), cx);
    expect(opened).toEqual([{ mod: "navigation", kind: "popup", width: 320, height: 70, props: { role: "recent" } }]);
    expect(ran).toEqual([]);
  });
});

describe("recent places", () => {
  const press = (root: Node, key: string, cx: unknown) => (calls(root, "on_key_down")[0] as (event: unknown, cx: unknown) => void)({ key }, cx);

  test("starts on the first that isn't here, and Enter goes there", () => {
    state["navigation.state"] = { back: true, forward: false, recent: [{ view: "workspace", space: "s1", tab: "t1" }, { view: "canvas" }, { view: "workspace", space: "s2", tab: "t2" }, { view: "workspace", space: "s9", tab: "gone" }] };
    const { cx, draw } = start("recent", { overlay: "o1" });
    expect(texts(draw())).toEqual(["space s1 › x", "Canvas", "space s2 › y"]);
    press(draw(), "down", cx);
    press(draw(), "enter", cx);
    expect(closed).toEqual(["o1"]);
    expect(ran).toEqual([["navigation.visit:tab t2", undefined]]);
  });

  test("with none yet it says so, and Escape closes", () => {
    const { cx, draw } = start("recent", { overlay: "o1" });
    expect(texts(draw())).toEqual(["The places you go to show here."]);
    press(draw(), "enter", cx);
    press(draw(), "escape", cx);
    expect(closed).toEqual(["o1"]);
    expect(ran).toEqual([]);
  });
});

test("a check draws every role without starting anything", () => {
  Object.assign(herdr, { checking: () => true, props: () => null, focused: () => null, panes: () => [], spaces: () => [], layout: () => null, window: () => null, keys: () => [] });
  for (const role of ["worker", "buttons", "recent"]) {
    const { cx, draw } = start(role);
    draw();
    expect(cx.spawned).toBe(0);
  }
});
