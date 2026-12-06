import { beforeEach, describe, expect, test } from "bun:test";
import { byKey, click, find, flush, herdr, makeCx, type Node, svgs, texts } from "./app-mocks";

const { default: Ports } = await import("../mods/ports/main.js");

const LSOF = ["p4312", "cnode", "f20", "n127.0.0.1:5173", "f21", "n[::1]:5173", "p616", "cControlCenter", "f9", "n*:7000", ""].join("\n");
const PS = ["  701     1 12:00 Sat Dec  5 12:30:00 2026", " 4312   701 05:00 Sat Dec  5 12:37:00 2026", "  616     1 02:25:45 Sat Dec  5 10:19:52 2026", " 7108     1 05:00 Sat Dec  5 12:37:00 2026", " 7110  7108 04:59 Sat Dec  5 12:37:01 2026", ""].join("\n");
const NGINX = ["p7108", "cnginx", "f5", "d0xd41b", "n*:80", "f7", "d0x8797", "n*:443", "p7110", "cnginx", "f5", "d0xd41b", "n*:80", "f7", "d0x8797", "n*:443", ""].join("\n");
const CWDS = ["p4312", "fcwd", "n/Users/me/code/web", "p616", "fcwd", "n/", ""].join("\n");
const COMMANDS = " 4312 node vite --port 5173\n  616 /System/ControlCenter\n";
const STARTED = "Sat Dec  5 12:37:00 2026";

type Answer = { code?: number; stdout?: string; stderr?: string };

let ran: string[][] = [];
let runs: [string, unknown][] = [];
let shown = true;
let visible = true;
let checking = false;
let alive = true;
let survives = false;
let listing: () => Answer = () => ({ stdout: LSOF });

const panel = () => ({
  id: "root",
  type: "row",
  children: [{ id: "panel", type: "column", hidden: !shown, children: [{ id: "panel-body", type: "stack", active: "ports", children: [{ id: "files", type: "block" }, { id: "ports", type: "block" }] }] }],
});

function answer(command: string, args: string[]): Answer {
  const line = [command, ...args].join(" ");
  if (line.startsWith("lsof -nP")) return listing();
  if (line.startsWith("ps -axo")) return { stdout: PS };
  if (line.startsWith("lsof -a -p")) return { code: 1, stdout: CWDS };
  if (line.startsWith("ps -o pid=,args=")) return { stdout: COMMANDS };
  if (line.startsWith("ps -o lstart=")) return alive ? { stdout: `${STARTED}  \n` } : { code: 1 };
  if (command === "kill") {
    if (!survives || args[0] === "-KILL") alive = false;
    return { code: 0 };
  }
  return { code: 1 };
}

beforeEach(() => {
  ran = [];
  runs = [];
  shown = true;
  visible = true;
  checking = false;
  alive = true;
  survives = false;
  listing = () => ({ stdout: LSOF });
  Object.assign(herdr, {
    theme: () => new Proxy({}, { get: (_x, p) => (typeof p === "string" ? `t.${p}` : undefined) }),
    checking: () => checking,
    layout: () => panel(),
    window: () => ({ visible }),
    home: () => "/Users/me",
    terminals: () => [{ address: "t1", pid: 701, state: "live", parent: null }],
    panes: () => [{ pane: "p1", terminal: "t1", tab: "tab-1", name: null, title: "pnpm dev", program: { key: "shell", name: "zsh" } }],
    spaces: () => [{ id: "s1", name: "web", tabs: [{ id: "tab-1", name: "1", named: false }] }],
    run: (name: string, args: unknown) => runs.push([name, args]),
    exec: async (command: string, args: string[]) => {
      ran.push([command, ...args]);
      const result = answer(command, args);
      return { code: result.code ?? 0, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
    },
  });
});

async function mount() {
  const cx = makeCx();
  const view = new Ports();
  view.init({}, cx);
  view.render(cx);
  await flush();
  return { view, cx, root: () => view.render(cx) as Node };
}

const row = (root: Node, pid: number) => byKey(root, `ports-row-${pid}`);
const stopButton = (root: Node, pid: number) => byKey(root, `ports-stop-${pid}`);
const lsofRuns = () => ran.filter(([command, flag]) => command === "lsof" && flag === "-nP").length;

describe("the header", () => {
  test("is the pane header: the radio icon, Ports, its count as a chip, this computer, refresh and close", async () => {
    const { cx, root } = await mount();
    const head = byKey(root(), "ports-head");
    expect(svgs(head)).toEqual(["mods/kit/icons/radio.svg", "mods/kit/icons/refresh-cw.svg", "mods/kit/icons/x.svg"]);
    click(byKey(root(), "ports-close"), cx);
    expect(runs).toContainEqual(["layout.hide", { id: "panel" }]);
  });
});

describe("the list", () => {
  test("shows each listener's ports, program, age, pane and folder, the ones in panes first", async () => {
    const { root } = await mount();
    const view = root();
    expect(texts(byKey(view, "ports-head"))).toEqual(["Ports", "2 listening", "This computer"]);
    expect(texts(row(view, 4312)).slice(0, 5)).toEqual([":5173", "node", expect.stringMatching(/^(\d+m|\d+h|now)$/), "web › pnpm dev", "~/code/web"]);
    expect(texts(row(view, 616)).slice(0, 4)).toEqual([":7000", "ControlCenter", expect.any(String), "No pane runs it"]);
    const list = byKey(view, "ports-list");
    expect(list.kids.map((kid) => kid.key)).toEqual(["ports-row-4312", "ports-row-616"]);
  });

  test("a master and its worker holding the same sockets are one row, and Stop goes to the master", async () => {
    listing = () => ({ stdout: NGINX });
    const { root, cx } = await mount();
    const list = byKey(root(), "ports-list");
    expect(list.kids.map((kid) => kid.key)).toEqual(["ports-row-7108"]);
    expect(texts(row(root(), 7108)).slice(0, 2)).toEqual([":80  :443", "nginx"]);
    click(stopButton(root(), 7108), cx);
    click(stopButton(root(), 7108), cx);
    await flush(16);
    expect(ran.filter(([command]) => command === "kill")).toEqual([["kill", "-TERM", "7108"]]);
  });

  test("a Claude in a pane reads as Herdr's name for it, not its version", async () => {
    listing = () => ({ stdout: ["p4312", "c2.1.337", "f20", "d0xaaaa", "n127.0.0.1:41234", ""].join("\n") });
    herdr.terminals = () => [{ address: "t1", pid: 701, state: "live", parent: null, program: { key: "claude", name: "Claude Code", shell: false } }];
    const { root } = await mount();
    expect(texts(row(root(), 4312)).slice(0, 2)).toEqual([":41234", "Claude Code"]);
  });

  test("a row with a pane focuses that pane on a click; one without has no click", async () => {
    const { root, cx } = await mount();
    click(row(root(), 4312), cx);
    expect(runs).toEqual([["pane.focus", { pane: "p1" }]]);
    expect(row(root(), 616).handlers.click).toBeUndefined();
  });

  test("nothing listening shows an empty state, and lsof failing says so", async () => {
    listing = () => ({ code: 1, stdout: "" });
    let { root } = await mount();
    expect(texts(root())).toContain("Nothing listens");
    listing = () => ({ code: 1, stderr: "lsof: no permission" });
    ({ root } = await mount());
    expect(texts(root())).toContain("Couldn't read the ports");
    expect(texts(root())).toContain("lsof: no permission");
  });

  test("Refresh reads the ports again", async () => {
    const { root, cx } = await mount();
    const before = lsofRuns();
    click(byKey(root(), "ports-refresh"), cx);
    await flush();
    expect(lsofRuns()).toBe(before + 1);
    expect(svgs(byKey(root(), "ports-refresh"))).toEqual(["mods/kit/icons/refresh-cw.svg"]);
  });
});

describe("polling", () => {
  test("with the panel closed it runs nothing, on its timer or when drawn", async () => {
    shown = false;
    const { cx } = await mount();
    for (const tick of cx.ticks) tick(cx);
    await flush();
    expect(ran).toEqual([]);
  });

  test("it reads once when the panel opens, then on each tick while shown", async () => {
    shown = false;
    const { cx, root } = await mount();
    shown = true;
    root();
    await flush();
    expect(lsofRuns()).toBe(1);
    root();
    await flush();
    expect(lsofRuns()).toBe(1);
    cx.ticks[0](cx);
    await flush();
    expect(lsofRuns()).toBe(2);
  });

  test("with the window out of sight a tick runs nothing", async () => {
    const { cx } = await mount();
    const before = ran.length;
    visible = false;
    cx.ticks[0](cx);
    await flush();
    expect(ran.length).toBe(before);
  });

  test("a check starts no timer and reads nothing", async () => {
    checking = true;
    const { cx } = await mount();
    expect(cx.ticks).toHaveLength(0);
    expect(ran).toEqual([]);
  });
});

describe("Stop", () => {
  test("the first click arms it and says what will happen, the second sends SIGTERM after checking the start", async () => {
    const { root, cx } = await mount();
    expect(texts(stopButton(root(), 4312))).toEqual(["Stop"]);
    click(stopButton(root(), 4312), cx);
    expect(ran.some(([command]) => command === "kill")).toBe(false);
    expect(texts(stopButton(root(), 4312))).toEqual(["Send SIGTERM"]);
    expect(texts(row(root(), 4312))).toContain("Click again to send SIGTERM to node, pid 4312");
    click(stopButton(root(), 4312), cx);
    await flush(16);
    const kill = ran.findIndex(([command]) => command === "kill");
    expect(ran[kill]).toEqual(["kill", "-TERM", "4312"]);
    expect(ran[kill - 1]).toEqual(["ps", "-o", "lstart=", "-p", "4312"]);
  });

  test("the arming ends on its timer or on a press anywhere else", async () => {
    const { root, cx } = await mount();
    click(stopButton(root(), 4312), cx);
    cx.afters.at(-1)?.(cx);
    expect(texts(stopButton(root(), 4312))).toEqual(["Stop"]);
    click(stopButton(root(), 4312), cx);
    const out = stopButton(root(), 4312).handlers.down_out?.[0];
    out?.({}, cx);
    expect(texts(stopButton(root(), 4312))).toEqual(["Stop"]);
  });

  test("a timer from an earlier arming leaves a later one armed", async () => {
    const { root, cx } = await mount();
    click(stopButton(root(), 4312), cx);
    const first = cx.afters.at(-1);
    stopButton(root(), 4312).handlers.down_out?.[0]?.({}, cx);
    click(stopButton(root(), 4312), cx);
    first?.(cx);
    expect(texts(stopButton(root(), 4312))).toEqual(["Send SIGTERM"]);
  });

  test("arming one row leaves the others at rest", async () => {
    const { root, cx } = await mount();
    click(stopButton(root(), 4312), cx);
    expect(texts(stopButton(root(), 616))).toEqual(["Stop"]);
  });

  test("a process that outlives SIGTERM is offered SIGKILL the same way", async () => {
    survives = true;
    const { root, cx } = await mount();
    click(stopButton(root(), 4312), cx);
    click(stopButton(root(), 4312), cx);
    await flush(32);
    expect(texts(row(root(), 4312))).toContain("Still running after SIGTERM");
    expect(texts(stopButton(root(), 4312))).toEqual(["Force stop"]);
    click(stopButton(root(), 4312), cx);
    expect(texts(stopButton(root(), 4312))).toEqual(["Send SIGKILL"]);
    click(stopButton(root(), 4312), cx);
    await flush(32);
    expect(ran.filter(([command]) => command === "kill")).toEqual([
      ["kill", "-TERM", "4312"],
      ["kill", "-KILL", "4312"],
    ]);
  });

  test("a pid now held by another process gets nothing", async () => {
    const { root, cx } = await mount();
    alive = true;
    const original = herdr.exec;
    herdr.exec = async (command: string, args: string[]) => {
      if (command === "ps" && args[1] === "lstart=") return { code: 0, stdout: "Sat Dec  5 12:41:00 2026\n", stderr: "" };
      return (original as (c: string, a: string[]) => Promise<unknown>)(command, args);
    };
    click(stopButton(root(), 4312), cx);
    click(stopButton(root(), 4312), cx);
    await flush(16);
    expect(ran.some(([command]) => command === "kill")).toBe(false);
    expect(texts(row(root(), 4312))).toContain("It changed since the list was read, so nothing was sent");
  });

  test("the stop button sits in the row and keeps its click from the row", async () => {
    const { root, cx } = await mount();
    const stop = stopButton(root(), 4312);
    expect(find(row(root(), 4312), (node) => node.key === "ports-stop-4312")).toBeDefined();
    click(stop, cx);
    expect(cx.stopped).toBeGreaterThan(0);
    expect(runs).toEqual([]);
  });
});
