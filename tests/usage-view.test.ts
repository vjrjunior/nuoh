import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { byKey, click, flush, herdr, makeCx, type Node, own, texts, walk } from "./app-mocks";

const { default: Usage } = await import("../mods/usage/main.js");

const START = Date.UTC(2026, 11, 28, 4);
const MINUTE = 60_000;
let now = START;
let visible: boolean;
let place: string;
let percent: number;
let fails: boolean;
let asked: string[];
let shared: Record<string, any>;
let notices: Record<string, any>[];
let overlays: Record<string, any>[];
let runs: string[];
let commands: ((name: string) => void)[];
let stored: Record<string, string>;
let given: Record<string, unknown> | null;
let checking: boolean;
const hadStorage = "localStorage" in globalThis;
const previous = (globalThis as any).localStorage;

beforeEach(() => {
  now = START;
  setSystemTime(new Date(now));
  visible = true;
  place = "agents";
  percent = 8;
  fails = checking = false;
  asked = [];
  shared = {};
  notices = [];
  overlays = [];
  runs = [];
  commands = [];
  stored = {};
  given = null;
  (globalThis as any).localStorage = { getItem: (key: string) => stored[key] ?? null, setItem: (key: string, value: string) => void (stored[key] = value) };
  Object.assign(herdr, {
    theme: () => new Proxy({}, { get: (_x, p) => (typeof p === "string" ? `t.${p}` : undefined) }),
    checking: () => checking,
    props: () => given,
    home: () => "/home/me",
    window: () => ({ visible }),
    layoutOptions: () => ({ usage_limits: place }),
    shared: (key: string) => shared[key],
    setShared: (key: string, value: unknown) => void (shared[key] = value),
    nextCommand: () => new Promise((resolve) => commands.push(resolve)),
    run: (name: string) => runs.push(name),
    notify: (notice: Record<string, any>) => notices.push(notice),
    openOverlay: (spec: Record<string, any>) => overlays.push(spec),
    exec: async (_command: string, args: string[]) => {
      const id = args[3] as string;
      asked.push(id);
      if (id === "codex") return { code: 127, stdout: "", stderr: "" };
      if (fails) throw new Error("timeout");
      const limits = [{ kind: "weekly_all", group: "weekly", percent, resets_at: "2027-01-01T14:00:00Z" }];
      return { code: 0, stdout: JSON.stringify({ response: { subtype: "success", response: { subscription_type: "max", rate_limits_available: true, rate_limits: { limits } } } }), stderr: "" };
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
  const view = new Usage();
  view.init(null, cx);
  await flush();
  return {
    view,
    async after(ms: number) {
      now += ms;
      setSystemTime(new Date(now));
      view.tick(cx);
      await flush();
    },
  };
}

const command = async (name: string) => {
  commands.shift()?.(name);
  await flush();
};
const popup = () => {
  given = { role: "limits", overlay: "o1" };
  const view = new Usage();
  view.init(null, makeCx());
  return view.render() as Node;
};

describe("the worker", () => {
  test("asks both when the window opens and every 5 minutes, and shares what it read", async () => {
    const worker = await start();
    expect(asked).toEqual(["claude", "codex"]);
    expect(Object.keys(shared["usage.state"])).toEqual(["claude"]);
    await worker.after(4 * MINUTE);
    expect(asked).toHaveLength(2);
    await worker.after(MINUTE);
    expect(asked).toHaveLength(4);
  });

  test("asks nothing while hidden, and at once on showing again when the reading is old", async () => {
    const worker = await start();
    visible = false;
    await worker.after(60 * MINUTE);
    expect(asked).toHaveLength(2);
    visible = true;
    await worker.after(2000);
    expect(asked).toHaveLength(4);
    visible = false;
    await worker.after(MINUTE);
    visible = true;
    await worker.after(2000);
    expect(asked).toHaveLength(4);
  });

  test("on Off it asks and tells nothing, and starts when a place is chosen", async () => {
    place = "off";
    percent = 95;
    const worker = await start();
    await worker.after(10 * MINUTE);
    expect([asked, notices]).toEqual([[], []]);
    place = "rail";
    await worker.after(2000);
    expect(asked).toHaveLength(2);
    expect(notices).toHaveLength(1);
  });

  test("a check starts nothing", async () => {
    checking = true;
    await start();
    expect([asked, commands]).toEqual([[], []]);
  });

  test("a failed reading keeps the last one", async () => {
    const worker = await start();
    fails = true;
    await worker.after(5 * MINUTE);
    expect(shared["usage.state"].claude).toMatchObject({ readAt: START, problem: "Claude didn't answer", limits: [{ percent: 8 }] });
  });

  test("tells once, also after a restart, and the toast opens the popup", async () => {
    percent = 78;
    const worker = await start();
    expect(notices).toEqual([{ title: "Claude's weekly limit is at 78%", body: "Renews in 4d 10h", level: "warning", action: { name: "usage.show" } }]);
    await worker.after(5 * MINUTE);
    await start();
    expect(notices).toHaveLength(1);
    await command("show");
    expect(overlays).toEqual([{ mod: "usage", kind: "popup", width: 300, height: 120, props: { role: "limits" } }]);
  });

  test("reads again when asked, saying so meanwhile, and a reading cut by a reload isn't left on", async () => {
    await start();
    commands.shift()?.("read");
    await Promise.resolve();
    await flush();
    expect(asked).toHaveLength(4);
    expect(shared["usage.state"].reading).toBeUndefined();
    shared["usage.state"].reading = true;
    checking = false;
    visible = false;
    await start();
    expect(shared["usage.state"].reading).toBe(false);
  });
});

test("on Off, asking for a reading does nothing", async () => {
  await start();
  place = "off";
  await command("read");
  expect(asked).toHaveLength(2);
  expect(shared["usage.state"].reading).toBeUndefined();
});

describe("the popup", () => {
  test("names each program, its plan and its limits, and when it was read", async () => {
    const worker = await start();
    await worker.after(2 * MINUTE);
    const root = popup();
    expect(texts(root)).toEqual(["Claude", "max", "Week", "renews in 4d 9h", "8%", "Read 2m ago"]);
    click(byKey(root, "usage-read"));
    expect(runs).toEqual(["usage.read"]);
    expect(asked).toHaveLength(2);
  });

  test("a failed reading says why, and dims once old", async () => {
    const worker = await start();
    fails = true;
    await worker.after(20 * MINUTE);
    const root = popup();
    expect(texts(root)).toContain("Claude didn't answer");
    expect(own(byKey(root, "usage-claude-weekly_all"), "opacity")).toEqual([[0.5]]);
  });

  test("while reading, and on Off, there is no button", async () => {
    await start();
    shared["usage.state"].reading = true;
    expect(texts(popup())).toContain("Reading…");
    expect(walk(popup()).some((node) => node.key === "usage-read")).toBe(false);
    shared["usage.state"].reading = false;
    place = "off";
    expect(texts(popup())).toContain("Off in Settings › Look");
  });
});
