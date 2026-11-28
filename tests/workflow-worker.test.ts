import { describe, expect, test } from "bun:test";
import { eventChanges, eventFields, eventMatches, expandFolder, FRESH_MS, holds, LATE_MS, LEASE_MS, lateNotice, matchName, missedNotice, newFiles, noticeFiles, POSTED_KEEP, remember, sortNotices, takeLease, triggersOf } from "../mods/workflow-worker/logic.js";

describe("the lease", () => {
  test("is free, mine, or someone else's until it runs out", () => {
    expect(takeLease(null, "a", 100)).toEqual({ owner: "a", until: 100 + LEASE_MS });
    expect(takeLease({ owner: "a", until: 200 }, "a", 150)).toEqual({ owner: "a", until: 150 + LEASE_MS });
    expect(takeLease({ owner: "b", until: 200 }, "a", 150)).toBeNull();
    expect(takeLease({ owner: "b", until: 200 }, "a", 201)).toEqual({ owner: "a", until: 201 + LEASE_MS });
    expect(holds({ owner: "b", until: 200 }, "a", 199)).toBe(false);
  });
});

describe("notices", () => {
  const notice = (id: string, at: number) => ({ id, title: "Brief", body: id, level: "info", node: "tell", at });

  test("shows the fresh ones in order, gathers the late ones, and drops the old and the posted", () => {
    const now = 10 * LATE_MS;
    const sorted = sortNotices([notice("b", now - 2), notice("a", now - 5), notice("late", now - FRESH_MS - 1), notice("old", now - LATE_MS - 1), notice("seen", now), notice("a", now - 5)], ["seen"], now);
    expect(sorted.show.map((one) => one.id)).toEqual(["a", "b"]);
    expect(sorted.late.map((one) => one.id)).toEqual(["late"]);
    expect(sorted.old.map((one) => one.id)).toEqual(["old"]);
  });

  test("the late ones come as one notification", () => {
    expect(lateNotice([notice("x", 1)])).toEqual({ title: "Brief", body: "x\n(sent while Herdr was closed)", level: "info" });
    expect(lateNotice([notice("x", 1), notice("y", 2), { ...notice("z", 3), title: "Nightly" }])).toEqual({ title: "3 workflow notifications", body: "Sent while Herdr was closed: Brief, Nightly", level: "info" });
  });

  test("remembers the newest posted ids, and reads only the runs' notices files", () => {
    const many = Array.from({ length: POSTED_KEEP }, (_, index) => `n${index}`);
    expect(remember(many, ["new"]).at(-1)).toBe("new");
    expect(remember(many, ["new"])).toHaveLength(POSTED_KEEP);
    expect(remember(["a", "b"], ["a"])).toEqual(["b", "a"]);
    expect(noticeFiles(["/runs/a-1/notices.json", "/runs/a-1/run.json", "/elsewhere/notices.json", "/runs/a-1/notices.json"], "/runs")).toEqual(["/runs/a-1/notices.json"]);
  });
});


describe("triggers", () => {
  const agent = (address: string, status: string, extra = {}) => ({ address, status, pane: `p-${address}`, title: "Review the login", space_name: "app", app: "claude-code", program: { key: "claude", name: "Claude Code" }, ...extra });

  test("lists the triggers of the workflows that parse, by workflow and step", () => {
    const workflow = { title: "Brief", nodes: [{ id: "start", start: {} }, { id: "morning", schedule: { at: ["09:00"] } }, { id: "say", run: ["echo"] }] };
    const found = triggersOf([{ name: "brief", workflow }, { name: "broken", workflow: null }], (node: { schedule?: unknown }) => Boolean(node.schedule));
    expect(found).toEqual([{ key: "brief/morning", name: "brief", title: "Brief", node: workflow.nodes[1] }]);
  });

  test("an agent that stops working finished, one that turns blocked needs you, and the first look sets the baseline", () => {
    const first = eventChanges(null, [agent("t1", "working")]);
    expect(first.changes).toEqual([]);
    const next = eventChanges(first.now, [agent("t1", "idle"), agent("t2", "blocked")]);
    expect(next.changes.map((change: { agent: { address: string }; kind: string }) => `${change.agent.address}:${change.kind}`)).toEqual(["t1:done", "t2:blocked"]);
    const looked = eventChanges(new Map([["t1", "done"], ["t2", "blocked"]]), [agent("t1", "idle"), agent("t2", "idle")]);
    expect(looked.changes.map((change: { agent: { address: string }; kind: string }) => `${change.agent.address}:${change.kind}`)).toEqual(["t2:idle"]);
  });

  test("an event matches its kind, program, folder and title, and never an agent a workflow started", () => {
    const change = { agent: agent("t1", "idle"), kind: "done" };
    expect(eventMatches({ on: ["done"] }, change, "/home/me/app", {}, "/home/me")).toBe(true);
    expect(eventMatches({ on: ["blocked"] }, change, "/home/me/app", {}, "/home/me")).toBe(false);
    expect(eventMatches({ on: ["done"], program: "claude" }, change, null, {}, "/home/me")).toBe(true);
    expect(eventMatches({ on: ["done"], program: "codex" }, change, null, {}, "/home/me")).toBe(false);
    expect(eventMatches({ on: ["done"], folder: "~/app" }, change, "/home/me/app/src", {}, "/home/me")).toBe(true);
    expect(eventMatches({ on: ["done"], folder: "~/app" }, change, "/home/me/apples", {}, "/home/me")).toBe(false);
    expect(eventMatches({ on: ["done"], title: "LOGIN" }, change, null, {}, "/home/me")).toBe(true);
    expect(eventMatches({ on: ["done"] }, change, null, { "nuoh.workflow": "brief-1:ask" }, "/home/me")).toBe(false);
    expect(eventFields(change, "/home/me/app")).toEqual({ agent: "t1", status: "done", title: "Review the login", space: "app", folder: "/home/me/app", program: "Claude Code" });
  });

  test("new files: names not seen before, matching, without dotfiles", () => {
    expect(matchName("*.pdf", "Invoice.PDF")).toBe(true);
    expect(matchName("report-?.md", "report-1.md")).toBe(true);
    expect(matchName("*.pdf", "notes.md")).toBe(false);
    expect(matchName(undefined, "any")).toBe(true);
    expect(newFiles(new Set(["old.pdf"]), ["old.pdf", "new.pdf", ".DS_Store", "x.md"], "*.pdf")).toEqual(["new.pdf"]);
    expect(expandFolder("~/Downloads/", "/home/me")).toBe("/home/me/Downloads");
    expect(missedNotice("Brief", 3)).toEqual({ title: "Brief", body: "Missed 3 scheduled runs while Herdr was closed.", level: "warning" });
  });
});
