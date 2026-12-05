import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repo } from "./helpers";

import { RANK } from "../lib/urgency.js";

const {
  activity,
  arrange,
  crowdedTabs,
  groupsOf,
  helpersFolded,
  keepFold,
  kidStatus,
  loadSteps,
  machineOf,
  needsHelp,
  needsYou,
  pruneFolds,
  noteScreen,
  QUIET_MS,
  READ_MS,
  readScreens,
  rowTip,
  saveSteps,
  screenPlan,
  screenPrint,
  screenStuck,
  sectionsOf,
  settlePins,
  sortOf,
  stepOf,
  STUCK_MS,
  subTree,
  trackSteps,
  waitsOnHelpers,
  withPending,
} = await import("../mods/agent-list/logic.js");

describe("sections and groups", () => {
  const rank = (pairs: [string, string][]) => new Map(pairs.map(([address, status]) => [address, RANK[status as keyof typeof RANK]]));

  test("sections follow urgency, pinned first, and leave the empty ones out", () => {
    const rows = [{ address: "p", pinned: true }, { address: "b" }, { address: "w" }, { address: "i" }];
    const urgency = rank([["p", "idle"], ["b", "blocked"], ["w", "working"], ["i", "idle"]]);
    expect(sectionsOf(rows, urgency).map((section: { id: string; rows: { address: string }[] }) => [section.id, section.rows.map((row) => row.address)])).toEqual([
      ["pinned", ["p"]],
      ["blocked", ["b"]],
      ["working", ["w"]],
      ["idle", ["i"]],
    ]);
  });

  test("groups keep the order spaces first appear in, without the pinned, with each group's most urgent status", () => {
    const rows = [{ address: "p", pinned: true, space: "s1" }, { address: "a", space: "s2", space_name: "api" }, { address: "b", space: "s1", space_name: "web" }, { address: "c", space: "s2", space_name: "api" }];
    const urgency = rank([["a", "idle"], ["b", "working"], ["c", "done"]]);
    expect(groupsOf(rows, urgency).map((group: { space: string; name: string; urgent: string; rows: { address: string }[] }) => [group.space, group.name, group.urgent, group.rows.map((row) => row.address)])).toEqual([
      ["s2", "api", "done", ["a", "c"]],
      ["s1", "web", "working", ["b"]],
    ]);
  });
});

describe("helpers' folds", () => {
  test("a fold someone chose wins over Look's start, and Look decides otherwise", () => {
    expect(helpersFolded("a", {}, "folded")).toBe(true);
    expect(helpersFolded("a", {}, "shown")).toBe(false);
    expect(helpersFolded("a", {}, undefined)).toBe(false);
    expect(helpersFolded("a", keepFold({}, "a", false, 1), "folded")).toBe(false);
  });

  test("a helper that needs you is one blocked, or one in error", () => {
    const listed = new Map();
    expect(needsHelp([{ terminal: { address: "k", status: "working" } }], listed)).toBe(false);
    expect(needsHelp([{ terminal: { address: "k", status: "blocked" } }], listed)).toBe(true);
    expect(needsHelp([{ terminal: { address: "k", status: "error" } }], listed)).toBe(true);
  });

  test("folds of agents gone for 30 days are forgotten, and listed ones keep theirs", () => {
    const day = 86400000;
    const folds = { a: { folded: true, at: 0 }, b: { folded: true, at: 0 }, c: { folded: false, at: 20 * day } };
    const kept = pruneFolds(folds, new Set(["a"]), 31 * day);
    expect(Object.keys(kept).sort()).toEqual(["a", "c"]);
    expect(pruneFolds({ c: { folded: false, at: 20 * day } }, new Set(), 21 * day)).toEqual({ c: { folded: false, at: 20 * day } });
  });
});

describe("pins", () => {
  test("a pin waits until Herdr reports it, and goes with its agent", () => {
    const pending = { a: true, b: false, gone: true };
    expect(settlePins(pending, [{ address: "a", pinned: false }, { address: "b", pinned: false }])).toEqual({ a: true });
    const same = { a: true };
    expect(settlePins(same, [{ address: "a", pinned: false }])).toBe(same);
  });

  test("the list shows a pending pin as it will be", () => {
    expect(withPending([{ address: "a", pinned: false }, { address: "b", pinned: true }], { a: true }).map((agent: { pinned: boolean }) => agent.pinned)).toEqual([true, true]);
  });
});

test("a row's tooltip joins what it has", () => {
  expect(rowTip({ space: "web", title: "Fix login", machine: null })).toBe("web · Fix login");
  expect(rowTip({ space: "web", title: "Fix login", machine: "vps" })).toBe("web · Fix login · vps");
});

type Agent = { address: string; status: string; pinned?: boolean; seq: number; tab?: string };

const agent = (address: string, status: string, over: Partial<Agent> = {}): Agent => ({ address, status, pinned: false, seq: 0, tab: "tab", ...over });
const kid = (address: string, parent: string, status = "working", over: Record<string, unknown> = {}) => ({ address, parent, status, state: "live", ...over });
const never = () => 0;
const addresses = (rows: Agent[]) => rows.map((row) => row.address);

describe("tabs", () => {
  test("tabs with more than one agent are crowded", () => {
    expect([...crowdedTabs([agent("a", "idle", { tab: "x" }), agent("b", "idle", { tab: "x" }), agent("c", "idle", { tab: "y" })])]).toEqual(["x"]);
  });
});

describe("where it runs", () => {
  test("an agent on another machine names it", () => {
    expect(machineOf("vps/t7")).toBe("vps");
    expect(machineOf("t7")).toBeNull();
  });
});

describe("sub-agents", () => {
  test("hang under their parent depth first, with the tree's lines", () => {
    const all = [kid("k1", "a"), kid("k2", "a"), kid("k3", "k1"), kid("gone", "a", "idle", { state: "exited" })];
    expect(subTree(all, "a").map((row: { terminal: { address: string }; lines: string[] }) => [row.terminal.address, row.lines])).toEqual([
      ["k1", ["├"]],
      ["k3", ["│", "└"]],
      ["k2", ["└"]],
    ]);
  });

  test("one without a pane counts an error as blocked and is never done, one with a pane keeps its own state", () => {
    const listed = new Map([["kept", "done"]]);
    expect(kidStatus({ address: "x", status: "error" }, listed)).toBe("blocked");
    expect(kidStatus({ address: "x", status: "done" }, listed)).toBe("idle");
    expect(kidStatus({ address: "kept", status: "working" }, listed)).toBe("done");
  });
});

describe("order", () => {
  test("by priority: most urgent first, then the latest change, then the newest", () => {
    const list = [agent("idle", "idle"), agent("old-work", "working", { seq: 1 }), agent("new-work", "working", { seq: 2 }), agent("blocked", "blocked"), agent("done", "done")];
    expect(addresses(arrange(list, [], { sort: "priority", since: never }).rows)).toEqual(["blocked", "done", "new-work", "old-work", "idle"]);
    const since = (a: Agent) => (a.address === "old-work" ? 5 : 1);
    expect(addresses(arrange(list, [], { sort: "priority", since }).rows)).toEqual(["blocked", "done", "old-work", "new-work", "idle"]);
  });

  test("a parent takes its most urgent sub-agent's place, and a helper's done doesn't pull it up", () => {
    const list = [agent("working", "working"), agent("parent", "idle")];
    expect(addresses(arrange(list, [kid("k", "parent", "error")], { sort: "priority", since: never }).rows)).toEqual(["parent", "working"]);
    expect(addresses(arrange(list, [kid("k", "parent", "done")], { sort: "priority", since: never }).rows)).toEqual(["working", "parent"]);
  });

  test("grouped by space keeps the app's order, which already keeps a space's agents together", () => {
    const list = [agent("a1", "idle"), agent("a2", "blocked"), agent("b1", "working")];
    expect(addresses(arrange(list, [], { sort: "grouped", since: never }).rows)).toEqual(["a1", "a2", "b1"]);
  });

  test("pinned agents come first in either order", () => {
    const list = [agent("blocked", "blocked"), agent("pinned", "idle", { pinned: true })];
    expect(addresses(arrange(list, [], { sort: "priority", since: never }).rows)).toEqual(["pinned", "blocked"]);
    expect(addresses(arrange(list, [], { sort: "grouped", since: never }).rows)).toEqual(["pinned", "blocked"]);
  });

  test("a kept sub-agent shows under its parent, not as a row of its own, unless pinned or the sidebar is folded", () => {
    const list = [agent("parent", "working"), agent("kept", "idle")];
    const all = [kid("kept", "parent", "idle")];
    expect(addresses(arrange(list, all, { sort: "grouped", since: never }).rows)).toEqual(["parent"]);
    expect(addresses(arrange([list[0], { ...list[1], pinned: true }], all, { sort: "grouped", since: never }).rows)).toEqual(["kept", "parent"]);
    expect(addresses(arrange(list, all, { sort: "grouped", since: never, narrow: true }).rows)).toEqual(["parent", "kept"]);
  });

  test("an unknown sort is priority", () => {
    expect(sortOf("grouped").id).toBe("grouped");
    expect(sortOf(undefined).id).toBe("priority");
    expect(sortOf("other").id).toBe("priority");
  });
});

describe("counts", () => {
  test("needs you counts the rows waiting on the person, their sub-agents included", () => {
    const list = [agent("a", "blocked"), agent("b", "working"), agent("c", "idle")];
    const { rows, urgency } = arrange(list, [kid("k", "b", "blocked")], { sort: "priority", since: never });
    expect(needsYou(rows, urgency)).toBe(2);
    expect(urgency.get("c")).toBe(RANK.idle);
  });
});

test("logic.js imports nothing from the app, only lib's pure modules", () => {
  const imports = [...readFileSync(join(repo, "mods/agent-list/logic.js"), "utf8").matchAll(/from "([^"]+)"/g)].map((match) => match[1]);
  expect(imports).toEqual(["../../lib/agent-since.js", "../../lib/urgency.js"]);
});

describe("what an agent is doing", () => {
  test("the step is the report's msg on one line, or nothing", () => {
    expect(stepOf({ report: { app: "claude-code", state: "working", msg: "  Running   the tests\n  again " } })).toBe("Running the tests again");
    expect(stepOf({ report: { app: "claude-code", state: "working" } })).toBeNull();
    expect(stepOf({ report: { msg: "   " } })).toBeNull();
    expect(stepOf({ report: { msg: 3 } })).toBeNull();
    expect(stepOf(undefined)).toBeNull();
  });

  test("a step is stamped when it or the status changes, and kept while both stay", () => {
    const first = trackSteps({}, [{ address: "t1", status: "working", step: "Reading files" }], 1000);
    expect(first).toEqual({ steps: { t1: { k: "working|Reading files", at: 1000 } }, dirty: true });
    const same = trackSteps(first.steps, [{ address: "t1", status: "working", step: "Reading files" }], 5000);
    expect(same.dirty).toBe(false);
    expect(same.steps).toBe(first.steps);
    expect(trackSteps(first.steps, [{ address: "t1", status: "working", step: "Running tests" }], 6000).steps.t1).toEqual({ k: "working|Running tests", at: 6000 });
    expect(trackSteps(first.steps, [{ address: "t1", status: "idle", step: null }], 7000).steps.t1).toEqual({ k: "idle|", at: 7000 });
  });

  test("a gone agent's stamp is forgotten after a day", () => {
    const steps = { gone: { k: "working|x", at: 0 }, recent: { k: "working|y", at: 50_000_000 } };
    expect(Object.keys(trackSteps(steps, [], 86_400_001).steps)).toEqual(["recent"]);
  });

  test("only a working agent with a step shows it, fresh, quiet after 3 minutes and stuck after 15", () => {
    expect(activity({ status: "idle", step: "x", at: 0, now: 1 })).toBeNull();
    expect(activity({ status: "working", step: null, at: 0, now: 1 })).toBeNull();
    expect(activity({ status: "working", step: "Reading", at: 0, now: QUIET_MS - 1 })).toEqual({ line: "Reading", at: 0, tone: "fresh" });
    expect(activity({ status: "working", step: "Reading", at: 0, now: QUIET_MS })?.tone).toBe("quiet");
    expect(activity({ status: "working", step: "Reading", at: 0, now: STUCK_MS })?.tone).toBe("stuck");
    expect(QUIET_MS).toBe(180_000);
    expect(STUCK_MS).toBe(900_000);
  });

  test("the stamps round-trip through storage and a broken value reads as none", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
    saveSteps({ t1: { k: "working|x", at: 1 } }, storage);
    expect(loadSteps(storage)).toEqual({ t1: { k: "working|x", at: 1 } });
    store.set("steps", "[1]");
    expect(loadSteps(storage)).toEqual({});
  });
});

describe("a stuck agent or one that waits", () => {
  const minute = 60_000;
  const helper = (address: string, parent: string, status: string | null, state = "live") => ({ address, parent, status, state });

  test("an agent waits while a live helper, or a helper's helper, works or needs the person", () => {
    expect(waitsOnHelpers([helper("k", "a", "working")], "a")).toBe(true);
    expect(waitsOnHelpers([helper("k", "a", "idle"), helper("g", "k", "working")], "a")).toBe(true);
    expect(waitsOnHelpers([helper("k", "a", "blocked")], "a")).toBe(true);
    expect(waitsOnHelpers([helper("k", "a", "error")], "a")).toBe(true);
    expect(waitsOnHelpers([helper("k", "a", "idle"), helper("d", "a", "done")], "a")).toBe(false);
    expect(waitsOnHelpers([helper("k", "a", "working", "finished")], "a")).toBe(false);
    expect(waitsOnHelpers([helper("k", "a", null)], "a")).toBe(false);
    expect(waitsOnHelpers([helper("k", "a", null)], "a", new Map([["k", "working"]]))).toBe(true);
  });

  test("a step left alone while its helpers work stays quiet, never stuck", () => {
    expect(activity({ status: "working", step: "Waiting for review", at: 0, now: STUCK_MS, waiting: true })?.tone).toBe("quiet");
    expect(activity({ status: "working", step: "Waiting for review", at: 0, now: STUCK_MS, waiting: false })?.tone).toBe("stuck");
  });

  const spinner = (clock: string, glyph: string, tokens: string) =>
    ["● Reading the plan", "", `${glyph} Cogitating… (${clock} · ↓ ${tokens} tokens · esc to interrupt)`, "", "─".repeat(20), "❯ ", "─".repeat(20), "  ⏵⏵ auto mode on · 1 shell · ↓ to manage"].join("\n");

  test("a screen's print leaves out the spinner's glyph, its word and every clock, and keeps the token count", () => {
    expect(screenPrint(spinner("12s", "✻", "4.2k"))).toBe(screenPrint(spinner("2m 13s", "✶", "4.2k")));
    expect(screenPrint(spinner("1h 2m 3s", "·", "4.2k"))).toBe(screenPrint(spinner("12s", "✢", "4.2k")));
    expect(screenPrint(spinner("12s", "✻", "4.2k"))).not.toBe(screenPrint(spinner("13s", "✻", "4.3k")));
    expect(screenPrint(spinner("12s", "✻", "4.2k"))).toContain("( · ↓ 4.2k tokens · esc to interrupt)");
    expect(screenPrint("◯ review-round  ░░░░  0/8 · 8m29s · ↓ 1.4m tokens")).toBe("review-round ░░░░ 0/8 · · ↓ 1.4m tokens");
    expect(screenPrint("⠋ Working (1m 05s • esc to interrupt)")).toBe(screenPrint("⠙ Working (1m 06s • esc to interrupt)"));
    expect(screenPrint("elapsed 01:42")).toBe(screenPrint("elapsed 01:43"));
    expect(screenPrint("built in 250ms")).toBe("built in 250ms");
  });

  test("an empty or failed read has no print", () => {
    expect(screenPrint("")).toBeNull();
    expect(screenPrint("  \n \n")).toBeNull();
    expect(screenPrint(null)).toBeNull();
  });

  test("a screen is stuck once the same print has been seen across 15 minutes, for the same working stamp", () => {
    let screen = noteScreen(undefined, "a", 100, 1000);
    expect(screen).toEqual({ since: 100, print: "a", from: 1000, seen: 1000, read: 1000 });
    screen = noteScreen(screen, "a", 100, 1000 + STUCK_MS - 1);
    expect(screenStuck(screen, 100)).toBe(false);
    screen = noteScreen(screen, "a", 100, 1000 + STUCK_MS);
    expect(screenStuck(screen, 100)).toBe(true);
    expect(screenStuck(screen, 200)).toBe(false);
    expect(screenStuck(noteScreen(screen, "b", 100, 1000 + STUCK_MS + minute), 100)).toBe(false);
    expect(noteScreen(screen, "a", 200, 5000)).toEqual({ since: 200, print: "a", from: 5000, seen: 5000, read: 5000 });
    expect(screenStuck(undefined, undefined)).toBe(false);
  });

  test("a failed read only notes the try: it neither moves nor proves the screen", () => {
    const screen = noteScreen(undefined, "a", 100, 1000);
    expect(noteScreen(screen, null, 100, 2000)).toEqual({ since: 100, print: "a", from: 1000, seen: 1000, read: 2000 });
    expect(noteScreen(undefined, null, 100, 2000)).toEqual({ since: 100, print: null, from: null, seen: null, read: 2000 });
    expect(screenStuck(noteScreen(screen, null, 100, 1000 + STUCK_MS), 100)).toBe(false);
  });

  test("a working agent with no step gets the stuck mark only when its screen is stuck and no helper works", () => {
    const stuck = { since: 0, print: "a", from: minute, seen: minute + STUCK_MS, read: minute + STUCK_MS };
    expect(activity({ status: "working", step: null, at: 0, now: 20 * minute, screen: stuck })).toEqual({ line: null, at: 0, tone: "stuck" });
    expect(activity({ status: "working", step: null, at: 0, now: 20 * minute, screen: stuck, waiting: true })).toBeNull();
    expect(activity({ status: "working", step: null, at: 5, now: 20 * minute, screen: stuck })).toBeNull();
    expect(activity({ status: "working", step: null, at: 0, now: 20 * minute, screen: { ...stuck, seen: minute } })).toBeNull();
    expect(activity({ status: "idle", step: null, at: 0, now: 20 * minute, screen: stuck })).toBeNull();
  });

  test("only working rows with no step, quiet for 3 minutes and waiting on no helper, are read, once a minute", () => {
    const agents = [
      { address: "quiet", status: "working" },
      { address: "fresh", status: "working" },
      { address: "step", status: "working" },
      { address: "idle", status: "idle" },
      { address: "parent", status: "working" },
      { address: "unstamped", status: "working" },
    ];
    const terminals = [{ address: "step", report: { msg: "Reading" } }, helper("k", "parent", "working")];
    const now = 10 * minute;
    const at = now - QUIET_MS;
    const steps = { quiet: { at }, fresh: { at: now - QUIET_MS + 1 }, step: { at: 0 }, idle: { at: 0 }, parent: { at: 0 } };
    expect(screenPlan(agents, terminals, steps, {}, now)).toEqual({ screens: {}, due: [{ address: "quiet", at }] });
    const read = { since: at, print: "x", from: now - 1000, seen: now - 1000, read: now - 1000 };
    expect(screenPlan(agents, terminals, steps, { quiet: read }, now)).toEqual({ screens: { quiet: read }, due: [] });
    const dueAt = (when: number) => screenPlan(agents, terminals, steps, { quiet: read }, when).due.map((row: { address: string }) => row.address);
    expect(dueAt(now + READ_MS - 1001)).not.toContain("quiet");
    expect(dueAt(now + READ_MS - 1000)).toContain("quiet");
    const old = { ...read, since: 1 };
    expect(screenPlan(agents, terminals, steps, { quiet: old, idle: read, gone: read }, now)).toEqual({ screens: {}, due: [{ address: "quiet", at }] });
    expect(READ_MS).toBe(60_000);
  });

  test("reads go through the reader handed in, and one that throws counts as a failed read", async () => {
    const asked: string[] = [];
    const read = async (address: string) => {
      asked.push(address);
      if (address === "b") throw new Error("gone");
      return spinner("12s", "✻", "1k");
    };
    const next = await readScreens({ keep: { since: 1 } }, [{ address: "a", at: 5 }, { address: "b", at: 6 }], read, 1000);
    expect(asked).toEqual(["a", "b"]);
    expect(next.keep).toEqual({ since: 1 });
    expect(next.a).toMatchObject({ since: 5, from: 1000, seen: 1000, read: 1000 });
    expect(next.a.print).toBe(screenPrint(spinner("12s", "✻", "1k")));
    expect(next.b).toEqual({ since: 6, print: null, from: null, seen: null, read: 1000 });
  });
});
