import { beforeEach, describe, expect, test } from "bun:test";
import { herdr } from "./app-mocks";
import { parsePatch } from "../mods/changes/diff.js";
import { findNote, findOld, linesLabel, messageOf, numbered, spanOf, wrapText } from "../mods/changes/notes.js";

const { agentsAt, pickAgent, sendTo } = await import("../lib/send-to-agent.js");

const lines = (...texts: string[]) => numbered(texts);
const note = (code: string[], from: number, more = {}) => ({ id: "n", path: "a.ts", side: "new", from, code, before: null, after: null, text: "Why?", ...more }) as any;

describe("finding a note's line again", () => {
  test("it follows its text up and down", () => {
    expect(findNote(lines("a", "b", "c"), note(["b"], 2))).toBe(2);
    expect(findNote(lines("x", "y", "a", "b", "c"), note(["b", "c"], 2))).toBe(4);
    expect(findNote(lines("a", "c"), note(["b"], 2))).toBeNull();
    expect(findNote([], note(["b"], 2))).toBeNull();
  });

  test("among equal lines its neighbors tell, then its own number, else it is lost", () => {
    const brace = (from: number, before: string | null, after: string | null) => note(["}"], from, { before, after });
    expect(findNote(lines("one", "}", "two", "}", "three"), brace(9, "two", "three"))).toBe(4);
    expect(findNote(lines("x", "}", "y", "x", "}", "y"), brace(5, "x", "y"))).toBe(5);
    expect(findNote(lines("x", "}", "y", "x", "}", "y"), brace(9, "x", "y"))).toBeNull();
    expect(findNote(lines("x", "}", "y", "}"), brace(4, null, null))).toBe(4);
  });

  test("a removed line is found in any of the file's diffs", () => {
    const patch = parsePatch("diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -4,3 +4,2 @@\n a\n-gone\n b\n");
    expect(findOld([parsePatch(""), patch], note(["gone"], 9, { side: "old" }))).toBe(5);
    expect(findOld([], note(["gone"], 9, { side: "old" }))).toBeNull();
    const span = spanOf(patch.hunks[0].lines, { side: "old", from: 5, to: 5 });
    expect(span).toEqual({ side: "old", from: 5, to: 5, code: ["gone"], before: "a", after: "b" });
  });

  test("a span stops where the lines stop following each other", () => {
    const some = [1, 2, 9].map((no) => ({ mark: " ", old: no, next: no, text: `l${no}` }));
    expect(spanOf(some, { side: "new", from: 1, to: 9 })).toMatchObject({ from: 1, to: 2, code: ["l1", "l2"], after: null });
  });
});

describe("the message", () => {
  test("each note gives its file, line, code and text, and says when it is outdated", () => {
    const text = messageOf([{ ...note(["b", "c"], 2), line: 7 }, { ...note(["old"], 3, { side: "old", text: "Keep it" }), line: null }], { branch: "feat/x" });
    expect(text).toBe("Review notes on feat/x: 2 notes.\n\n1. a.ts:7-8\n```\nb\nc\n```\nWhy?\n\n2. a.ts:3 (removed code; outdated: this code is no longer in the file as quoted)\n```\nold\n```\nKeep it");
  });

  test("code with a fence gets a longer one, and long code is cut", () => {
    expect(messageOf([{ ...note(["```sh"], 1), line: 1 }], { branch: null })).toContain("\n````\n```sh\n````\n");
    expect(messageOf([{ ...note(Array.from({ length: 50 }, (_, i) => `l${i}`), 1), line: 1 }], { branch: null })).toContain("l39\n… 10 more lines\n");
  });

  test("labels and wrapping", () => {
    expect([linesLabel(3, 1), linesLabel(3, 2), linesLabel(3, 2, "old")]).toEqual(["Line 3", "Lines 3–4", "Removed lines 3–4"]);
    expect(wrapText("one two three\n\nabcdefghijk", 8)).toEqual(["one two", "three", "", "abcdefgh", "ijk"]);
  });
});

describe("the agent", () => {
  const agents = [
    { address: "t1", pane: "p1", tab: "a", seq: 1 },
    { address: "t2", pane: "p2", tab: "b", seq: 5 },
    { address: "t3", pane: "p3", tab: "c", seq: 9 },
    { address: "vps/t4", pane: "p4", tab: "d", seq: 9 },
  ] as any[];
  const panes = [["p1", "/r"], ["p2", "/r/src"], ["p3", "/r/.worktrees/x"], ["p4", "/r"]].map(([pane, cwd]) => ({ pane, cwd })) as any[];
  const topOf = (cwd: string) => (cwd.startsWith("/r/.worktrees/x") ? "/r/.worktrees/x" : "/r");
  let sent: unknown[][];
  let answer: { code: number; stdout: string; stderr: string };

  beforeEach(() => {
    sent = [];
    answer = { code: 0, stdout: "", stderr: "" };
    herdr.exec = (async (...args: unknown[]) => (sent.push(args), answer)) as any;
  });

  test("the ones working in this checkout of this machine, the latest first", () => {
    expect(agentsAt({ agents, panes, on: null, root: "/r", topOf }).map((agent: any) => agent.address)).toEqual(["t2", "t1"]);
    expect(agentsAt({ agents, panes, on: "vps", root: "/r", topOf }).map((agent: any) => agent.address)).toEqual(["vps/t4"]);
  });

  test("the chosen one, else the one of the tab the person came from, else the latest", () => {
    const list = agentsAt({ agents, panes, on: null, root: "/r", topOf });
    expect(pickAgent(list, { chosen: "t1", tab: "b" }).address).toBe("t1");
    expect(pickAgent(list, { chosen: "gone", tab: "a" }).address).toBe("t1");
    expect(pickAgent(list, {}).address).toBe("t2");
    expect(pickAgent([], {})).toBeNull();
  });

  test("a blocked agent gets nothing, and a refusal is told in its last words", async () => {
    await expect(sendTo({ address: "t1", status: "blocked" }, "x", "notes")).rejects.toThrow(/waiting for your answer, and the notes would/);
    expect(sent).toEqual([]);
    await sendTo({ address: "t1", status: "done" }, "- x", "notes");
    expect(sent[0]?.slice(0, 2)).toEqual(["hc", ["send", "--", "t1", "- x"]]);
    answer = { code: 1, stdout: "", stderr: "a\nprogram is blocked\n" };
    await expect(sendTo({ address: "t1", status: "idle" }, "x", "notes")).rejects.toThrow("program is blocked");
  });
});
