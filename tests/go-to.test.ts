import { describe, expect, test } from "bun:test";
import { answer, canApprove, questionOf, requestOf, sameScreen, tailOf } from "../mods/go-to/ask.js";
import { firstKey, helpersOf, keepKey, moveKey, nextToAnswer, pickable, rowsOf, windowOf } from "../mods/go-to/rows.js";

type Row = Record<string, any>;
const agent = (address: string, status: string, since: number, more: Row = {}): Row => ({ address, pane: `p-${address}`, space: "s1", space_name: "nuoh", tab: `t-${address}`, status, since, program: { name: "Claude Code" }, title: address, pane_name: null, ...more });
const tab = (id: string, name = id): Row => ({ id, name });
const AGENTS = [agent("w", "working", 5), agent("new", "blocked", 90), agent("old", "blocked", 10), agent("d", "done", 1), agent("i", "idle", 2)];
const SPACES = [
  { id: "s1", name: "nuoh", machine: null, tabs: [...AGENTS.map((one) => tab(one.tab)), tab("shell", "logs")] },
  { id: "s2", name: "site", machine: "vps", tabs: [tab("web", "server")] },
];
const list = (more: Row = {}): Row[] =>
  rowsOf({ agents: AGENTS, terminals: [], spaces: SPACES, machines: ["vps"], since: (one: Row) => one.since, titleOf: (one: Row) => one.title, tabTitleOf: (one: Row) => one.name, ...more } as never);
const keysOf = (rows: Row[]) => rows.map((row) => row.key);

describe("the list", () => {
  test("those that need you come first, the longest wait on top, then the rest and what is new", () => {
    expect(keysOf(list())).toEqual(["head blocked", "agent old", "agent new", "head done", "agent d", "head working", "agent w", "head tabs", "tab shell", "tab web", "head idle", "new-tab", "new-space", "new-space vps"]);
  });

  test("idle agents are folded until opened, or found by typing", () => {
    expect(keysOf(list({ idleOpen: true }))).toContain("agent i");
    expect(keysOf(list({ filter: "i nuoh" }))).toContain("agent i");
    expect(list().find((row) => row.key === "head idle")).toMatchObject({ count: 1, open: false, pick: true });
  });

  test("typing takes words in any order over the title, space, tab, program and machine", () => {
    expect(keysOf(list({ filter: "vps server" }))).toEqual(["head tabs", "tab web"]);
    expect(keysOf(list({ filter: "claude OLD" }))).toEqual(["head blocked", "agent old"]);
    expect(keysOf(list({ filter: "new space" }))).toEqual(["new-space", "new-space vps"]);
    expect(list({ filter: "zzz" })).toEqual([]);
  });

  test("a helper without a pane that is blocked is listed under its agent's space", () => {
    const terminals = [
      { address: "h1", state: "live", status: "blocked", parent: "h0", status_ms: 3, title: "helper", program: { name: "Codex" } },
      { address: "h0", state: "live", status: "working", parent: "w" },
      { address: "h2", state: "live", status: "working", parent: "w" },
      { address: "h3", state: "live", status: "blocked", parent: "nobody" },
      { address: "h4", state: "finished", status: "blocked", parent: "w" },
      { address: "old", state: "live", status: "blocked" },
    ];
    expect(helpersOf(terminals, AGENTS)).toMatchObject([{ address: "h1", pane: null, space: "s1", tab: "t-w", since: 3 }]);
    const rows = list({ terminals });
    expect(keysOf(rows).slice(0, 2)).toEqual(["head blocked", "agent h1"]);
    expect(rows[1].tab).toBeNull();
  });
});

describe("the selection", () => {
  test("opens on the longest wait, then the longest done, then the tab the person is in", () => {
    expect(firstKey(list(), "shell")).toBe("agent old");
    expect(firstKey(list({ agents: AGENTS.filter((one) => one.status !== "blocked") }), "shell")).toBe("agent d");
    expect(firstKey(list({ agents: [AGENTS[0]] }), "web")).toBe("tab web");
    expect(firstKey([], "web")).toBeNull();
  });

  test("the arrows wrap and pass over the headings, but not the fold", () => {
    const rows = list();
    expect(moveKey(rows, "agent new", 1)).toBe("agent d");
    expect(moveKey(rows, "tab web", 1)).toBe("head idle");
    expect(moveKey(rows, "agent old", -1)).toBe("new-space vps");
    expect(moveKey([], "x", 1)).toBeNull();
  });

  test("it stays on its row while the list changes, and takes the place of one that left", () => {
    const before = list();
    const after = list({ agents: AGENTS.filter((one) => one.address !== "old") });
    expect(keepKey(after, before, "tab web")).toBe("tab web");
    expect(keepKey(after, before, "agent old")).toBe("agent new");
    expect(keepKey([], before, "agent old")).toBeNull();
  });

  test("after an answer it goes to the next that needs you and wasn't answered", () => {
    expect(nextToAnswer(list(), (one: string) => one === "old")).toBe("agent new");
    expect(nextToAnswer(list(), () => true)).toBeNull();
  });
});

describe("the part of the list drawn", () => {
  const rows = list({ idleOpen: true });

  test("only what fits, scrolled just enough for the selection, with the first row's heading", () => {
    const height = 120;
    const first = windowOf(rows, { scroll: 0, height, key: "agent old" });
    expect(first.scroll).toBe(0);
    expect(first.shown.map(({ row }: Row) => row.key)).toEqual(["head blocked", "agent old", "agent new"]);
    const last = windowOf(rows, { scroll: 0, height, key: "new-space vps" });
    expect(last.scroll).toBe(last.total - height);
    expect(windowOf(rows, { scroll: last.scroll, height, key: "agent old" }).scroll).toBe(0);
  });

  test("a wheel can't leave its ends, and a short list doesn't scroll", () => {
    expect(windowOf(rows, { scroll: -50, height: 120 }).scroll).toBe(0);
    expect(windowOf(rows, { scroll: 9999, height: 120 }).scroll).toBe(windowOf(rows, { scroll: 0, height: 120 }).total - 120);
    expect(windowOf(pickable(rows).slice(0, 1), { scroll: 40, height: 120 }).scroll).toBe(0);
  });
});

const waiting = (kind: string | null, msg: string | null, more: Row = {}): Row => ({ address: "a", state: "live", status: "blocked", turn: 2, report: { kind, msg }, ...more });
const SCREEN = " Bash command\n\n────────\n│ git push │\n Do you want to proceed?\n ❯ 1. Yes\n   2. No\n\n Esc to cancel\n";

describe("what an agent asks", () => {
  test("its own words, or what kind of wait it is", () => {
    expect(questionOf(requestOf(waiting("permission", "approve Bash:\n git push")), "blocked")).toBe("Approve Bash: git push");
    expect(questionOf(requestOf(waiting("question", "answer: Which one? (A · B)")), "blocked")).toBe("Which one? (A · B)");
    expect(questionOf(requestOf(waiting("question", null)), "blocked")).toBe("Asks you to choose");
    expect(questionOf(requestOf(waiting(null, null)), "blocked")).toBe("Waits for you");
    expect(questionOf(null, "done")).toBe("Finished");
    expect(questionOf(null, "working")).toBeNull();
  });

  test("only a live terminal that is blocked has a request, a new one for each turn or change", () => {
    expect(requestOf(waiting("permission", "x", { status: "working" }))).toBeNull();
    expect(requestOf(waiting("permission", "x", { state: "finished" }))).toBeNull();
    expect(requestOf(undefined)).toBeNull();
    const key = (more: Row, seq: number) => requestOf(waiting("permission", "x", more), seq)?.key;
    expect(new Set([key({}, 1), key({ turn: 3 }, 1), key({}, 2)]).size).toBe(3);
  });

  test("the end of its screen, without blank lines, rules and frames", () => {
    expect(tailOf(SCREEN)).toEqual([" Bash command", "git push", " Do you want to proceed?", " ❯ 1. Yes", "   2. No", " Esc to cancel"]);
    expect(tailOf(SCREEN, 2)).toEqual(["   2. No", " Esc to cancel"]);
    expect(tailOf(null)).toEqual([]);
  });

  test("a running clock isn't a change, another option chosen is", () => {
    expect(sameScreen(["waiting 12s", "❯ 1. Yes"], ["waiting 1m", "❯ 1. Yes"])).toBe(true);
    expect(sameScreen(["❯ 1. Yes", "  2. No"], ["  1. Yes", "❯ 2. No"])).toBe(false);
    expect(sameScreen(["rm file1"], ["rm file2"])).toBe(false);
  });

  test("Approve is for a permission, or an agent that doesn't say, with its screen read", () => {
    const can = (kind: string | null, lines: string[] | null) => canApprove(requestOf(waiting(kind, "x")), lines as never);
    expect([can("permission", ["y"]), can(null, ["y"])]).toEqual([true, true]);
    expect([can("question", ["y"]), can("auth", ["y"]), can("permission", null), can("permission", [])]).toEqual([false, false, false, false]);
    expect(canApprove(null, ["y"] as never)).toBe(false);
  });
});

describe("answering", () => {
  const request = requestOf(waiting("permission", "approve Bash: git push"), 4) as { key: string };
  const lines = tailOf(SCREEN);

  async function reply(more: Row = {}) {
    const sent: string[][] = [];
    const io = { request: () => request, read: async () => SCREEN, send: async (...given: string[]) => (sent.push(given), true), ...more };
    return { result: await answer({ address: "a", key: request.key, lines, press: "enter" }, io as never), sent };
  }

  test("sends the key when the same request still shows", async () => {
    expect(await reply()).toEqual({ result: "sent", sent: [["a", "enter"]] });
  });

  test("sends nothing when it was answered, asks for something else, or its screen changed or can't be read", async () => {
    expect(await reply({ request: () => null })).toEqual({ result: "changed", sent: [] });
    expect(await reply({ request: () => ({ key: "other" }) })).toEqual({ result: "changed", sent: [] });
    expect(await reply({ read: async () => SCREEN.replace("❯ 1. Yes", "  1. Yes") })).toEqual({ result: "changed", sent: [] });
    expect(await reply({ read: async () => null })).toEqual({ result: "unread", sent: [] });
    let asked = 0;
    expect(await reply({ request: () => (asked++ === 0 ? request : null) })).toEqual({ result: "changed", sent: [] });
  });

  test("says when the key didn't go", async () => {
    expect((await reply({ send: async () => false })).result).toBe("failed");
  });
});
