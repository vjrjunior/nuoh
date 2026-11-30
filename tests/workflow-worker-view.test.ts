import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { flush, herdr, makeCx } from "./app-mocks";
import { removeTempDirs, tempDir, workflowTree } from "./helpers";

const { default: Worker } = await import("../mods/workflow-worker/main.js");

const stored = new Map<string, string>();
const fakeStorage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) };
const hadStorage = "localStorage" in globalThis;
const previous = (globalThis as Record<string, unknown>).localStorage;

let runs = "";
let workflows = "";
let homeDir = "";
let posted: Record<string, unknown>[] = [];
let wake: ((paths: string[]) => void) | null = null;
let wakes: Record<string, (paths: string[]) => void> = {};
let execs: { command: string; args: string[] }[] = [];
let runAnswer = () => ({ code: 0, stdout: "{}", stderr: "" });
let agentsNow: Record<string, unknown>[] = [];
let terminalsNow: Record<string, unknown>[] = [];
let sharedState: Record<string, unknown> = {};
let port: number | undefined;
const open = { stack: "views", child: "workflows" };

beforeEach(() => {
  (globalThis as Record<string, unknown>).localStorage = fakeStorage;
  stored.clear();
  homeDir = tempDir();
  runs = join(homeDir, "runs");
  workflows = join(homeDir, "workflows");
  mkdirSync(runs, { recursive: true });
  mkdirSync(workflows, { recursive: true });
  posted = [];
  wake = null;
  wakes = {};
  execs = [];
  runAnswer = () => ({ code: 0, stdout: "{}", stderr: "" });
  agentsNow = [];
  terminalsNow = [];
  sharedState = {};
  port = undefined;
  herdr.home = () => homeDir;
  herdr.agents = () => agentsNow as never;
  herdr.terminals = () => terminalsNow as never;
  herdr.panes = () => [{ pane: "p1", cwd: join(homeDir, "app") }] as never;
  herdr.shared = ((key: string) => sharedState[key]) as never;
  herdr.setShared = ((key: string, value: unknown) => {
    sharedState[key] = JSON.parse(JSON.stringify(value));
  }) as never;
  herdr.props = () => ({ repo: "/repo", bun: "/bin/bun", open });
  herdr.checking = () => false;
  herdr.exec = (async (command: string, args: string[]) => {
    if (args[1] === "paths") return { code: 0, stdout: JSON.stringify({ workflows, runs, port }), stderr: "" };
    execs.push({ command, args: command === "/bin/bun" ? args.slice(1) : args });
    return command === "/bin/bun" && args[1] === "run" ? runAnswer() : { code: 0, stdout: "{}", stderr: "" };
  }) as never;
  herdr.readTextFile = async (path: string) => {
    try {
      return (await import("node:fs")).readFileSync(path, "utf8");
    } catch {
      return null;
    }
  };
  herdr.notify = (notice: Record<string, unknown>) => {
    posted.push(notice);
    return "n";
  };
  herdr.watchFolder = ((path: string) => {
    const promise = new Promise<string[]>((resolve) => {
      wakes[path] = resolve;
      if (path === runs) wake = resolve;
    }) as Promise<string[]> & { cancel: () => void };
    promise.cancel = () => {};
    return promise;
  }) as never;
});

afterEach(() => {
  if (hadStorage) (globalThis as Record<string, unknown>).localStorage = previous;
  else delete (globalThis as Record<string, unknown>).localStorage;
  removeTempDirs();
});

function notices(run: string, list: Record<string, unknown>[]) {
  mkdirSync(join(runs, run), { recursive: true });
  writeFileSync(join(runs, run, "notices.json"), JSON.stringify(list));
}

function start(given: Record<string, unknown> = {}) {
  const worker = new Worker();
  const cx = makeCx({ spawn: (work: (cx: unknown) => unknown) => work(cx), sleep: async () => {} });
  worker.init(given, cx);
  return Object.assign(worker, { cx });
}

const START = { id: "start", start: {} };
function workflow(name: string, trigger: Record<string, unknown>) {
  writeFileSync(join(workflows, `${name}.json`), JSON.stringify({ title: "Brief", nodes: [START, { folder: "~/app", ...trigger }, { id: "say", run: ["echo"] }], edges: [{ from: trigger.id, to: "say" }] }));
}
const runs_ = () => execs.filter((one) => one.args[0] === "run").map((one) => one.args);

test("shows each run's new notice once, as a toast that opens the Workflows view", async () => {
  notices("brief-1", [{ id: "brief-1:tell:1:0", title: "Morning brief", body: "3 PRs wait", level: "success", node: "tell", at: Date.now() }]);
  const worker = start();
  await flush();
  expect(posted).toEqual([{ title: "Morning brief", body: "3 PRs wait", level: "success", action: { name: "layout.select", args: open } }]);

  notices("brief-2", [{ id: "brief-2:tell:1:0", title: "Morning brief", body: "All clear", level: "info", node: "tell", at: Date.now() }]);
  wake?.([join(runs, "brief-2/notices.json"), join(runs, "brief-2/run.json")]);
  await flush();
  expect(posted.map((one) => one.body)).toEqual(["3 PRs wait", "All clear"]);

  wake?.([join(runs, "brief-1/notices.json"), join(runs, "brief-2/notices.json")]);
  await flush();
  expect(posted).toHaveLength(2);
  await worker.close();
});

test("gathers notices sent while Herdr was closed into one, and stays quiet about old ones", async () => {
  const hour = 60 * 60 * 1000;
  notices("a-1", [{ id: "a", title: "Nightly", body: "x", level: "info", node: "n", at: Date.now() - 2 * hour }]);
  notices("b-1", [{ id: "b", title: "Brief", body: "y", level: "info", node: "n", at: Date.now() - 3 * hour }]);
  notices("c-1", [{ id: "c", title: "Old", body: "z", level: "info", node: "n", at: Date.now() - 48 * hour }]);
  start();
  await flush();
  expect(posted).toEqual([{ title: "2 workflow notifications", body: "Sent while Herdr was closed: Nightly, Brief", level: "info", action: { name: "layout.select", args: open } }]);
  expect(JSON.parse(stored.get("posted") ?? "[]").sort()).toEqual(["a", "b", "c"]);
});

test("a second copy waits while the first holds the lease, and nothing runs during a check", async () => {
  stored.set("lease", JSON.stringify({ owner: "other", until: Date.now() + 60000 }));
  notices("a-1", [{ id: "a", title: "T", body: "x", level: "info", node: "n", at: Date.now() }]);
  start();
  await flush();
  expect(posted).toEqual([]);

  stored.clear();
  herdr.checking = () => true;
  let asked = 0;
  herdr.exec = async () => {
    asked += 1;
    return { code: 0, stdout: "{}", stderr: "" };
  };
  start();
  await flush();
  expect(asked).toBe(0);
});

for (const [hours, minutes, seconds] of [
  [9, 0, 30],
  [23, 59, 0],
]) {
  const time = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  test(`a schedule's slot starts a run with its time, after the worker writes down the slot (clock at ${time}:${String(seconds).padStart(2, "0")})`, async () => {
    const slot = new Date(2026, 10, 30, hours, minutes).getTime();
    const now = slot + seconds * 1000;
    workflow("brief", { id: "morning", schedule: { at: [time] } });
    stored.set("schedule", JSON.stringify({ "brief/morning": { armed: slot, signature: `at:${time}|sun,mon,tue,wed,thu,fri,sat`, last: null } }));
    let keptFirst: unknown = null;
    runAnswer = () => {
      keptFirst = JSON.parse(stored.get("schedule") ?? "{}")["brief/morning"];
      return { code: 0, stdout: "{}", stderr: "" };
    };
    const worker = start({ now: () => now });
    await flush();
    worker.cx.ticks[0](worker.cx);
    await flush();
    expect(runs_()).toHaveLength(1);
    const [run] = runs_();
    expect(run.slice(0, 4)).toEqual(["run", "brief", "--trigger", "morning"]);
    expect(JSON.parse(run[5])).toEqual({ time: `today ${time}`, missed: 0 });
    expect((keptFirst as { last: number }).last).toBe(slot);
    worker.cx.ticks[0](worker.cx);
    await flush();
    expect(runs_()).toHaveLength(1);
  });
}

test("slots lost while Herdr was closed are counted as missed, told once and shown on the node", async () => {
  workflow("brief", { id: "morning", schedule: { every: "1h" } });
  stored.set("schedule", JSON.stringify({ "brief/morning": { armed: Date.now() - 5 * 60 * 60 * 1000, signature: "every:1h", last: null } }));
  const worker = start();
  await flush();
  worker.cx.ticks[0](worker.cx);
  await flush();
  expect(posted.at(-1)).toMatchObject({ title: "Brief", level: "warning" });
  expect(String(posted.at(-1)?.body)).toMatch(/^Missed \d+ scheduled runs while Herdr was closed\.$/);
  expect((sharedState["workflows.triggers"] as Record<string, { missed: number }>)["brief/morning"].missed).toBeGreaterThan(1);
});

test("an agent finishing starts the event's run; an agent a workflow started doesn't", async () => {
  workflow("after", { id: "after", event: { on: ["done"], program: "claude" } });
  const claude = { address: "t1", pane: "p1", status: "working", title: "x", space_name: "app", app: "claude-code", program: { key: "claude", name: "Claude Code" } };
  const helper = { ...claude, address: "t2" };
  agentsNow = [claude, helper];
  terminalsNow = [{ address: "t2", labels: { "nuoh.workflow": "brief-1:ask" } }];
  const worker = start();
  await flush();
  worker.cx.ticks[1](worker.cx);
  await flush();
  expect(runs_()).toEqual([]);
  agentsNow = [{ ...claude, status: "idle" }, { ...helper, status: "idle" }];
  worker.cx.ticks[1](worker.cx);
  await flush();
  expect(runs_()).toHaveLength(1);
  expect(JSON.parse(runs_()[0][5])).toEqual({ agent: "t1", status: "done", title: "x", space: "app", folder: join(homeDir, "app"), program: "Claude Code" });
});

test("a new file in a watched folder starts a run once it has been quiet; a busy trigger is left alone", async () => {
  mkdirSync(join(homeDir, "Downloads"), { recursive: true });
  writeFileSync(join(homeDir, "Downloads", "old.pdf"), "x");
  workflow("drop", { id: "drop", file: { folder: "~/Downloads", match: "*.pdf" } });
  runAnswer = () => ({ code: 3, stdout: "", stderr: "workflow: busy: run drop-1 is still going" });
  const worker = start();
  await flush();
  writeFileSync(join(homeDir, "Downloads", "new.pdf"), "x");
  writeFileSync(join(homeDir, "Downloads", "notes.md"), "x");
  wakes[join(homeDir, "Downloads")]?.([join(homeDir, "Downloads", "new.pdf")]);
  await flush();
  expect(runs_()).toEqual([]);
  worker.cx.afters.at(-1)(worker.cx);
  await flush();
  expect(runs_()).toHaveLength(1);
  expect(JSON.parse(runs_()[0][5])).toEqual({ path: join(homeDir, "Downloads", "new.pdf"), name: "new.pdf" });
  expect(posted).toEqual([]);
});

test("a trigger in a workflow inside a folder fires with its folder/name", async () => {
  mkdirSync(join(workflows, "daily"));
  writeFileSync(join(workflows, "daily", "brief.json"), JSON.stringify({ title: "Brief", nodes: [START, { id: "morning", schedule: { at: ["09:00"] }, folder: "~/app" }, { id: "say", run: ["echo"] }], edges: [{ from: "morning", to: "say" }] }));
  stored.set("schedule", JSON.stringify({ "daily/brief/morning": { armed: Date.now() - 60_000, signature: "at:09:00|sun,mon,tue,wed,thu,fri,sat", last: null } }));
  const worker = start();
  await flush();
  worker.cx.ticks[0](worker.cx);
  await flush();
  expect(runs_()[0].slice(0, 4)).toEqual(["run", "daily/brief", "--trigger", "morning"]);
});

test("reads only the files a run takes", async () => {
  const keys = workflowTree(workflows, JSON.stringify({ title: "Brief", nodes: [START], edges: [] }));
  const worker = start();
  await flush();
  expect((await worker.files()).map((one: { key: string }) => one.key)).toEqual(keys);
});

test("a trusted repository workflow's trigger fires with its file; an untrusted one never does", async () => {
  const repoFile = join(homeDir, "repo-brief.json");
  const otherFile = join(homeDir, "repo-other.json");
  for (const file of [repoFile, otherFile]) writeFileSync(file, JSON.stringify({ title: "Repo", nodes: [START, { id: "morning", schedule: { at: ["09:00"] }, folder: "~/app" }, { id: "say", run: ["echo"] }], edges: [{ from: "morning", to: "say" }] }));
  const plain = herdr.exec;
  herdr.exec = (async (command: string, args: string[]) => {
    if (args[1] === "sources") return { code: 0, stdout: JSON.stringify([{ key: "@app/brief", file: repoFile, trusted: true }, { key: "@app/other", file: otherFile, trusted: false }]), stderr: "" };
    return (plain as (command: string, args: string[]) => unknown)(command, args);
  }) as never;
  const armed = { armed: Date.now() - 60_000, signature: "at:09:00|sun,mon,tue,wed,thu,fri,sat", last: null };
  stored.set("schedule", JSON.stringify({ "@app/brief/morning": armed, "@app/other/morning": armed }));
  const worker = start();
  await flush();
  worker.cx.ticks[0](worker.cx);
  await flush();
  expect(runs_()).toEqual([["run", "@app/brief", "--file", repoFile, "--trigger", "morning", "--event", expect.any(String), "--json"]]);
});

test("a webhook trigger starts the listener in a hidden terminal, and none leaves it running", async () => {
  port = 7781;
  workflow("pr", { id: "hook", webhook: { secret: "abcdefghijklmnop" } });
  start();
  await flush();
  const run = execs.find((one) => one.command === "hc" && one.args[0] === "run");
  expect(run?.args).toEqual(["run", "--bg", "--no-parent", "--label", "nuoh.workflow-listener=7781", "--", "/bin/bun", "/repo/scripts/workflow.ts", "listen", "--port", "7781", "--workflows", workflows, "--runs", runs]);

  execs = [];
  writeFileSync(join(workflows, "pr.json"), "{}");
  terminalsNow = [{ address: "t9", state: "live", labels: { "nuoh.workflow-listener": "7781" } }];
  wakes[workflows]?.([join(workflows, "pr.json")]);
  await flush();
  expect(execs).toContainEqual({ command: "hc", args: ["kill", "t9"] });
});
