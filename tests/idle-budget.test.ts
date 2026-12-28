import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { encodeNote } from "../mods/comeback/logic.js";
import { generate } from "../scripts/generate-layout";
import { flush, herdr } from "./app-mocks";
import { removeTempDirs, repo, tempDir } from "./helpers";
import { makeHerdrHome } from "./herdr-home";

const { default: SpacesTree } = await import("../mods/spaces-tree/main.js");
const { default: Checks } = await import("../mods/checks/main.js");
const { default: Usage } = await import("../mods/usage/main.js");
const { default: Comeback } = await import("../mods/comeback/main.js");

const built = mkdtempSync(join(tmpdir(), "nuoh-test-"));
makeHerdrHome(built);
const graphCopy = generate([], { home: built, version: "0.1.10", repo, bun: "/bin/bun" }).mods["nuoh-git-graph"] ?? {};
for (const [file, text] of Object.entries(graphCopy)) {
  mkdirSync(dirname(join(built, "copy", file)), { recursive: true });
  writeFileSync(join(built, "copy", file), text);
}
const { default: GitGraph } = await import(join(built, "copy", "main.js"));
rmSync(built, { recursive: true, force: true });

const BUDGET = {
  spacesTree: { exec: 5, notify: 0 },
  checks: { exec: 4, notify: 0 },
  usage: { exec: 0, notify: 0 },
  comeback: { exec: 0, notify: 0 },
  gitGraph: { exec: 0, notify: 0 },
  gitGraphClosed: { exec: 0, notify: 0 },
  gitGraphShown: { exec: 50, notify: 0 },
};

const SETTLE_MS = 30_000;
const WINDOW_MS = 60_000;
const STEP_MS = 250;

type Work = (cx: Clock["cx"]) => unknown;
type Timer = { at: number; every: number | null; work: Work; cancelled: boolean };

class Clock {
  now = Date.UTC(2026, 10, 30, 15, 0, 0);
  timers: Timer[] = [];
  sleepers: { at: number; wake: () => void }[] = [];
  cx = {
    timer: {
      every: (ms: number, work: Work) => this.add(ms, ms, work),
      after: (ms: number, work: Work) => this.add(ms, null, work),
    },
    spawn: (work: Work) => Promise.resolve().then(() => work(this.cx)),
    sleep: (ms: number) => new Promise<void>((wake) => this.sleepers.push({ at: this.now + ms, wake })),
    notify() {},
    focus_handle: () => ({ focus() {} }),
    stop_propagation() {},
  };

  constructor() {
    setSystemTime(new Date(this.now));
  }

  add(ms: number, every: number | null, work: Work) {
    const timer = { at: this.now + ms, every, work, cancelled: false };
    this.timers.push(timer);
    return { cancel: () => (timer.cancelled = true) };
  }

  async advance(ms: number) {
    const end = this.now + ms;
    while (this.now < end) {
      this.now += STEP_MS;
      setSystemTime(new Date(this.now));
      for (const timer of [...this.timers]) {
        if (timer.cancelled || timer.at > this.now) continue;
        if (timer.every == null) timer.cancelled = true;
        else timer.at += timer.every;
        timer.work(this.cx);
      }
      this.timers = this.timers.filter((timer) => !timer.cancelled);
      for (const sleeper of this.sleepers.filter((one) => one.at <= this.now)) sleeper.wake();
      this.sleepers = this.sleepers.filter((one) => one.at > this.now);
      await flush(4);
    }
  }
}

const counts = { exec: 0, notify: 0 };
let sharedState: Record<string, unknown> = {};
let stored = new Map<string, string>();
const panel = (hidden: boolean) => ({
  id: "root",
  type: "row",
  children: [
    { id: "sidebar", type: "column", size: { px: 268 } },
    { id: "panel", type: "column", hidden, children: [{ id: "panel-body", type: "stack", active: "graph", children: [{ id: "files", type: "block" }, { id: "graph", type: "block" }] }] },
  ],
});
let layoutNow: Record<string, unknown> = panel(true);
const hadStorage = "localStorage" in globalThis;
const previous = (globalThis as Record<string, unknown>).localStorage;

function realExec(command: string, args: string[], options?: { cwd?: string }) {
  const done = Bun.spawnSync([command, ...args], { cwd: options?.cwd, stdout: "pipe", stderr: "pipe" });
  return { code: done.exitCode ?? 1, stdout: done.stdout.toString(), stderr: done.stderr.toString() };
}

function git(cwd: string, ...args: string[]) {
  const done = realExec("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "init.defaultBranch=main", ...args], { cwd });
  if (done.code !== 0) throw new Error(done.stderr);
}

function makeRepo(dir: string) {
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  writeFileSync(join(dir, "README.md"), "x\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "first");
  return dir;
}

function world(spaceList: Record<string, unknown>[], paneList: Record<string, unknown>[], answer: (command: string, args: string[], options?: { cwd?: string }) => unknown = realExec) {
  Object.assign(herdr, {
    spaces: () => spaceList,
    panes: () => paneList,
    focused: () => ({ pane: paneList[0]?.pane ?? null, cwd: paneList[0]?.cwd ?? null }),
    agents: () => [],
    terminals: () => [],
    props: () => null,
    checking: () => false,
    window: () => ({ active: true, visible: true }),
    layout: () => layoutNow,
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? "#505050" : undefined) }),
    settings: () => ({ zoom: 1 }),
    updates: () => null,
    home: () => "/nowhere",
    shared: (key: string) => sharedState[key],
    setShared: (key: string, value: unknown) => {
      sharedState[key] = value;
      return null;
    },
    nextCommand: () => new Promise(() => {}),
    watchFolder: () => Object.assign(new Promise(() => {}), { cancel() {} }),
    readTextFile: async () => null,
    run: () => null,
    exec: async (command: string, args: string[], options?: { cwd?: string }) => {
      counts.exec += 1;
      return answer(command, args, options);
    },
    notify: () => {
      counts.notify += 1;
      return "n";
    },
  });
}

async function idle(mount: (cx: Clock["cx"]) => void) {
  const clock = new Clock();
  mount(clock.cx);
  await clock.advance(SETTLE_MS);
  counts.exec = 0;
  counts.notify = 0;
  await clock.advance(WINDOW_MS);
  return { ...counts };
}

beforeEach(() => {
  layoutNow = panel(true);
  sharedState = {};
  stored = new Map();
  (globalThis as Record<string, unknown>).localStorage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key) };
});

afterEach(() => {
  setSystemTime();
  if (hadStorage) (globalThis as Record<string, unknown>).localStorage = previous;
  else delete (globalThis as Record<string, unknown>).localStorage;
  removeTempDirs();
});

const space = (id: string, folder: string, active = false) => ({ id, index: 1, name: id, named: false, folder, machine: null, branch: null, active, status: null, tabs: [{ id: `${id}-tab`, active: true }] });
const pane = (id: string, tab: string, cwd: string) => ({ pane: id, tab, terminal: `t-${id}`, cwd, status: null, program: { shell: true } });

describe("an idle window stays within its budget of programs run in a minute", () => {
  test("Spaces tree, with a repository and its worktree open", async () => {
    const root = tempDir();
    const main = makeRepo(join(root, "app"));
    git(main, "worktree", "add", "-q", "-b", "one", join(root, "one"));
    world([space("a", main, true), space("b", join(root, "one"))], [pane("p1", "a-tab", main), pane("p2", "b-tab", join(root, "one"))]);
    const used = await idle((cx) => new SpacesTree().init({}, cx));
    expect(used.exec).toBeLessThanOrEqual(BUDGET.spacesTree.exec);
    expect(used.notify).toBeLessThanOrEqual(BUDGET.spacesTree.notify);
  });

  test("Checks, with a branch whose pull request passed", async () => {
    const main = makeRepo(join(tempDir(), "app"));
    git(main, "remote", "add", "origin", "git@github.com:me/app.git");
    world([space("a", main, true)], [pane("p1", "a-tab", main)], (command, args, options) => (command === "gh" ? { code: 0, stdout: '{"data":{"rateLimit":{"remaining":4000},"r0":null}}', stderr: "" } : realExec(command, args, options)));
    const used = await idle((cx) => new Checks().init({}, cx));
    expect(used.exec).toBeLessThanOrEqual(BUDGET.checks.exec);
    expect(used.notify).toBeLessThanOrEqual(BUDGET.checks.notify);
  });

  test("Usage limits, between two readings", async () => {
    world([], [], () => ({ code: 127, stdout: "", stderr: "" }));
    herdr.layoutOptions = () => ({});
    const used = await idle((cx) => new Usage().init({}, cx));
    expect(used.exec).toBeLessThanOrEqual(BUDGET.usage.exec);
    expect(used.notify).toBeLessThanOrEqual(BUDGET.usage.notify);
  });

  test("Comeback, with two Claudes at work", async () => {
    const home = tempDir();
    const boot = "{ sec = 1793622627, usec = 216801 } Mon Nov  2 09:30:27 2026";
    const started = "Mon Nov  2 10:16:51 2026";
    const terminals: Record<string, Record<string, unknown>> = {};
    for (const [address, pid, claude] of [["t1", 101, 901], ["t2", 102, 902]] as const) {
      mkdirSync(join(home, ".claude/sessions"), { recursive: true });
      writeFileSync(join(home, ".claude/sessions", `${claude}.json`), JSON.stringify({ pid: claude, sessionId: `s-${address}`, cwd: home }));
      const note = { v: 1, agent: "claude", session: `s-${address}`, cwd: home, args: [], boot: 1793622627, shell: { pid, start: started }, at: 1 };
      terminals[address] = { address, state: "live", pid, foreground: { pid: claude, argv: ["claude"] }, status: { app: "claude-code" }, labels: { comeback: encodeNote(note) } };
    }
    world([], [], (command, args) => {
      const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });
      if (command === "sysctl") return ok(boot);
      if (command === "hc" && args[0] === "get") return ok(JSON.stringify(terminals[args[1] as string]));
      if (command === "hc") return ok("{}");
      if (command === "ps") return ok(`${started}   00:30\n`);
      return ok("");
    });
    Object.assign(herdr, {
      home: () => home,
      agents: () => Object.keys(terminals).map((address) => ({ address, app: "claude-code", status: "working", seq: 7 })),
      terminals: () => Object.values(terminals),
      readTextFile: async (path: string) => {
        try {
          return (await import("node:fs")).readFileSync(path, "utf8");
        } catch {
          return null;
        }
      },
    });
    const used = await idle((cx) => new Comeback().init({}, cx));
    expect(used.exec).toBeLessThanOrEqual(BUDGET.comeback.exec);
    expect(used.notify).toBeLessThanOrEqual(BUDGET.comeback.notify);
  });

  test("Git Graph, on a repository", async () => {
    const main = makeRepo(join(tempDir(), "app"));
    world([space("a", main, true)], [pane("p1", "a-tab", main)]);
    layoutNow = panel(false);
    const used = await idle((cx) => new GitGraph().init({}, cx));
    expect(used.exec).toBeLessThanOrEqual(BUDGET.gitGraph.exec);
    expect(used.notify).toBeLessThanOrEqual(BUDGET.gitGraph.notify);
  });

  for (const shown of [false, true]) {
    test(`Git Graph, on a folder that holds repositories, with its panel ${shown ? "open" : "closed"}`, async () => {
      const root = tempDir();
      makeRepo(join(root, "one"));
      makeRepo(join(root, "two"));
      world([space("a", root, true)], [pane("p1", "a-tab", root)]);
      layoutNow = panel(false);
      const used = await idle((cx) => {
        new GitGraph().init({}, cx);
        layoutNow = panel(!shown);
      });
      const budget = shown ? BUDGET.gitGraphShown : BUDGET.gitGraphClosed;
      expect(used.exec).toBeLessThanOrEqual(budget.exec);
      expect(used.notify).toBeLessThanOrEqual(budget.notify);
    });
  }
});
