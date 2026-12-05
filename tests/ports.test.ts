import { describe, expect, test } from "bun:test";
import {
  NO_PANE,
  SETTLE_TRIES,
  afterSignal,
  armedNote,
  blockShown,
  keepStops,
  mergeShared,
  ownerOf,
  programName,
  runsInFront,
  shownName,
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
const NGINX = ["p7108", "cnginx", "f5", "d0xd41b", "n*:80", "f6", "d0xaf06", "n*:80", "f7", "d0x8797", "n*:443", "p7110", "cnginx", "f5", "d0xd41b", "n*:80", "f6", "d0xaf06", "n*:80", "f7", "d0x8797", "n*:443", "p7111", "cnginx", "f5", "d0xd41b", "n*:80", "p8000", "cnginx", "f5", "d0x1111", "n*:8080", ""].join("\n");
const NGINX_PS = new Map([
  [7108, { ppid: 1, elapsed: 5000, started: "Sat Dec  5 11:32:08 2026" }],
  [7110, { ppid: 7108, elapsed: 4999, started: "Sat Dec  5 11:32:09 2026" }],
  [7111, { ppid: 7108, elapsed: 4999, started: "Sat Dec  5 11:32:09 2026" }],
  [8000, { ppid: 1, elapsed: 10, started: "Sat Dec  5 12:41:50 2026" }],
]);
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
      { pid: 616, name: "ControlCenter", ports: [5000, 7000], sockets: [] },
      { pid: 4312, name: "node", ports: [5173, 24678], sockets: [] },
      { pid: 900, name: "postgres", ports: [5432], sockets: [] },
    ]);
    expect(parseListeners("")).toEqual([]);
  });

  test("each socket is known by its device, or its inode where the device is shared", () => {
    expect(parseListeners(NGINX)[0]?.sockets).toEqual(["0xd41b/", "0xaf06/", "0x8797/"]);
    expect(parseListeners(["p5", "cx", "f3", "d0,9", "i8812", "n*:3000", "f4", "d0,9", "i8813", "n*:3001", ""].join("\n"))[0]?.sockets).toEqual(["0,9/8812", "0,9/8813"]);
  });

  test("processes that hold the same sockets are one row, for the parent that made them", () => {
    expect(mergeShared(parseListeners(NGINX), NGINX_PS)).toEqual([
      { pid: 7108, name: "nginx", ports: [80, 443], sockets: ["0xd41b/", "0xaf06/", "0x8797/"], others: [7110, 7111] },
      { pid: 8000, name: "nginx", ports: [8080], sockets: ["0x1111/"], others: [] },
    ]);
  });

  test("without a parent among them, the oldest holder stands for the others", () => {
    const procs = new Map([
      [20, { ppid: 1, elapsed: 30, started: "a" }],
      [21, { ppid: 1, elapsed: 90, started: "b" }],
    ]);
    const shared = [
      { pid: 20, name: "a", ports: [3000], sockets: ["s1"] },
      { pid: 21, name: "b", ports: [3000], sockets: ["s1"] },
    ];
    expect(mergeShared(shared, procs).map((one) => [one.pid, one.others])).toEqual([[21, [20]]]);
  });

  test("processes on the same port with sockets of their own stay apart", () => {
    const apart = [
      { pid: 30, name: "a", ports: [3000], sockets: ["s1"] },
      { pid: 31, name: "b", ports: [3000], sockets: ["s2"] },
      { pid: 32, name: "c", ports: [4000], sockets: [] },
    ];
    expect(mergeShared(apart, new Map()).map((one) => one.pid)).toEqual([30, 31, 32]);
  });

  test("a program whose name is only a version is named by its command", () => {
    expect(programName("2.1.337", "claude --resume 4f00b374")).toBe("claude");
    expect(programName("2.1.337", "/Users/me/.local/bin/claude")).toBe("claude");
    expect(programName("v22.1.0", "node server.js")).toBe("node");
    expect(programName("2.1.337", "2.1.337")).toBe("2.1.337");
    expect(programName("2.1.337", null)).toBe("2.1.337");
    expect(programName("node", "node vite")).toBe("node");
    expect(programName("python3.12", "python3.12 -m http.server")).toBe("python3.12");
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
    expect(ownerOf(4312, procs, owners)).toEqual({ terminal: "t1", hops: 2 });
    expect(ownerOf(701, procs, owners)).toEqual({ terminal: "t1", hops: 0 });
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

  test("the terminal's program names only the process it runs in front, never a shell", () => {
    const vite = { key: "vite", name: "Vite", shell: false };
    const zsh = { key: "shell", name: "zsh", shell: true };
    const row = (hops: number) => ({ pid: 50, name: "node", hops });
    expect(shownName(row(0), { program: vite })).toBe("Vite");
    expect(shownName(row(1), { program: vite })).toBe("Vite");
    expect(shownName(row(2), { program: vite })).toBe("node");
    expect(shownName(row(1), { program: zsh })).toBe("node");
    expect(shownName(row(1), undefined)).toBe("node");
    expect(runsInFront(row(3), { foreground: { pid: 50 } })).toBe(true);
    expect(runsInFront(row(1), { foreground: { pid: 49 } })).toBe(false);
    expect(runsInFront({ pid: 50, hops: null }, {})).toBe(false);
  });

  test("a pane reads as its space and its title", () => {
    expect(paneLabel(panes[0], spaces)).toBe("web › pnpm dev");
    expect(paneLabel({ ...panes[0], name: "server" }, spaces)).toBe("web › server");
    expect(paneLabel({ ...panes[0], tab: "gone" }, spaces)).toBe("pnpm dev");
  });
});

describe("the list", () => {
  test("a scan runs lsof, then ps and lsof once more for the listeners only, and keys each row by pid and start", async () => {
    const io = fakeIo({ "lsof -nP": { stdout: LSOF }, "ps -axo": { stdout: PS }, "lsof -a -p": { code: 1, stdout: CWDS }, "ps -o pid=,args=": { stdout: COMMANDS } });
    const rows = await scan(io, terminals, NOW);
    expect(io.ran.map((args) => args.slice(0, 3).join(" "))).toEqual(["lsof -nP -iTCP", "ps -axo pid=,ppid=,etime=,lstart=", "lsof -a -p", "ps -o pid=,args="]);
    expect(io.ran[0]).toEqual(["lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-Fpcdin"]);
    expect(io.ran[2]).toEqual(["lsof", "-a", "-p", "616,4312,900", "-d", "cwd", "-Fpn"]);
    expect(rows.map((row) => row.pid)).toEqual([616, 4312, 900]);
    expect(rows[1]).toEqual({
      key: "4312@Sat Dec  5 12:37:00 2026",
      pid: 4312,
      name: "node",
      ports: [5173, 24678],
      others: [],
      started: "Sat Dec  5 12:37:00 2026",
      since: NOW - 300_000,
      folder: "/Users/me/code/web",
      command: "node /Users/me/code/web/node_modules/.bin/vite --port 5173",
      terminal: "t1",
      hops: 2,
    });
  });

  test("nginx's master and workers, holding the same sockets, scan as one row for the master", async () => {
    const ps = [...NGINX_PS].map(([pid, proc]) => `${pid} ${proc.ppid} 01:23:20 ${proc.started}`).join("\n");
    const io = fakeIo({ "lsof -nP": { stdout: NGINX }, "ps -axo": { stdout: ps }, "lsof -a -p": { stdout: "" }, "ps -o pid=,args=": { stdout: "7108 nginx: master process\n7110 nginx: worker process\n" } });
    const rows = await scan(io, [], NOW);
    expect(rows.map((row) => [row.pid, row.ports, row.others, row.started, row.command])).toEqual([
      [7108, [80, 443], [7110, 7111], "Sat Dec  5 11:32:08 2026", "nginx: master process"],
      [8000, [8080], [], "Sat Dec  5 12:41:50 2026", null],
    ]);
  });

  test("nothing listening is an empty list, and lsof failing outright is an error", async () => {
    expect(await scan(fakeIo({ "lsof -nP": { code: 1, stdout: "" } }), [], NOW)).toEqual([]);
    await expect(scan(fakeIo({ "lsof -nP": { code: 1, stderr: "lsof: not permitted" } }), [], NOW)).rejects.toThrow("lsof: not permitted");
  });

  test("rows with a pane come first, each saying where it runs, the rest say no pane runs them", async () => {
    const io = fakeIo({ "lsof -nP": { stdout: LSOF }, "ps -axo": { stdout: PS }, "lsof -a -p": { stdout: CWDS }, "ps -o pid=,args=": { stdout: COMMANDS } });
    const rows = shownRows(await scan(io, terminals, NOW), { terminals, panes, spaces });
    expect(rows.map((row) => [row.pid, row.pane, row.where])).toEqual([
      [4312, "p1", "web › pnpm dev"],
      [616, null, NO_PANE],
      [900, null, NO_PANE],
    ]);
  });

  test("a Claude in a pane is named as Herdr names it, not by the version it puts in its process title", async () => {
    const claudeLsof = ["p4431", "c2.1.337", "f26", "d0xaaaa", "n127.0.0.1:41234", ""].join("\n");
    const claudePs = ["  701     1 12:00 Sat Dec  5 12:30:00 2026", " 4431   701 05:00 Sat Dec  5 12:37:00 2026", ""].join("\n");
    const io = fakeIo({ "lsof -nP": { stdout: claudeLsof }, "ps -axo": { stdout: claudePs }, "lsof -a -p": { stdout: "" }, "ps -o pid=,args=": { stdout: " 4431 claude --resume 4f00b374\n" } });
    const found = await scan(io, terminals, NOW);
    expect(found[0]?.name).toBe("claude");
    const claude = { key: "claude", name: "Claude Code", shell: false, agent: true };
    const named = shownRows(found, { terminals: [{ ...terminals[0], program: claude }], panes, spaces });
    expect(named[0]?.name).toBe("Claude Code");
    expect(shownRows(found, { terminals: [], panes, spaces })[0]?.name).toBe("claude");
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
