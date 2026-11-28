import { describe, expect, test } from "bun:test";
import { FRESH_MS, holds, LATE_MS, LEASE_MS, lateNotice, noticeFiles, POSTED_KEEP, remember, sortNotices, takeLease } from "../mods/workflow-worker/logic.js";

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
