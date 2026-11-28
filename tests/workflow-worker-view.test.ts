import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { flush, herdr, makeCx } from "./app-mocks";
import { removeTempDirs, tempDir } from "./helpers";

const { default: Worker } = await import("../mods/workflow-worker/main.js");

const stored = new Map<string, string>();
const fakeStorage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) };
const hadStorage = "localStorage" in globalThis;
const previous = (globalThis as Record<string, unknown>).localStorage;

let runs = "";
let posted: Record<string, unknown>[] = [];
let wake: ((paths: string[]) => void) | null = null;
const open = { stack: "views", child: "workflows" };

beforeEach(() => {
  (globalThis as Record<string, unknown>).localStorage = fakeStorage;
  stored.clear();
  runs = join(tempDir(), "runs");
  mkdirSync(runs, { recursive: true });
  posted = [];
  wake = null;
  herdr.props = () => ({ repo: "/repo", bun: "/bin/bun", open });
  herdr.checking = () => false;
  herdr.exec = async () => ({ code: 0, stdout: JSON.stringify({ workflows: "/w", runs }), stderr: "" });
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
  herdr.watchFolder = () => {
    const promise = new Promise<string[]>((resolve) => {
      wake = resolve;
    }) as Promise<string[]> & { cancel: () => void };
    promise.cancel = () => {};
    return promise;
  };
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

function start() {
  const worker = new Worker();
  const cx = makeCx({ spawn: (work: (cx: unknown) => unknown) => work(cx), sleep: async () => {} });
  worker.init({}, cx);
  return worker;
}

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
