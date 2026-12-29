import { beforeEach, describe, expect, test } from "bun:test";
import { byKey, calls, click, find, flush, herdr, makeCx, type Node, texts } from "./app-mocks";

const { default: GoTo } = await import("../mods/go-to/main.js");

type Row = Record<string, any>;
let agents: Row[];
let terminals: Row[];
let screens: Record<string, string | null>;
let ran: [string, unknown][];
let sent: string[][];
let closed: string[];
let view: string;
let platform: string;

const SCREEN = " Do you want to proceed?\n ❯ 1. Yes\n   2. No\n";

function add(address: string, status: string, since: number, kind: string | null = "permission") {
  agents.push({ address, pane: `p-${address}`, space: "s1", space_name: "nuoh", tab: `t-${address}`, tab_name: "1", status, since, seq: 1, program: { name: "Claude Code" }, title: `job ${address}`, pane_name: null });
  terminals.push({ address, state: "live", status, turn: 1, report: { kind, msg: `approve ${address}` } });
  screens[address] = SCREEN;
}

beforeEach(() => {
  agents = [];
  terminals = [];
  screens = {};
  ran = [];
  sent = [];
  closed = [];
  view = "workspace";
  platform = "macos";
  Object.assign(herdr, {
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? `t.${prop}` : undefined) }),
    settings: () => ({ font_family: "Mono" }),
    checking: () => false,
    window: () => ({ platform }),
    props: () => ({ overlay: "o1" }),
    shared: () => undefined,
    focused: () => ({ tab: "shell" }),
    agents: () => agents,
    terminals: () => terminals,
    panes: () => [],
    machines: () => [{ name: null, layout: "ready" }, { name: "vps", layout: "ready" }, { name: "off", layout: "unavailable" }],
    spaces: () => [{ id: "s1", name: "nuoh", machine: null, tabs: [...agents.map((one) => ({ id: one.tab, name: "1" })), { id: "shell", name: "logs", named: true }] }],
    layout: () => ({ children: [{ id: "views", active: view, children: [{ id: "workspace" }, { id: "canvas" }] }] }),
    run: (name: string, args?: unknown) => ran.push([name, args]),
    closeOverlay: (id: string) => closed.push(id),
    hc: async ([command, address, key]: string[]) => {
      if (command === "read") return screens[address] == null ? { code: 1, stdout: "" } : { code: 0, stdout: screens[address] };
      sent.push([command, address, key]);
      return { code: 0, stdout: "" };
    },
  });
});

async function open() {
  const cx = makeCx();
  const mod = new GoTo() as Record<string, any>;
  mod.init({}, cx);
  await flush();
  const draw = (): Node => mod.render(cx);
  const press = async (key: string, modifiers: Row = {}) => {
    (calls(draw(), "on_key_down")[0] as (event: unknown, cx: unknown) => void)({ key, modifiers }, cx);
    await flush();
  };
  const enter = async (event: Row = {}) => {
    mod.input.handlers.submit(event, cx);
    await flush();
  };
  const type = async (text: string) => {
    mod.input.set_value(text);
    mod.input.emit("change", cx);
    await flush();
  };
  const has = (key: string) => find(draw(), (node) => node.key === key) != null;
  return { mod, cx, draw, press, enter, type, has, preview: () => texts(byKey(draw(), "go-to-preview")) };
}

describe("Go to", () => {
  test("opens on the longest wait with what it asks and the end of its screen", async () => {
    add("new", "blocked", 90);
    add("old", "blocked", 10);
    const { mod, preview } = await open();
    expect(mod.key).toBe("agent old");
    expect(preview()).toEqual(["Approve old", " Do you want to proceed?", " ❯ 1. Yes", "   2. No"]);
  });

  test("Enter goes to the agent and answers nothing, from another view through the Workspace", async () => {
    add("a", "blocked", 1);
    view = "canvas";
    const { enter } = await open();
    await enter();
    expect(closed).toEqual(["o1"]);
    expect(ran).toEqual([["layout.select", { stack: "views", child: "workspace" }], ["pane.focus", { pane: "p-a" }]]);
    expect(sent).toEqual([]);
  });

  test("Escape closes and answers nothing", async () => {
    add("a", "blocked", 1);
    const { press } = await open();
    await press("escape");
    expect([closed, sent, ran]).toEqual([["o1"], [], []]);
  });

  test("Cmd Enter and Approve answer, move on to the next, and close after the last", async () => {
    add("a", "blocked", 1);
    add("b", "blocked", 2);
    const { mod, cx, draw, enter } = await open();
    await enter({ secondary: true });
    expect(sent).toEqual([["keys", "a", "enter"]]);
    expect(mod.key).toBe("agent b");
    expect(closed).toEqual([]);
    click(byKey(draw(), "go-to-answer-enter"), cx);
    await flush();
    expect(sent[1]).toEqual(["keys", "b", "enter"]);
    expect(closed).toEqual(["o1"]);
  });

  test("an answered agent can't be answered again while it still says it waits", async () => {
    add("a", "blocked", 1);
    add("b", "blocked", 2);
    const { cx, enter, press } = await open();
    await enter({ secondary: true });
    await press("up");
    await enter({ secondary: true });
    expect(sent).toHaveLength(1);
    terminals[0].report = { kind: "permission", msg: "approve another" };
    for (const tick of cx.ticks) tick(cx);
    await flush();
    await enter({ secondary: true });
    expect(sent).toHaveLength(2);
  });

  test("Cmd . and the button send Escape", async () => {
    add("a", "blocked", 1);
    const { press } = await open();
    await press(".", { platform: true });
    expect(sent).toEqual([["keys", "a", "esc"]]);
  });

  test("the buttons name the keys that press them, on each system", async () => {
    add("a", "blocked", 1);
    const { draw, press } = await open();
    expect(texts(byKey(draw(), "go-to-answer-enter"))).toEqual(["Approve", "⌘↵"]);
    expect(texts(byKey(draw(), "go-to-answer-esc"))).toEqual(["Interrupt", "⌘."]);
    platform = "linux";
    expect(texts(byKey(draw(), "go-to-answer-enter"))).toEqual(["Approve", "Ctrl+↵"]);
    await press(".", { control: true });
    expect(sent).toEqual([["keys", "a", "esc"]]);
  });

  test("a question with options has no Approve, and Cmd Enter sends nothing", async () => {
    add("a", "blocked", 1, "question");
    const { has, enter } = await open();
    expect([has("go-to-answer-esc"), has("go-to-answer-enter")]).toEqual([true, false]);
    await enter({ secondary: true });
    expect([sent, ran, closed]).toEqual([[], [], []]);
  });

  test("a screen that can't be read has no answers, and one that works has none either", async () => {
    add("a", "blocked", 1);
    screens.a = null;
    const first = await open();
    expect(first.preview()).toEqual(["Approve a", "Can't read its screen"]);
    expect(first.has("go-to-answer-esc")).toBe(false);
    agents = [];
    terminals = [];
    add("w", "working", 1);
    expect((await open()).has("go-to-answer-esc")).toBe(false);
  });

  test("a screen that changed since the preview gets no key, and shows again with a note", async () => {
    add("a", "blocked", 1);
    const { draw, enter, preview } = await open();
    screens.a = " Do you want to delete it?\n ❯ 1. Yes\n";
    await enter({ secondary: true });
    expect(sent).toEqual([]);
    expect(texts(draw())).toContain("It changed: read it again before you answer");
    expect(preview()).toEqual(["Approve a", " Do you want to delete it?", " ❯ 1. Yes"]);
  });

  test("a late screen never shows under another agent", async () => {
    add("a", "blocked", 1);
    add("b", "blocked", 2);
    screens.b = " Other\n";
    const waits: Record<string, (value: unknown) => void> = {};
    herdr.hc = (([, address]: string[]) => new Promise((resolve) => (waits[address] = resolve))) as never;
    const { press, preview } = await open();
    await press("down");
    waits.b({ code: 0, stdout: " Other\n" });
    await flush();
    waits.a({ code: 0, stdout: SCREEN });
    await flush();
    expect(preview()).toEqual(["Approve b", " Other"]);
  });

  test("a new request from the selected agent is read again", async () => {
    add("a", "blocked", 1);
    const { cx, preview } = await open();
    terminals[0].report = { kind: "permission", msg: "approve another" };
    screens.a = " Another\n";
    for (const tick of cx.ticks) tick(cx);
    await flush();
    expect(preview()).toEqual(["Approve another", " Another"]);
  });

  test("tabs, new tab, new space and a machine's space still work", async () => {
    const pick = async (text: string) => {
      ran = [];
      const { type, enter } = await open();
      await type(text);
      await enter();
      return ran;
    };
    expect(await pick("logs")).toEqual([["tab.select", { id: "shell" }]]);
    expect(await pick("new tab")).toEqual([["places.tab", undefined]]);
    expect(await pick("new space")).toEqual([["mod.open", { name: "places" }]]);
    expect(await pick("space on vps")).toEqual([["space.new", { machine: "vps" }]]);
    expect(await pick("space on off")).toEqual([]);
  });

  test("Ctrl D closes the selected tab, and does nothing on a row without one", async () => {
    const { press, type } = await open();
    await type("new tab");
    await press("d", { control: true });
    expect(ran).toEqual([]);
    await type("logs");
    await press("d", { control: true });
    expect(ran).toEqual([["tab.close", { id: "shell" }]]);
  });

  test("Enter on Idle unfolds it, and nothing matching says so", async () => {
    add("i", "idle", 1);
    const { mod, draw, type, enter } = await open();
    mod.key = "head idle";
    await enter();
    expect(closed).toEqual([]);
    expect(texts(draw())).toContain("job i");
    await type("zzz");
    expect(texts(draw())).toContain("Nothing matches");
    await enter();
    expect(ran).toEqual([]);
  });

  test("a helper without a pane opens in a peek", async () => {
    add("w", "working", 1);
    terminals.push({ address: "h", state: "live", status: "blocked", parent: "w", status_ms: 1, title: "helper", program: { name: "Codex" }, report: {} });
    screens.h = SCREEN;
    const { enter } = await open();
    await enter();
    expect(ran).toEqual([["terminal.peek", { terminal: "h" }]]);
  });

  test("a check draws it without reading anything", () => {
    let reads = 0;
    Object.assign(herdr, { checking: () => true, props: () => null, agents: () => [], terminals: () => [], spaces: () => [], machines: () => [], focused: () => null, layout: () => null, hc: async () => (reads++, null) });
    const cx = makeCx();
    const mod = new GoTo() as Record<string, any>;
    mod.init(null, cx);
    expect(byKey(mod.render(cx), "go-to")).toBeDefined();
    expect([reads, cx.ticks.length]).toEqual([0, 0]);
  });
});
