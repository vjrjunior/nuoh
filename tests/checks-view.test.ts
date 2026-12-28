import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { flush, herdr, makeCx } from "./app-mocks";

const { default: Checks } = await import("../mods/checks/main.js");

const START = Date.UTC(2026, 11, 28, 12);
let now = START;
let visible = true;
let shared: Record<string, any>;
let writes: number;
let asked: number;
let notices: Record<string, any>[];
let ran: [string, any][];
let commands: ((name: string) => void)[];
let answer: () => { code: number; stdout: string; stderr: string };
let pushed: string;
let stored: Record<string, string>;
let remaining: number;
let read: { on: unknown; folders: string[] }[];
let list: Record<string, any>[];
const hadStorage = "localStorage" in globalThis;
const previous = (globalThis as any).localStorage;

const github = (conclusion: string | null, sha = "s1") => () => {
  const node = { __typename: "CheckRun", name: "test", status: conclusion ? "COMPLETED" : "IN_PROGRESS", conclusion, detailsUrl: "https://github.com/me/app/actions/runs/1/job/7", startedAt: "a" };
  const pull = { number: 12, url: "u", headRefOid: sha, headRepository: { nameWithOwner: "me/app" }, commits: { nodes: [{ commit: { statusCheckRollup: { state: "X", contexts: { totalCount: 1, nodes: [node] } } } }] } };
  const repo = { nameWithOwner: "me/app", parent: null, pullRequests: { nodes: [pull] } };
  return { code: 0, stdout: JSON.stringify({ data: { rateLimit: { remaining }, r0: repo } }), stderr: "" };
};

beforeEach(() => {
  now = START;
  setSystemTime(new Date(now));
  visible = true;
  shared = {};
  writes = asked = 0;
  notices = [];
  ran = [];
  commands = [];
  answer = github("FAILURE");
  pushed = "p1";
  stored = {};
  remaining = 4000;
  read = [];
  list = [{ id: "s1", active: false, machine: null, folder: "/w/a", tabs: [] }];
  (globalThis as any).localStorage = { getItem: (key: string) => stored[key] ?? null, setItem: (key: string, value: string) => void (stored[key] = value) };
  Object.assign(herdr, {
    checking: () => false,
    props: () => null,
    window: () => ({ active: true, visible }),
    spaces: () => list,
    panes: () => [],
    shared: (key: string) => shared[key],
    setShared: (key: string, value: unknown) => {
      writes += 1;
      shared[key] = value;
    },
    nextCommand: () => new Promise((resolve) => commands.push(resolve)),
    run: (name: string, args: unknown) => ran.push([name, args]),
    notify: (notice: Record<string, any>) => notices.push(notice),
    exec: async (command: string, args: string[], options: { on?: unknown } = {}) => {
      if (command === "gh") {
        asked += 1;
        return answer();
      }
      const folders = args.slice(3);
      read.push({ on: options.on, folders });
      return { code: 0, stdout: folders.map((root) => `root ${root}\nurl git@github.com:me/app.git\nbranch feat/x\npushed ${pushed}\n`).join(""), stderr: "" };
    },
  });
});

afterEach(() => {
  setSystemTime();
  if (hadStorage) (globalThis as any).localStorage = previous;
  else delete (globalThis as any).localStorage;
});

async function start() {
  const cx = makeCx();
  const view = new Checks() as any;
  view.init({}, cx);
  await flush(20);
  const pass = async (ms: number) => {
    for (const end = now + ms; now < end; ) {
      now += 2000;
      setSystemTime(new Date(now));
      cx.ticks[0](cx);
      while (view.busy) await flush(1);
    }
  };
  return { view, cx, pass };
}

const place = JSON.stringify([null, "/w/a"]);

describe("the checks worker", () => {
  test("it shares the state at once and tells a failure when the window has settled, once", async () => {
    const { pass } = await start();
    expect(shared["checks.state"][place]).toMatchObject({ number: 12, state: "failing" });
    expect(notices).toEqual([]);
    await pass(40_000);
    expect(notices).toEqual([{ title: "Checks failed on feat/x", body: "test · app #12", level: "error", action: { name: "checks.show:s1" } }]);
    await pass(600_000);
    expect(notices).toHaveLength(1);
    expect(writes).toBe(1);
    const again = await start();
    await again.pass(40_000);
    expect(notices).toHaveLength(1);
  });

  test("no toast for a worktree another mod follows", async () => {
    shared["spaces-tree.lines"] = { "/w/a": { text: "PR open" } };
    const { pass } = await start();
    await pass(60_000);
    expect(shared["checks.state"][place].state).toBe("failing");
    expect(notices).toEqual([]);
  });

  test("it asks every 20 seconds while a check runs and every 2 minutes once it is over", async () => {
    answer = github(null);
    const { pass } = await start();
    await pass(60_000);
    asked = 0;
    await pass(60_000);
    expect(asked).toBe(3);
    answer = github("SUCCESS");
    await pass(30_000);
    asked = 0;
    await pass(240_000);
    expect(asked).toBe(2);
  });

  test("a push brings the next question forward", async () => {
    answer = github("SUCCESS");
    const { pass } = await start();
    await pass(40_000);
    asked = 0;
    pushed = "p2";
    await pass(22_000);
    expect(asked).toBe(1);
    await pass(60_000);
    expect(asked).toBeGreaterThanOrEqual(3);
  });

  test("low on points it waits ten minutes, a push included", async () => {
    remaining = 100;
    answer = github(null);
    const { pass } = await start();
    await pass(40_000);
    asked = 0;
    pushed = "p2";
    await pass(300_000);
    expect(asked).toBe(0);
  });

  test("a hidden window asks nothing, and at once when it shows again", async () => {
    answer = github("SUCCESS");
    const { pass } = await start();
    await pass(40_000);
    asked = 0;
    read = [];
    visible = false;
    await pass(600_000);
    expect([asked, read.length]).toEqual([0, 0]);
    visible = true;
    await pass(2000);
    expect(asked).toBe(1);
  });

  test("no network keeps what was known; signed out says so", async () => {
    const { pass } = await start();
    answer = () => ({ code: 1, stdout: "", stderr: "error connecting" });
    await pass(130_000);
    expect(shared["checks.state"][place].state).toBe("failing");
    answer = () => ({ code: 4, stdout: "", stderr: "gh auth login" });
    await pass(130_000);
    expect(shared["checks.state"][place]).toEqual({ problem: "signin" });
  });

  test("a space on another machine is read there, and gh runs here", async () => {
    list = [{ id: "s2", active: true, machine: "vps", folder: "/srv/app", tabs: [] }];
    await start();
    expect(read).toEqual([{ on: "vps", folders: ["/srv/app"] }]);
    expect(shared["checks.state"][JSON.stringify(["vps", "/srv/app"])].number).toBe(12);
  });

  test("the toast's click goes to the space and opens Changes", async () => {
    await start();
    commands[0]?.("show:s1");
    await flush();
    expect(ran).toEqual([
      ["space.select", { id: "s1" }],
      ["layout.select", { stack: "views", child: "workspace" }],
      ["layout.select", { stack: "panel-body", child: "changes" }],
      ["layout.show", { id: "panel" }],
    ]);
    commands[1]?.("show:gone");
    await flush();
    expect(ran).toHaveLength(4);
  });
});
