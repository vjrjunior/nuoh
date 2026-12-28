import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { byKey, click, flush, herdr, makeCx, type Node, own, svgs, texts, walk } from "./app-mocks";

const { default: AgentList } = await import("../mods/agent-list/main.js");

type Agent = Record<string, unknown> & { address: string };

const store = new Map<string, string>();
const fakeStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
};
const hadStorage = "localStorage" in globalThis;
const previous = (globalThis as Record<string, unknown>).localStorage;
(globalThis as Record<string, unknown>).localStorage = fakeStorage;
afterAll(() => {
  if (hadStorage) (globalThis as Record<string, unknown>).localStorage = previous;
  else delete (globalThis as Record<string, unknown>).localStorage;
});

const claude = { key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: true, tile: "t.tile", shell: false, agent: true };
const agent = (address: string, status: string, over: Partial<Agent> = {}): Agent => ({
  address,
  pane: `p-${address}`,
  space: "s1",
  space_name: "web-shop",
  tab: `tab-${address}`,
  status,
  program: claude,
  title: "✳ lane status panel",
  pane_name: null,
  seq: 1,
  pinned: false,
  focused: false,
  ...over,
});

const app = {
  agents: [] as Agent[],
  terminals: [] as Record<string, unknown>[],
  shared: {} as Record<string, unknown>,
  runs: [] as [string, unknown][],
  overlays: [] as Record<string, any>[],
  closed: [] as unknown[],
  order: [] as string[][],
  props: null as Record<string, unknown> | null,
  sidebar: 268,
  timers: [] as number[],
  ticks: new Map<number, (cx: unknown) => void>(),
};

beforeEach(() => {
  store.clear();
  store.set("idle.open", "true");
  Object.assign(app, { agents: [], terminals: [], shared: {}, runs: [], overlays: [], closed: [], order: [], props: null, sidebar: 268, timers: [], ticks: new Map() });
  Object.assign(herdr, {
    theme: () => new Proxy({}, { get: (_x, p) => (typeof p === "string" ? `t.${p}` : undefined) }),
    agents: () => app.agents,
    terminals: () => app.terminals,
    spaces: () => [{ id: "s1", name: "web-shop", tabs: [{ id: "tab-a", name: "1", named: false }] }],
    shared: (key: string) => app.shared[key],
    setShared: (key: string, value: unknown) => {
      app.shared[key] = value;
      return null;
    },
    run: (name: string, args: unknown) => {
      app.runs.push([name, args]);
      return null;
    },
    openOverlay: (spec: Record<string, any>) => {
      app.overlays.push(spec);
      return "overlay";
    },
    closeOverlay: (id: unknown) => {
      app.closed.push(id);
      return null;
    },
    setAgentOrder: (list: string[]) => {
      app.order.push(list);
      return null;
    },
    props: () => app.props,
    layout: () => ({ id: "root", children: [{ id: "sidebar", size: { px: app.sidebar } }] }),
    layoutOptions: () => ({}),
    focused: () => null,
    checking: () => false,
    window: () => ({ visible: true }),
  });
});

const cx = makeCx({
  timer: {
    every: (ms: number, work: (cx: unknown) => void) => {
      app.timers.push(ms);
      app.ticks.set(ms, work);
    },
  },
});

function start(given: Record<string, unknown> = {}) {
  const view = new AgentList();
  view.init(given, cx);
  return view;
}

const draw = (view: InstanceType<typeof AgentList>) => view.render() as Node;
const all = (node: Node, name: string) => walk(node).flatMap((n) => own(n, name));
const rowKeys = (root: Node) => byKey(root, "ag-list").kids.filter((n) => n.key?.startsWith("ag-") || n.key?.startsWith("sub-")).map((n) => n.key);

describe("the header", () => {
  test("names the card with the bot icon and counts the agents", () => {
    app.agents = [agent("a", "working"), agent("b", "idle")];
    const head = byKey(draw(start()), "agents-head");
    expect(own(head, "h")).toEqual([[40]]);
    expect(texts(head)).toEqual(["Agents", "2"]);
    expect(svgs(head)).toEqual(["mods/kit/icons/bot.svg", "mods/kit/icons/list-filter.svg"]);
  });

  test("says how many need the person in a red chip, and nothing when none does", () => {
    app.agents = [agent("a", "blocked"), agent("b", "blocked"), agent("c", "working")];
    const head = byKey(draw(start()), "agents-head");
    expect(texts(head)).toContain("2 needs you");
    expect(all(head, "bg")).toContainEqual(["t.blocked1F"]);
    app.agents = [agent("c", "working")];
    expect(texts(byKey(draw(start()), "agents-head"))).not.toContain("0 needs you");
  });

  test("its sort button opens the mod's own popup", () => {
    const view = start();
    click(byKey(draw(view), "ag-sort"), cx);
    expect(app.overlays).toEqual([{ mod: "agent-list", kind: "popup", width: 200, height: 102, props: { sortMenu: true } }]);
  });

  test("the list paints no fill of its own: the card does", () => {
    app.agents = [agent("a", "working")];
    const root = draw(start());
    expect(own(root, "bg")).toEqual([]);
    expect(own(byKey(root, "ag-list"), "bg")).toEqual([]);
  });
});

describe("a row", () => {
  test("is 54 px with the space's avatar, the program's badge, the space's name, a chip and the agent's title", () => {
    app.shared["space.colors"] = { s1: "ansi3" };
    app.agents = [agent("a", "blocked")];
    const row = byKey(draw(start()), "ag-a");
    expect(own(row, "h")).toEqual([[54]]);
    expect(texts(row)).toEqual(["W", "web-shop", "Needs you", "now", "lane status panel"]);
    expect(all(row, "bg")).toContainEqual(["#e3814f"]);
    expect(all(row, "bg")).toContainEqual(["t.canvas"]);
    expect(svgs(row)).toEqual(["icons/claude.svg"]);
    expect(all(row, "text_color")).toContainEqual(["t.unknown"]);
  });

  test("shows Working and Done chips, and none when idle", () => {
    app.agents = [agent("w", "working"), agent("d", "done"), agent("i", "idle")];
    const root = draw(start());
    expect(texts(byKey(root, "ag-w"))).toContain("Working");
    expect(texts(byKey(root, "ag-d"))).toContain("Done");
    expect(texts(byKey(root, "ag-i"))).toEqual(["W", "web-shop", "now", "lane status panel"]);
  });

  test("the focused agent's row sits on the design system's lighter fill", () => {
    app.agents = [agent("a", "working", { focused: true }), agent("b", "working")];
    const root = draw(start());
    expect(own(byKey(root, "ag-a"), "bg")).toEqual([["t.foreground0F"]]);
    expect(own(byKey(root, "ag-b"), "bg")).toEqual([]);
  });

  test("an agent on another machine names it after the space", () => {
    app.agents = [agent("vps/t7", "working")];
    expect(texts(byKey(draw(start()), "ag-vps/t7"))).toEqual(["W", "web-shop", "vps", "Working", "now", "lane status panel"]);
  });

  test("a program without an icon gets no badge", () => {
    app.agents = [agent("a", "working", { program: { ...claude, icon: null } })];
    const row = byKey(draw(start()), "ag-a");
    expect(svgs(row)).toEqual([]);
    expect(all(row, "bg")).not.toContainEqual(["t.canvas"]);
  });

  test("a click focuses the agent's pane", () => {
    app.agents = [agent("a", "working")];
    click(byKey(draw(start()), "ag-a"), cx);
    expect(app.runs).toEqual([["pane.focus", { pane: "p-a" }]]);
  });

  test("hovered, the time gives way to the pin button, which pins without focusing", () => {
    app.agents = [agent("a", "working")];
    const view = start();
    byKey(draw(view), "ag-a").handlers.hover?.[0]?.(true, cx);
    const row = byKey(draw(view), "ag-a");
    expect(texts(row)).not.toContain("now");
    const pin = byKey(row, "pin-a");
    expect(svgs(pin)).toEqual(["mods/kit/icons/pin.svg"]);
    click(pin, cx);
    expect(app.runs).toEqual([["terminal.pin", { terminal: "a", pinned: true }]]);
    expect(texts(byKey(draw(view), "ag-a"))).toContain("now");
  });

  test("a pinned row says so with a pin, and its hover button unpins", () => {
    app.agents = [agent("a", "working", { pinned: true })];
    const view = start();
    expect(svgs(byKey(draw(view), "ag-a"))).toContain("mods/kit/icons/pin.svg");
    view.hovered = "a";
    const pin = byKey(draw(view), "pin-a");
    expect(svgs(pin)).toEqual(["mods/kit/icons/pin-off.svg"]);
    click(pin, cx);
    expect(app.runs).toEqual([["terminal.pin", { terminal: "a", pinned: false }]]);
  });

  test("the time is how long it has been in this state, kept across starts", () => {
    const minute = 60_000;
    store.set("changed", JSON.stringify({ a: { s: "working", at: Date.now() - 5 * minute } }));
    app.agents = [agent("a", "working")];
    expect(texts(byKey(draw(start()), "ag-a"))).toContain("5m");
    app.agents = [agent("a", "blocked")];
    const view = start();
    expect(texts(byKey(draw(view), "ag-a"))).toContain("now");
    expect(JSON.parse(store.get("changed") ?? "{}").a.s).toBe("blocked");
  });
});

describe("the list", () => {
  test("publishes its order for agent.next, pinned first, by priority", () => {
    app.agents = [agent("idle", "idle"), agent("blocked", "blocked"), agent("pinned", "working", { pinned: true })];
    const root = draw(start());
    expect(rowKeys(root)).toEqual(["ag-pinned", "ag-blocked", "ag-idle"]);
    expect(app.order.at(-1)).toEqual(["pinned", "blocked", "idle"]);
  });

  test("grouped by space keeps the app's order", () => {
    app.shared["agents.sort"] = "grouped";
    app.agents = [agent("idle", "idle"), agent("blocked", "blocked")];
    draw(start());
    expect(app.order.at(-1)).toEqual(["idle", "blocked"]);
  });

  test("sub-agents hang under their parent, a click peeks at one without a pane, and the chevron folds them", () => {
    app.agents = [agent("a", "working")];
    app.terminals = [{ address: "k", parent: "a", status: "working", state: "live", name: "helper", program: claude }];
    const view = start();
    const root = draw(view);
    expect(rowKeys(root)).toEqual(["ag-a", "sub-k"]);
    expect(own(byKey(root, "sub-k"), "h")).toEqual([[26]]);
    click(byKey(root, "sub-k"), cx);
    expect(app.runs).toEqual([["terminal.peek", { terminal: "k" }]]);
    click(byKey(root, "fold-a"), cx);
    const folded = draw(view);
    expect(rowKeys(folded)).toEqual(["ag-a"]);
    expect(texts(byKey(folded, "fold-a"))).toEqual(["1"]);
    expect(own(byKey(folded, "fold-a"), "text_color")).toEqual([["t.working"]]);
  });

  test("a kept sub-agent's row focuses its pane", () => {
    app.agents = [agent("a", "working"), agent("k", "idle")];
    app.terminals = [{ address: "k", parent: "a", status: "idle", state: "live", program: claude }];
    const root = draw(start());
    expect(rowKeys(root)).toEqual(["ag-a", "sub-k"]);
    click(byKey(root, "sub-k"), cx);
    expect(app.runs).toEqual([["pane.focus", { terminal: "k" }]]);
  });

  test("with no agents says so", () => {
    expect(texts(draw(start()))).toContain("No agent status yet. Agents show up here when they report their status.");
  });

  test("redraws every 30 seconds so the times move, and looks at quiet screens every minute", () => {
    start();
    expect(app.timers).toEqual([30000, 60000]);
  });
});

describe("the folded sidebar", () => {
  test("shows only the avatars, centered, with a status dot on the ones that aren't idle", () => {
    app.sidebar = 44;
    app.agents = [agent("a", "blocked", { focused: true }), agent("b", "idle")];
    const root = draw(start());
    expect(() => byKey(root, "agents-head")).toThrow("no element agents-head");
    expect(rowKeys(root)).toEqual(["ag-a", "ag-b"]);
    const a = byKey(root, "ag-a");
    expect(own(a, "justify_center")).toEqual([[]]);
    expect(own(a, "bg")).toEqual([["t.selected"]]);
    expect(own(a, "tooltip")).toEqual([["web-shop · lane status panel"]]);
    expect(all(a, "bg")).toContainEqual(["t.blocked"]);
    expect(all(a, "border_color")).toEqual([["t.surface"]]);
    expect(all(byKey(root, "ag-b"), "border_color")).toEqual([]);
    click(a, cx);
    expect(app.runs).toEqual([["pane.focus", { pane: "p-a" }]]);
    expect(app.order.at(-1)).toEqual(["a", "b"]);
  });
});

describe("the sort popup", () => {
  test("offers both orders with a check on the current one, saves the choice and closes", () => {
    app.props = { sortMenu: true, overlay: "o1" };
    const view = start({ sortMenu: true });
    const root = draw(view);
    expect(texts(root)).toEqual(["Sort agents", "Priority", "Grouped by space"]);
    expect(svgs(byKey(root, "sort-priority"))).toContain("mods/kit/icons/check.svg");
    expect(svgs(byKey(root, "sort-grouped"))).not.toContain("mods/kit/icons/check.svg");
    click(byKey(root, "sort-grouped"), cx);
    expect(app.shared["agents.sort"]).toBe("grouped");
    expect(app.closed).toEqual(["o1"]);
    expect(app.timers).toEqual([]);
  });

  test("is chosen from the props even when init only gets part of them", () => {
    app.props = { sortMenu: true, overlay: "o1" };
    expect(walk(draw(start({}))).some((n) => n.key === "sort-menu")).toBe(true);
  });
});

describe("what an agent is doing", () => {
  afterEach(() => setSystemTime());
  const timeOf = (row: Node, text: string) => own(walk(row).find((node) => node.texts.includes(text)) as Node, "text_color");
  const working = (msg: string | null) => {
    app.agents = [agent("a", "working")];
    app.terminals = [{ address: "a", state: "live", report: { app: "claude-code", state: "working", ...(msg ? { msg } : {}) } }];
  };

  test("a working agent's second line is its step, cut to one line, in place of its title", () => {
    working("Running   the view tests\nagain");
    const row = byKey(draw(start()), "ag-a");
    expect(texts(row)).toEqual(["W", "web-shop", "Working", "now", "Running the view tests again"]);
  });

  test("without a step, or once it stops working, the row shows its title again", () => {
    working(null);
    expect(texts(byKey(draw(start()), "ag-a")).at(-1)).toBe("lane status panel");
    app.agents = [agent("a", "idle")];
    app.terminals = [{ address: "a", state: "live", report: { app: "claude-code", state: "idle", msg: "Old step" } }];
    expect(texts(byKey(draw(start()), "ag-a")).at(-1)).toBe("lane status panel");
  });

  test("the time counts from the step's last change: muted while fresh, dim after 3 minutes, blocked after 15", () => {
    setSystemTime(new Date(1_000_000));
    working("Reading files");
    const view = start();
    expect(timeOf(byKey(draw(view), "ag-a"), "now")).toEqual([["t.muted"]]);
    setSystemTime(new Date(1_000_000 + 3 * 60_000));
    expect(timeOf(byKey(draw(view), "ag-a"), "3m")).toEqual([["t.dim"]]);
    setSystemTime(new Date(1_000_000 + 15 * 60_000));
    expect(timeOf(byKey(draw(view), "ag-a"), "15m")).toEqual([["t.blocked"]]);
    working("Running tests");
    expect(timeOf(byKey(draw(view), "ag-a"), "now")).toEqual([["t.muted"]]);
  });

  test("the step's stamp outlives a restart of the list", () => {
    setSystemTime(new Date(1_000_000));
    working("Reading files");
    draw(start());
    setSystemTime(new Date(1_000_000 + 16 * 60_000));
    expect(timeOf(byKey(draw(start()), "ag-a"), "16m")).toEqual([["t.blocked"]]);
  });
});

describe("a stuck agent or one that waits", () => {
  afterEach(() => setSystemTime());
  const T0 = 1_000_000;
  const minute = 60_000;
  const at = (minutes: number) => setSystemTime(new Date(T0 + minutes * minute));
  const tick = async () => {
    app.ticks.get(60_000)?.(cx);
    await flush();
  };
  const timeOf = (row: Node, text: string) => own(walk(row).find((node) => node.texts.includes(text)) as Node, "text_color");
  const spinner = (tokens: string) => {
    const elapsed = Math.round((Date.now() - T0) / 1000);
    return [`✻ Cogitating… (${Math.floor(elapsed / 60)}m ${elapsed % 60}s · ↓ ${tokens} tokens · esc to interrupt)`, "─".repeat(20), "❯ ", "─".repeat(20)].join("\n");
  };
  const thinking = (tokens: () => string) => {
    app.agents = [agent("a", "working")];
    app.terminals = [{ address: "a", state: "live", report: { app: "claude-code", state: "working" } }];
    at(0);
    const view = start();
    const asked: string[] = [];
    view.readScreen = async (address: string) => {
      asked.push(address);
      return spinner(tokens());
    };
    draw(view);
    return { view, asked };
  };

  test("a working agent with no step is read once a minute after 3 quiet minutes, and a spinner whose tokens stand still turns its time blocked 15 minutes later", async () => {
    let tokens = "4.2k";
    const { view, asked } = thinking(() => tokens);
    at(2);
    await tick();
    expect(asked).toEqual([]);
    for (let m = 3; m <= 17; m++) {
      at(m);
      await tick();
    }
    expect(asked).toEqual(Array(15).fill("a"));
    expect(timeOf(byKey(draw(view), "ag-a"), "17m")).toEqual([["t.dim"]]);
    const notified = cx.notified;
    at(18);
    await tick();
    expect(cx.notified).toBe(notified + 1);
    const row = byKey(draw(view), "ag-a");
    expect(timeOf(row, "18m")).toEqual([["t.blocked"]]);
    expect(texts(row).at(-1)).toBe("lane status panel");
    tokens = "4.3k";
    at(19);
    await tick();
    expect(cx.notified).toBe(notified + 2);
    expect(timeOf(byKey(draw(view), "ag-a"), "19m")).toEqual([["t.dim"]]);
  });

  test("a spinner whose token count moves is never marked, and the list redraws for no read", async () => {
    let count = 0;
    const { view } = thinking(() => `${++count}.0k`);
    const notified = cx.notified;
    for (let m = 3; m <= 25; m++) {
      at(m);
      await tick();
    }
    expect(cx.notified).toBe(notified);
    expect(timeOf(byKey(draw(view), "ag-a"), "25m")).toEqual([["t.dim"]]);
  });

  test("nothing is read while the window isn't shown", async () => {
    const { asked } = thinking(() => "1k");
    herdr.window = () => ({ visible: false });
    at(5);
    await tick();
    expect(asked).toEqual([]);
    herdr.window = () => ({ visible: true });
    await tick();
    expect(asked).toEqual(["a"]);
  });

  test("an agent whose live helper works isn't read, and its step's time stays dim past 15 minutes until the helper ends", async () => {
    app.agents = [agent("a", "working"), agent("b", "working")];
    const helpers = [
      { address: "ka", parent: "a", status: "working", state: "live", program: claude },
      { address: "kb", parent: "b", status: "working", state: "live", program: claude },
    ];
    app.terminals = [{ address: "a", state: "live", report: { state: "working", msg: "Waiting for review" } }, { address: "b", state: "live", report: { state: "working" } }, ...helpers];
    at(0);
    const view = start();
    const asked: string[] = [];
    view.readScreen = async (address: string) => {
      asked.push(address);
      return "same";
    };
    draw(view);
    at(16);
    await tick();
    expect(asked).toEqual([]);
    expect(timeOf(byKey(draw(view), "ag-a"), "16m")).toEqual([["t.dim"]]);
    app.terminals = app.terminals.map((terminal) => (terminal.address === "ka" ? { ...terminal, state: "finished" } : terminal));
    expect(timeOf(byKey(draw(view), "ag-a"), "16m")).toEqual([["t.blocked"]]);
  });

  test("the reader asks herdr-core for the screen alone, and a failed read gives nothing", async () => {
    const calls: string[][] = [];
    let code = 0;
    herdr.hc = async (args: string[]) => {
      calls.push(args);
      return { code, stdout: "screen", stderr: "" };
    };
    const view = start();
    expect(await view.readScreen("vps/t7")).toBe("screen");
    code = 1;
    expect(await view.readScreen("t3")).toBeNull();
    expect(calls).toEqual([
      ["read", "vps/t7", "--lines", "0"],
      ["read", "t3", "--lines", "0"],
    ]);
  });

  test("a check starts no screen reads", () => {
    herdr.checking = () => true;
    start();
    expect(app.timers).toEqual([30000]);
  });
});

describe("a Claude that stopped", () => {
  test("its second line says the limit and when it resets, or the provider error, in blocked", () => {
    const reset = new Date(2030, 0, 1, 14, 0).getTime();
    setSystemTime(new Date(2030, 0, 1, 9, 0));
    app.agents = [agent("a", "idle"), agent("b", "done"), agent("c", "working")];
    app.shared["claude.stops"] = { a: { kind: "limit", until: reset }, b: { kind: "provider", until: 0 }, c: { kind: "provider", until: 0 } };
    const root = draw(start());
    const line = (key: string) => walk(byKey(root, key)).find((node) => own(node, "truncate").length > 0 && node.texts.length > 0 && node === walk(byKey(root, key)).filter((one) => own(one, "truncate").length > 0).at(-1)) as Node;
    expect(texts(byKey(root, "ag-a")).at(-1)).toBe("Limit · resets 2pm");
    expect(own(line("ag-a"), "text_color")).toEqual([["t.blocked"]]);
    expect(texts(byKey(root, "ag-b")).at(-1)).toBe("Provider error");
    expect(texts(byKey(root, "ag-c")).at(-1)).toBe("lane status panel");
    setSystemTime();
  });
});

describe("sections by priority", () => {
  const heads = (root: Node) => byKey(root, "ag-list").kids.filter((n) => n.key?.startsWith("section-")).map((n) => texts(n));

  test("Pinned, Needs you, Done, Working and Idle, each with its count, and only the ones with agents", () => {
    app.agents = [agent("i", "idle"), agent("b", "blocked"), agent("w", "working"), agent("w2", "working"), agent("p", "idle", { pinned: true })];
    expect(heads(draw(start()))).toEqual([["PINNED", "1"], ["NEEDS YOU", "1"], ["WORKING", "2"], ["IDLE", "1"]]);
  });

  test("Idle starts folded, and opening it is remembered", () => {
    store.delete("idle.open");
    app.agents = [agent("w", "working"), agent("i", "idle")];
    const view = start();
    expect(rowKeys(draw(view))).toEqual(["ag-w"]);
    expect(app.order.at(-1)).toEqual(["w", "i"]);
    click(byKey(draw(view), "section-idle"), cx);
    expect(rowKeys(draw(view))).toEqual(["ag-w", "ag-i"]);
    expect(store.get("idle.open")).toBe("true");
    expect(rowKeys(draw(start()))).toEqual(["ag-w", "ag-i"]);
  });

  test("another section folds for this list only", () => {
    app.agents = [agent("w", "working"), agent("b", "blocked")];
    const view = start();
    click(byKey(draw(view), "section-working"), cx);
    expect(rowKeys(draw(view))).toEqual(["ag-b"]);
    expect(rowKeys(draw(start()))).toEqual(["ag-b", "ag-w"]);
  });

  test("Needs you is written in blocked", () => {
    app.agents = [agent("b", "blocked")];
    expect(all(byKey(draw(start()), "section-blocked"), "text_color")).toContainEqual(["t.blocked"]);
  });
});

describe("grouped by space", () => {
  beforeEach(() => {
    app.shared["agents.sort"] = "grouped";
    herdr.spaces = () => [
      { id: "s1", name: "web-shop", tabs: [] },
      { id: "s2", name: "api", tabs: [] },
    ];
  });

  test("one head per space with its count, and rows named by their title", () => {
    app.agents = [agent("a", "working"), agent("b", "idle", { space: "s2", space_name: "api" }), agent("c", "idle")];
    const root = draw(start());
    expect(texts(byKey(root, "group-s1"))).toEqual(["W", "web-shop", "2"]);
    expect(texts(byKey(root, "group-s2"))).toEqual(["A", "api", "1"]);
    expect(texts(byKey(root, "ag-a"))).toEqual(["W", "lane status panel", "Working", "now", "Claude Code"]);
  });

  test("a folded space keeps its count and shows its most urgent status as a dot", () => {
    app.agents = [agent("a", "blocked"), agent("c", "idle")];
    const view = start();
    click(byKey(draw(view), "group-s1"), cx);
    const root = draw(view);
    expect(rowKeys(root)).toEqual([]);
    expect(all(byKey(root, "group-s1"), "bg")).toContainEqual(["t.blocked"]);
  });
});

describe("helpers", () => {
  const helper = (status: string) => ({ address: "k", parent: "a", status, state: "live", name: "helper", program: claude });

  test("start folded when Look says so, and each agent's fold is kept across a restart", () => {
    herdr.layoutOptions = () => ({ helpers: "folded" });
    app.agents = [agent("a", "working")];
    app.terminals = [helper("working")];
    const view = start();
    expect(rowKeys(draw(view))).toEqual(["ag-a"]);
    click(byKey(draw(view), "fold-a"), cx);
    expect(rowKeys(draw(view))).toEqual(["ag-a", "sub-k"]);
    expect(JSON.parse(store.get("helpers.folded") ?? "{}").a.folded).toBe(false);
    expect(rowKeys(draw(start()))).toEqual(["ag-a", "sub-k"]);
  });

  test("a helper that needs you always shows, and its agent's chevron waits", () => {
    store.set("helpers.folded", JSON.stringify({ a: { folded: true, at: Date.now() } }));
    app.agents = [agent("a", "working")];
    app.terminals = [helper("blocked")];
    const view = start();
    const root = draw(view);
    expect(rowKeys(root)).toEqual(["ag-a", "sub-k"]);
    expect(own(byKey(root, "fold-a"), "tooltip")).toEqual([["A helper needs you"]]);
    click(byKey(root, "fold-a"), cx);
    expect(rowKeys(draw(view))).toEqual(["ag-a", "sub-k"]);
  });

  test("the helper in the focused terminal is lit", () => {
    herdr.focused = () => ({ terminal: "k" });
    app.agents = [agent("a", "working")];
    app.terminals = [helper("working")];
    expect(own(byKey(draw(start()), "sub-k"), "bg")).toEqual([["t.foreground0F"]]);
  });
});

describe("a pin", () => {
  test("shows at once while Herdr writes it, and is sent again after a restart", () => {
    app.agents = [agent("a", "working"), agent("b", "working")];
    const view = start();
    const root = draw(view);
    byKey(root, "ag-b").handlers.hover?.[0]?.(true, cx);
    click(byKey(draw(view), "pin-b"), cx);
    expect(app.runs).toEqual([["terminal.pin", { terminal: "b", pinned: true }]]);
    expect(rowKeys(draw(view))).toEqual(["ag-b", "ag-a"]);
    app.runs = [];
    start();
    expect(app.runs).toEqual([["terminal.pin", { terminal: "b", pinned: true }]]);
    app.agents = [agent("a", "working"), agent("b", "working", { pinned: true })];
    draw(start());
    expect(JSON.parse(store.get("pins.pending") ?? "{}")).toEqual({});
  });
});

describe("answering an agent that needs you", () => {
  test("hovering its row trades the chip for Interrupt and Approve, which send Esc and Enter to it", () => {
    app.agents = [agent("b", "blocked")];
    const view = start();
    byKey(draw(view), "ag-b").handlers.hover?.[0]?.(true, cx);
    const root = draw(view);
    expect(texts(byKey(root, "ag-b"))).not.toContain("Needs you");
    expect(texts(byKey(root, "answer-b-enter"))).toEqual(["Approve", "Enter"]);
    const esc = makeCx();
    click(byKey(root, "answer-b-esc"), esc);
    click(byKey(root, "answer-b-enter"), cx);
    expect(esc.stopped).toBe(1);
    expect(app.runs).toEqual([
      ["terminal.send_key", { keys: "escape", terminal: "b" }],
      ["terminal.send_key", { keys: "enter", terminal: "b" }],
    ]);
  });

  test("a working agent's row offers no answer", () => {
    app.agents = [agent("w", "working")];
    const view = start();
    byKey(draw(view), "ag-w").handlers.hover?.[0]?.(true, cx);
    expect(() => byKey(draw(view), "answer-w-esc")).toThrow("no element answer-w-esc");
  });
});

test("a row's tooltip names the space, the title and the machine", () => {
  app.agents = [agent("vps/t7", "working")];
  expect(own(byKey(draw(start()), "ag-vps/t7"), "tooltip")).toEqual([["web-shop · lane status panel · vps"]]);
});

test("an empty list says why an agent may be missing", () => {
  expect(own(byKey(draw(start()), "ag-empty"), "tooltip")).toEqual([["An agent inside tmux, or an older version of one, may not report its status."]]);
});

describe("the usage footer", () => {
  const reading = (percent: number) => ({ claude: { plan: "max", limits: [{ id: "week", hours: 168, name: null, scope: null, percent, resetsAt: Date.now() + 106 * 3_600_000 }], readAt: Date.now(), problem: null } });
  const keysOf = () => walk(draw(start())).map((node) => node.key);

  test("shows each program's most used limit under the list, and opens the limits", () => {
    app.shared["usage.state"] = reading(78);
    const root = draw(start());
    expect(root.kids.map((node) => (node as Node).key).slice(-2)).toEqual(["ag-list", "ag-usage"]);
    const row = byKey(root, "ag-usage-claude");
    expect(texts(row)).toEqual(["78%", "4d"]);
    expect(all(row, "w")).toContainEqual(["78%"]);
    expect(all(row, "bg")).toContainEqual(["t.working"]);
    click(row);
    expect(app.overlays).toEqual([{ mod: "usage", kind: "popup", width: 300, height: 120, props: { role: "limits" } }]);
  });

  test("the folded sidebar keeps the icon, with a dot only when it is tight", () => {
    app.sidebar = 76;
    app.shared["usage.state"] = reading(8);
    expect(texts(byKey(draw(start()), "ag-usage-claude"))).toEqual([]);
    expect(all(byKey(draw(start()), "ag-usage-claude"), "bg")).toEqual([]);
    app.shared["usage.state"] = reading(93);
    expect(all(byKey(draw(start()), "ag-usage-claude"), "bg")).toContainEqual(["t.blocked"]);
  });

  test("goes with nothing read, and with the option on another place", () => {
    expect(keysOf()).not.toContain("ag-usage");
    app.shared["usage.state"] = reading(8);
    for (const place of ["rail", "off"]) {
      herdr.layoutOptions = () => ({ usage_limits: place });
      expect(keysOf()).not.toContain("ag-usage");
    }
  });
});
