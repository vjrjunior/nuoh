import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { byKey, calls, click, flush, herdr, makeCx, type Node, svgs, walk } from "./app-mocks";

const { default: Rail } = await import("../mods/rail/main.js");

const VIEWS = [
  { id: "workspace", label: "Workspace", icon: "terminal", key: "ctrl-cmd-1" },
  { id: "board", label: "Board", icon: "square-kanban", key: "ctrl-cmd-2" },
];

let active = "workspace";
let focus: Record<string, unknown> | null = null;
let paneIds: string[] = [];
let agentList: Record<string, unknown>[] = [];
let runs: [string, unknown][] = [];
let notes: Record<string, unknown>[] = [];
let commands: ((command: string) => void)[] = [];

beforeEach(() => {
  active = "workspace";
  focus = { space: "s1", tab: "t1", pane: "p1" };
  paneIds = ["p1", "p2"];
  agentList = [];
  runs = [];
  notes = [];
  commands = [];
  Object.assign(herdr, {
    theme: () => new Proxy({}, { get: (_x, p) => (typeof p === "string" ? `t.${p}` : undefined) }),
    props: () => ({ views: VIEWS }),
    layout: () => ({ id: "root", children: [{ id: "rail" }, { id: "views", type: "stack", active, children: [{ id: "workspace" }, { id: "board" }] }] }),
    focused: () => focus,
    panes: () => paneIds.map((pane) => ({ pane })),
    agents: () => agentList,
    keys: () => [
      { section: "global", keys: "cmd-shift-p", action: "app.palette" },
      { section: "global", keys: "cmd-,", action: "app.settings" },
    ],
    window: () => ({ platform: "macos" }),
    run: (name: string, args: unknown) => runs.push([name, args]),
    nextCommand: () => new Promise((resolve) => commands.push(resolve)),
    notify: (note: Record<string, unknown>) => notes.push(note),
    updates: () => ({ app: { version: "0.1.18", ready: null, updates: true }, core: { ready: null } }),
  });
});

function start() {
  const rail = new Rail();
  rail.init(null, makeCx());
  return rail;
}

async function command(name: string) {
  await flush();
  commands.shift()?.(name);
  await flush();
}

const draw = (rail: InstanceType<typeof Rail>) => rail.render() as Node;

describe("tiles", () => {
  test("search on top, then each view in order, then settings", () => {
    const root = draw(start());
    const tiles = walk(root).filter((node) => node.key?.startsWith("rail-")).map((node) => node.key);
    expect(tiles).toEqual(["rail-search", "rail-workspace", "rail-board", "rail-settings"]);
    expect(svgs(root)).toEqual(["mods/kit/icons/search.svg", "mods/kit/icons/terminal.svg", "mods/kit/icons/square-kanban.svg", "mods/kit/icons/settings.svg"]);
  });

  test("sit 7 px inside the card's top and bottom, on the card's own fill", () => {
    const root = draw(start());
    expect(calls(root, "py")).toEqual([7]);
    expect(calls(root, "pt")).toEqual([]);
    expect(calls(root, "bg")).toEqual([]);
  });

  test("are 40 px with 11 px corners", () => {
    const tile = byKey(draw(start()), "rail-workspace");
    expect(calls(tile, "size")).toEqual([40]);
    expect(calls(tile, "rounded")).toEqual([11]);
  });

  test("the shown view is selected, in the design system's Rail tile fill and line, and the others are muted", () => {
    active = "board";
    const root = draw(start());
    expect(calls(byKey(root, "rail-board"), "bg")).toEqual(["t.foreground14"]);
    expect(calls(byKey(root, "rail-board"), "border_color")).toEqual(["t.foreground1F"]);
    expect(calls(byKey(root, "rail-board"), "text_color")).toEqual(["t.foreground"]);
    expect(calls(byKey(root, "rail-workspace"), "bg")).toEqual([]);
    expect(calls(byKey(root, "rail-workspace"), "border_color")).toEqual([]);
    expect(calls(byKey(root, "rail-workspace"), "text_color")).toEqual(["t.muted"]);
  });

  test("each tile names itself and its key", () => {
    const root = draw(start());
    expect(calls(byKey(root, "rail-workspace"), "tooltip")).toEqual(["Workspace  ⌃⌘1"]);
    expect(calls(byKey(root, "rail-board"), "tooltip")).toEqual(["Board  ⌃⌘2"]);
    expect(calls(byKey(root, "rail-search"), "tooltip")).toEqual(["Search  ⌘⇧P"]);
    expect(calls(byKey(root, "rail-settings"), "tooltip")).toEqual(["Settings  ⌘,"]);
  });

  test("a press on a tile never drags the window", () => {
    let stopped = false;
    byKey(draw(start()), "rail-board").handlers["down:left"]?.[0]?.({}, { stop_propagation: () => (stopped = true) });
    expect(stopped).toBe(true);
  });
});

describe("clicks", () => {
  test("a view tile selects its view", () => {
    click(byKey(draw(start()), "rail-board"));
    expect(runs).toEqual([["layout.select", { stack: "views", child: "board" }]]);
  });

  test("search opens the palette and settings opens Settings", () => {
    const root = draw(start());
    click(byKey(root, "rail-search"));
    click(byKey(root, "rail-settings"));
    expect(runs).toEqual([
      ["mod.open", { name: "palette" }],
      ["app.settings", undefined],
    ]);
  });
});

describe("the Workspace badge", () => {
  const badge = (root: Node) => walk(byKey(root, "rail-workspace")).find((node) => calls(node, "absolute").length > 0);

  test("shows the most urgent agent, ringed in the rail card's color", () => {
    agentList = [{ status: "working" }, { status: "blocked" }];
    const dot = badge(draw(start())) as Node;
    expect(calls(dot, "bg")).toEqual(["t.blocked"]);
    expect(calls(dot, "border_color")).toEqual(["t.surface"]);
  });

  test("stays off when no agent needs anything", () => {
    agentList = [{ status: "idle" }];
    expect(badge(draw(start()))).toBeUndefined();
  });

  test("only the Workspace tile carries it", () => {
    agentList = [{ status: "done" }];
    const root = draw(start());
    expect(walk(byKey(root, "rail-board")).some((node) => calls(node, "absolute").length > 0)).toBe(false);
  });
});

describe("a waiting update", () => {
  const badge = (root: Node) => walk(byKey(root, "rail-settings")).find((node) => calls(node, "absolute").length > 0);

  test("puts an accent dot on Settings and names the version in its tooltip", () => {
    herdr.updates = () => ({ app: { version: "0.1.18", ready: "0.1.19", updates: true }, core: { ready: null } });
    const root = draw(start());
    expect(calls(badge(root) as Node, "bg")).toEqual(["t.accent"]);
    expect(calls(byKey(root, "rail-settings"), "tooltip")).toEqual(["Settings · Update 0.1.19 ready  ⌘,"]);
  });

  test("opens Settings on Updates", () => {
    herdr.updates = () => ({ app: { version: "0.1.18", ready: "0.1.19", updates: true }, core: { ready: null } });
    click(byKey(draw(start()), "rail-settings"));
    expect(runs).toEqual([["app.settings", { section: "updates" }]]);
  });

  test("a core update alone leaves Settings as it is", () => {
    herdr.updates = () => ({ app: { version: "0.1.18", ready: null, updates: true }, core: { ready: "0.1.14" } });
    const root = draw(start());
    expect(badge(root)).toBeUndefined();
    expect(calls(byKey(root, "rail-settings"), "tooltip")).toEqual(["Settings  ⌘,"]);
  });
});

describe("back to the Workspace", () => {
  test("a focus moved from outside while Board shows selects the Workspace", () => {
    active = "board";
    const rail = start();
    draw(rail);
    focus = { space: "s1", tab: "t2", pane: "p2" };
    draw(rail);
    expect(runs).toEqual([["layout.select", { stack: "views", child: "workspace" }]]);
  });

  test("the rail's own click remembers the focus it leaves", () => {
    const rail = start();
    const before = draw(rail);
    focus = { space: "s1", tab: "t2", pane: "p2" };
    click(byKey(before, "rail-board"));
    active = "board";
    draw(rail);
    expect(runs).toEqual([["layout.select", { stack: "views", child: "board" }]]);
  });

  test("nothing moves while the Workspace shows", () => {
    const rail = start();
    draw(rail);
    focus = { space: "s1", tab: "t2", pane: "p2" };
    draw(rail);
    expect(runs).toEqual([]);
  });
});

describe("the next agent waiting", () => {
  const agent = (address: string, status: string, pane: string | null = `p-${address}`) => ({ address, status, pane });

  test("focuses the blocked agent first, then the next on each press", async () => {
    agentList = [agent("t1", "done"), agent("t2", "blocked"), agent("t3", "working")];
    start();
    await command("waiting");
    expect(runs).toEqual([["pane.focus", { pane: "p-t2" }]]);
    focus = { space: "s1", tab: "t1", pane: "p-t2", terminal: "t2" };
    await command("waiting");
    expect(runs.at(-1)).toEqual(["pane.focus", { pane: "p-t1" }]);
  });

  test("the one waiting longest goes first", async () => {
    const rail = start();
    agentList = [agent("t1", "blocked")];
    setSystemTime(new Date(1000));
    draw(rail);
    agentList = [agent("t1", "blocked"), agent("t2", "blocked")];
    setSystemTime(new Date(500_000));
    agentList = [agent("t2", "blocked"), agent("t1", "blocked")];
    draw(rail);
    setSystemTime();
    await command("waiting");
    expect(runs).toEqual([["pane.focus", { pane: "p-t1" }]]);
  });

  test("remembers when each one began waiting after the rail starts again", async () => {
    const store = new Map<string, string>();
    const global = globalThis as Record<string, unknown>;
    global.localStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
    try {
      agentList = [agent("t1", "blocked")];
      setSystemTime(new Date(1000));
      draw(start());
      await flush();
      commands = [];
      setSystemTime(new Date(500_000));
      agentList = [agent("t2", "blocked"), agent("t1", "blocked")];
      start();
      await command("waiting");
      expect(runs).toEqual([["pane.focus", { pane: "p-t1" }]]);
      expect(JSON.parse(store.get("changed") ?? "{}").t1).toEqual({ s: "blocked", at: 1000 });
    } finally {
      setSystemTime();
      delete global.localStorage;
    }
  });

  test("a sub-agent without a pane opens as a peek", async () => {
    agentList = [agent("t9", "blocked", null)];
    start();
    await command("waiting");
    expect(runs).toEqual([["terminal.peek", { terminal: "t9" }]]);
  });

  test("from another view it brings the Workspace back first", async () => {
    active = "board";
    agentList = [agent("t2", "blocked")];
    start();
    await command("waiting");
    expect(runs).toEqual([
      ["layout.select", { stack: "views", child: "workspace" }],
      ["pane.focus", { pane: "p-t2" }],
    ]);
  });

  test("with nobody waiting a toast says so", async () => {
    agentList = [agent("t3", "working"), agent("t4", "idle")];
    start();
    await command("waiting");
    expect(runs).toEqual([]);
    expect(notes).toEqual([{ title: "Nobody is waiting", level: "info", timeout: 2000 }]);
  });

  test("other commands do nothing and the rail keeps listening", async () => {
    agentList = [agent("t2", "blocked")];
    start();
    await command("other");
    expect(runs).toEqual([]);
    await command("waiting");
    expect(runs).toEqual([["pane.focus", { pane: "p-t2" }]]);
  });
});

describe("the Settings tile's menu", () => {
  let overlays: Record<string, unknown>[] = [];
  let closed: unknown[] = [];

  beforeEach(() => {
    overlays = [];
    closed = [];
    herdr.openOverlay = ((spec: Record<string, unknown>) => {
      overlays.push(spec);
      return "o1";
    }) as never;
    herdr.closeOverlay = ((id: unknown) => closed.push(id)) as never;
  });

  const pressRight = (root: Node) => {
    const node = byKey(root, "rail-settings");
    const handlers = node.handlers["down:right"] ?? [];
    expect(handlers).toHaveLength(1);
    for (const handler of handlers) handler({}, makeCx());
  };

  function menu() {
    herdr.props = () => ({ role: "settings-menu", overlay: "o1" });
    const view = new Rail();
    view.init(null, makeCx());
    return view;
  }

  test("a right-click opens the rail's own popup, and the click it also fires doesn't open Settings", () => {
    const root = draw(start());
    pressRight(root);
    click(byKey(root, "rail-settings"));
    expect(overlays).toEqual([{ mod: "rail", kind: "popup", width: 240, height: 100, props: { role: "settings-menu" } }]);
    expect(runs).toEqual([]);
    click(byKey(root, "rail-settings"));
    expect(runs).toEqual([["app.settings", undefined]]);
  });

  test("only the Settings tile has a menu", () => {
    const root = draw(start());
    expect(byKey(root, "rail-search").handlers["down:right"]).toBeUndefined();
    expect(byKey(root, "rail-workspace").handlers["down:right"]).toBeUndefined();
  });

  test("lists Settings, Check for updates and Restart Herdr, which run their commands", () => {
    const root = draw(menu());
    expect(svgs(root)).toEqual(["mods/kit/icons/settings.svg", "mods/kit/icons/refresh-cw.svg", "mods/kit/icons/rotate-cw.svg"]);
    click(byKey(root, "rail-menu-check"));
    click(byKey(root, "rail-menu-restart"));
    expect(runs).toEqual([
      ["app.check_updates", {}],
      ["app.restart", {}],
    ]);
    expect(closed).toEqual(["o1", "o1"]);
  });

  test("with an update waiting it offers to restart into it", () => {
    herdr.updates = () => ({ app: { version: "0.1.18", ready: "0.1.19", updates: true }, core: { ready: null } });
    click(byKey(draw(menu()), "rail-menu-update"));
    expect(runs).toEqual([["app.update", {}]]);
  });

  test("the arrows move the selection and Enter runs it", () => {
    const view = menu();
    const press = (key: string) => (calls(draw(view), "on_key_down")[0] as (event: unknown, cx: unknown) => void)({ key }, makeCx());
    press("up");
    press("enter");
    expect(runs).toEqual([["app.restart", {}]]);
  });

  test("the popup copy waits for no command", async () => {
    menu();
    await flush();
    expect(commands).toEqual([]);
  });
});

describe("the usage tile", () => {
  const limit = (percent: number) => ({ id: "week", hours: 168, name: null, scope: null, percent, resetsAt: null });
  const reading = (percent: number) => ({ claude: { plan: "max", limits: [limit(8)], readAt: Date.now(), problem: null }, codex: { plan: "plus", limits: [limit(percent)], readAt: Date.now(), problem: null } });
  let place = "rail";
  let state: unknown;
  let overlays: Record<string, unknown>[];
  const keysOf = () => walk(draw(start())).map((node) => node.key);

  beforeEach(() => {
    place = "rail";
    state = reading(12);
    overlays = [];
    herdr.layoutOptions = () => ({ usage_limits: place });
    herdr.shared = (key: string) => (key === "usage.state" ? state : undefined);
    herdr.openOverlay = (spec: Record<string, unknown>) => overlays.push(spec);
  });

  test("sits right above Settings and opens the limits", () => {
    const root = draw(start());
    const tiles = walk(root).map((node) => node.key).filter((key) => key?.startsWith("rail-"));
    expect(tiles.slice(-2)).toEqual(["rail-usage", "rail-settings"]);
    expect(calls(byKey(root, "rail-usage"), "tooltip")).toEqual(["Claude 8% · Codex 12%"]);
    click(byKey(root, "rail-usage"));
    expect(overlays).toEqual([{ mod: "usage", kind: "popup", width: 300, height: 192, props: { role: "limits" } }]);
  });

  test("shows only when chosen and when there is something to show", () => {
    place = "agents";
    expect(keysOf()).not.toContain("rail-usage");
    place = "rail";
    state = undefined;
    expect(keysOf()).not.toContain("rail-usage");
  });

  test("its dot comes at 75% and turns at 90%", () => {
    const dots = () => walk(byKey(draw(start()), "rail-usage")).flatMap((node) => calls(node, "bg"));
    expect(dots()).toEqual([]);
    state = reading(75);
    expect(dots()).toEqual(["t.working"]);
    state = reading(90);
    expect(dots()).toEqual(["t.blocked"]);
  });
});
