import { describe, expect, test } from "bun:test";
import {
  NO_PANE,
  SETTLE_TRIES,
  afterSignal,
  armedNote,
  blockShown,
  keepStops,
  ownerOf,
  paneLabel,
  paneOf,
  parseCommands,
  parseEtime,
  parseFolders,
  parseListeners,
  parseProcesses,
  portOf,
  portsText,
  scan,
  shownRows,
  signal,
  terminalsByPid,
} from "../mods/ports/logic.js";

const LSOF = ["p616", "cControlCenter", "f9", "n*:7000", "f10", "n*:7000", "f11", "n*:5000", "p4312", "cnode", "f20", "n127.0.0.1:5173", "f21", "n[::1]:5173", "f22", "n*:24678", "p900", "cpostgres", "f5", "n[::1]:5432", ""].join("\n");
const PS = [
  "    1     0 02:26:14 Sat Dec  5 10:19:23 2026    ",
  "  616     1 02:25:45 Sat Dec  5 10:19:52 2026    ",
  "  700     1 1-03:00:00 Fri Dec  4 09:00:00 2026    ",
  "  701   700    12:00 Sat Dec  5 12:30:00 2026    ",
  " 4300   701    10:00 Sat Dec  5 12:32:00 2026    ",
  " 4312  4300    05:00 Sat Dec  5 12:37:00 2026    ",
  "  900     1 3-00:00:00 Wed Dec  2 12:42:00 2026    ",
].join("\n");
const CWDS = ["p616", "fcwd", "n/", "p4312", "fcwd", "n/Users/me/code/web", "p900", "fcwd", "n/opt/homebrew/var/postgres", ""].join("\n");
const COMMANDS = ["  616 /System/Library/CoreServices/ControlCenter.app/Contents/MacOS/ControlCenter", " 4312 node /Users/me/code/web/node_modules/.bin/vite --port 5173", "  900 /opt/homebrew/bin/postgres -D /opt/homebrew/var/postgres", ""].join("\n");
const NOW = Date.UTC(2026, 11, 5, 12, 42, 0);

const terminals = [
  { address: "t1", pid: 701, state: "live", parent: null },
  { address: "t2", pid: 8000, state: "live", parent: "t1" },
  { address: "vps/t1", pid: 4300, state: "live", parent: null },
  { address: "t9", pid: 9000, state: "exited", parent: null },
];
const panes = [{ pane: "p1", terminal: "t1", tab: "tab-1", name: null, title: "pnpm dev", program: { key: "shell", name: "zsh" } }];
const spaces = [{ id: "s1", name: "web", tabs: [{ id: "tab-1", name: "1", named: false }] }];

function fakeIo(answers: Record<string, { code?: number; stdout?: string; stderr?: string } | ((args: string[]) => { code?: number; stdout?: string; stderr?: string })>) {
  const ran: string[][] = [];
  let slept = 0;
  return {
    ran,
    slept: () => slept,
    run: async (command: string, args: string[]) => {
      ran.push([command, ...args]);
      const key = Object.keys(answers).find((one) => [command, ...args].join(" ").startsWith(one));
      const answer = key ? answers[key] : { code: 1, stdout: "", stderr: "" };
      const result = typeof answer === "function" ? answer(args) : answer;
      return { code: result?.code ?? 0, stdout: result?.stdout ?? "", stderr: result?.stderr ?? "" };
    },
    sleep: async () => {
      slept += 1;
    },
  };
}

describe("reading who listens", () => {
  test("a port is the number after the last colon, in IPv4 and IPv6", () => {
    expect(portOf("*:7000")).toBe(7000);
    expect(portOf("127.0.0.1:5173")).toBe(5173);
    expect(portOf("[::1]:5432")).toBe(5432);
    expect(portOf("[::]:*")).toBeNull();
    expect(portOf("nothing")).toBeNull();
  });

  test("lsof's fields give each process its name and its ports once, lowest first", () => {
    expect(parseListeners(LSOF)).toEqual([
      { pid: 616, name: "ControlCenter", ports: [5000, 7000] },
      { pid: 4312, name: "node", ports: [5173, 24678] },
      { pid: 900, name: "postgres", ports: [5432] },
    ]);
    expect(parseListeners("")).toEqual([]);
  });

  test("ps gives each process its parent, how long it has run and when it started", () => {
    expect(parseEtime("05:00")).toBe(300);
    expect(parseEtime("02:26:14")).toBe(8774);
    expect(parseEtime("1-03:00:00")).toBe(97200);
    expect(parseEtime("junk")).toBeNull();
    const procs = parseProcesses(PS);
    expect(procs.get(4312)).toEqual({ ppid: 4300, elapsed: 300, started: "Sat Dec  5 12:37:00 2026" });
    expect(procs.get(1)?.ppid).toBe(0);
  });

  test("the working folders and the command lines come keyed by pid", () => {
    expect(parseFolders(CWDS).get(4312)).toBe("/Users/me/code/web");
    expect(parseCommands(COMMANDS).get(4312)).toBe("node /Users/me/code/web/node_modules/.bin/vite --port 5173");
  });
});

describe("finding the pane that runs it", () => {
  test("only live terminals of this computer count, by their pid", () => {
    expect([...terminalsByPid(terminals)]).toEqual([
      [701, "t1"],
      [8000, "t2"],
    ]);
  });

  test("the walk goes up the parents until a terminal Herdr knows, and stops at launchd", () => {
    const procs = parseProcesses(PS);
    const owners = terminalsByPid(terminals);
    expect(ownerOf(4312, procs, owners)).toBe("t1");
    expect(ownerOf(701, procs, owners)).toBe("t1");
    expect(ownerOf(616, procs, owners)).toBeNull();
    expect(ownerOf(12345, procs, owners)).toBeNull();
  });

  test("a parent loop ends the walk", () => {
    const procs = new Map([
      [10, { ppid: 11, elapsed: 1, started: "a" }],
      [11, { ppid: 10, elapsed: 1, started: "b" }],
    ]);
    expect(ownerOf(10, procs, new Map())).toBeNull();
  });

  test("a terminal without a pane is found through the terminal that started it", () => {
    expect(paneOf("t1", terminals, panes)?.pane).toBe("p1");
    expect(paneOf("t2", terminals, panes)?.pane).toBe("p1");
    expect(paneOf("t9", terminals, panes)).toBeNull();
  });

  test("a pane reads as its space and its title", () => {
    expect(paneLabel(panes[0], spaces)).toBe("web › pnpm dev");
    expect(paneLabel({ ...panes[0], name: "server" }, spaces)).toBe("web › server");
    expect(paneLabel({ ...panes[0], tab: "gone" }, spaces)).toBe("pnpm dev");
  });
});

describe("the list", () => {
  test("a scan runs lsof, then ps and lsof once more for the listeners only, and keys each row by pid and start", async () => {
    const io = fakeIo({ "lsof -nP": { stdout: LSOF }, "ps -axo": { stdout: PS }, "lsof -a -p": { code: 1, stdout: CWDS }, "ps -o pid=,command=": { stdout: COMMANDS } });
    const rows = await scan(io, terminals, NOW);
    expect(io.ran.map((args) => args.slice(0, 3).join(" "))).toEqual(["lsof -nP -iTCP", "ps -axo pid=,ppid=,etime=,lstart=", "lsof -a -p", "ps -o pid=,command="]);
    expect(io.ran[2]).toEqual(["lsof", "-a", "-p", "616,4312,900", "-d", "cwd", "-Fpn"]);
    expect(rows.map((row) => row.pid)).toEqual([616, 4312, 900]);
    expect(rows[1]).toEqual({
      key: "4312@Sat Dec  5 12:37:00 2026",
      pid: 4312,
      name: "node",
      ports: [5173, 24678],
      started: "Sat Dec  5 12:37:00 2026",
      since: NOW - 300_000,
      folder: "/Users/me/code/web",
      command: "node /Users/me/code/web/node_modules/.bin/vite --port 5173",
      terminal: "t1",
    });
  });

  test("nothing listening is an empty list, and lsof failing outright is an error", async () => {
    expect(await scan(fakeIo({ "lsof -nP": { code: 1, stdout: "" } }), [], NOW)).toEqual([]);
    await expect(scan(fakeIo({ "lsof -nP": { code: 1, stderr: "lsof: not permitted" } }), [], NOW)).rejects.toThrow("lsof: not permitted");
  });

  test("rows with a pane come first, each saying where it runs, the rest say no pane runs them", async () => {
    const io = fakeIo({ "lsof -nP": { stdout: LSOF }, "ps -axo": { stdout: PS }, "lsof -a -p": { stdout: CWDS }, "ps -o pid=,command=": { stdout: COMMANDS } });
    const rows = shownRows(await scan(io, terminals, NOW), { terminals, panes, spaces });
    expect(rows.map((row) => [row.pid, row.pane, row.where])).toEqual([
      [4312, "p1", "web › pnpm dev"],
      [616, null, NO_PANE],
      [900, null, NO_PANE],
    ]);
  });

  test("ports read as a colon and the number", () => {
    expect(portsText([5173, 24678])).toBe(":5173  :24678");
  });

  test("a stop's state lasts while its row does, or while its signal is on its way", () => {
    const stops = { a: { signal: "KILL" }, b: { busy: true }, c: { note: "x" } };
    expect(keepStops(stops, [{ key: "a" }])).toEqual({ a: { signal: "KILL" }, b: { busy: true } });
  });
});

describe("stopping", () => {
  const row = { pid: 4312, name: "node", started: "Sat Dec  5 12:37:00 2026" };

  test("SIGTERM goes only after the pid shows the same start, and a process that leaves is done", async () => {
    let alive = true;
    const io = fakeIo({ "ps -o lstart=": () => (alive ? { stdout: `${row.started}    \n` } : { code: 1 }), kill: () => ((alive = false), { code: 0 }) });
    expect(await signal(io, row, "TERM")).toEqual({ sent: true, alive: false });
    expect(io.ran.slice(0, 2)).toEqual([
      ["ps", "-o", "lstart=", "-p", "4312"],
      ["kill", "-TERM", "4312"],
    ]);
    expect(io.slept()).toBe(1);
  });

  test("a pid that now belongs to another process gets no signal", async () => {
    const io = fakeIo({ "ps -o lstart=": { stdout: "Sat Dec  5 12:40:00 2026" } });
    expect(await signal(io, row, "TERM")).toEqual({ sent: false, reason: "changed" });
    expect(io.ran.some(([command]) => command === "kill")).toBe(false);
  });

  test("a process already gone gets no signal", async () => {
    const io = fakeIo({ "ps -o lstart=": { code: 1 } });
    expect(await signal(io, row, "KILL")).toEqual({ sent: false, reason: "gone" });
    expect(io.ran.some(([command]) => command === "kill")).toBe(false);
  });

  test("a process still there after its wait is alive, and a refused kill says why", async () => {
    const still = fakeIo({ "ps -o lstart=": { stdout: row.started }, kill: { code: 0 } });
    expect(await signal(still, row, "TERM")).toEqual({ sent: true, alive: true });
    expect(still.slept()).toBe(SETTLE_TRIES);
    const refused = fakeIo({ "ps -o lstart=": { stdout: row.started }, kill: { code: 1, stderr: "kill: 4312: Operation not permitted\n" } });
    expect(await signal(refused, row, "TERM")).toEqual({ sent: false, reason: "refused", error: "kill: 4312: Operation not permitted" });
  });

  test("a survivor of SIGTERM is offered SIGKILL, and each outcome reads plainly", () => {
    expect(afterSignal("TERM", { sent: true, alive: false })).toBeNull();
    expect(afterSignal("TERM", { sent: true, alive: true })).toEqual({ signal: "KILL", note: "Still running after SIGTERM" });
    expect(afterSignal("KILL", { sent: true, alive: true })).toEqual({ signal: "KILL", note: "Still running after SIGKILL" });
    expect(afterSignal("TERM", { sent: false, reason: "changed" })).toEqual({ signal: "TERM", note: "It changed since the list was read, so nothing was sent" });
    expect(afterSignal("KILL", { sent: false, reason: "refused", error: "Operation not permitted" })).toEqual({ signal: "KILL", note: "Couldn't send SIGKILL: Operation not permitted" });
    expect(afterSignal("TERM", { sent: false, reason: "gone" })).toBeNull();
    expect(armedNote({ pid: 4312, name: "node" }, "TERM")).toBe("Click again to send SIGTERM to node, pid 4312");
  });
});

describe("when it polls", () => {
  const tree = (hidden: boolean, active: string) => ({
    id: "root",
    type: "row",
    children: [{ id: "views", type: "stack", active: "workspace", children: [{ id: "workspace", type: "row", children: [{ id: "panel", type: "column", hidden, children: [{ id: "panel-body", type: "stack", active, children: [{ id: "files", type: "block" }, { id: "ports", type: "block" }] }] }] }, { id: "workflows", type: "column" }] }],
  });

  test("the block shows only with the panel open on it, in the shown view", () => {
    expect(blockShown(tree(false, "ports"), "ports")).toBe(true);
    expect(blockShown(tree(true, "ports"), "ports")).toBe(false);
    expect(blockShown(tree(false, "files"), "ports")).toBe(false);
    const elsewhere = tree(false, "ports");
    (elsewhere.children[0] as { active: string }).active = "workflows";
    expect(blockShown(elsewhere, "ports")).toBe(false);
    expect(blockShown(null, "ports")).toBe(false);
  });
});
