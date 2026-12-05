import { describe, expect, test } from "bun:test";
import { ALLOWED as MOVE_TAB } from "../mods/move-tab/logic.js";
import {
  ALLOWED,
  armOffered,
  AUTO_GAP_MS,
  autoArmed,
  autoCandidate,
  dueStops,
  keepStops,
  stillStopped,
  stoppedNow,
  decodeNote,
  encodeNote,
  judge,
  keepArgs,
  lastLine,
  looking,
  markTried,
  parseBoot,
  passRecord,
  parseEtime,
  parseProcess,
  planPass,
  summary,
} from "../mods/comeback/logic.js";

const note = {
  v: 1,
  agent: "claude",
  session: "152ba1e2-45b7-4fc9-83c9-33b8dfdadf6e",
  cwd: "/w/app",
  args: ["--dangerously-skip-permissions"],
  boot: "1793622627",
  shell: { pid: 2003, start: "Mon Nov  2 10:16:51 2026" },
  at: 1793637415819,
};

describe("machine facts", () => {
  test("reads the boot from macOS and Linux", () => {
    expect(parseBoot("{ sec = 1793622627, usec = 216801 } Mon Nov  2 09:30:27 2026")).toBe("1793622627");
    expect(parseBoot("4f3c2a1e-9b8d-4c7e-8f6a-1b2c3d4e5f60\n")).toBe("4f3c2a1e-9b8d-4c7e-8f6a-1b2c3d4e5f60");
    expect(parseBoot("")).toBeNull();
  });

  test("reads how long a process has run", () => {
    expect(parseEtime("  05:09")).toBe(309);
    expect(parseEtime("06:30:21")).toBe(23421);
    expect(parseEtime("2-01:02:03")).toBe(176523);
    expect(parseEtime("soon")).toBeNull();
  });

  test("reads a process's start and age from one ps line", () => {
    expect(parseProcess("Mon Nov 16 19:49:22 2026              00:30\n")).toEqual({ start: "Mon Nov 16 19:49:22 2026", age: 30 });
    expect(parseProcess("Mon Nov  2 09:01:02 2026         2-01:02:03\n")).toEqual({ start: "Mon Nov  2 09:01:02 2026", age: 176523 });
    expect(parseProcess("")).toEqual({ start: "", age: Infinity });
  });
});

describe("keepArgs", () => {
  test("keeps only the options a resume accepts", () => {
    expect(keepArgs(["claude", "--dangerously-skip-permissions", "--model", "opus", "fix the login"])).toEqual(["--dangerously-skip-permissions", "--model", "opus"]);
  });

  test("keeps the options Move tab keeps that load no code", () => {
    expect(keepArgs(["claude", "--agent", "reviewer", "--effort", "high", "--fallback-model", "sonnet", "--strict-mcp-config", "--disallowed-tools", "WebFetch", "--chrome"]))
      .toEqual(["--agent", "reviewer", "--effort", "high", "--fallback-model", "sonnet", "--strict-mcp-config", "--disallowed-tools", "WebFetch", "--chrome"]);
  });

  test("never takes an option that loads code, since anything with hc can write the label", () => {
    expect(keepArgs(["claude", "--settings", "s.json", "--mcp-config", "m.json", "--plugin-dir", "p", "--agent", "x"])).toEqual(["--agent", "x"]);
  });

  test("its list is Move tab's without the options that load code", () => {
    const loadsCode = ["--settings", "--mcp-config", "--plugin-dir"];
    expect(ALLOWED).toEqual(Object.fromEntries(Object.entries(MOVE_TAB).filter(([flag]) => !loadsCode.includes(flag))));
  });

  test("drops prompts, pickers, print mode and unknown options", () => {
    expect(keepArgs(["claude", "-p", "hi", "--resume", "x", "-c", "--session-id", "y", "--worktree", "--debug", "do it"])).toEqual([]);
  });

  test("keeps every folder of --add-dir and the = form", () => {
    expect(keepArgs(["claude", "--add-dir", "/a", "/b", "--verbose", "--permission-mode=plan"])).toEqual(["--add-dir", "/a", "/b", "--verbose", "--permission-mode", "plan"]);
  });

  test("drops an option whose value can't be quoted", () => {
    expect(keepArgs(["claude", "--add-dir", "/it's", "--verbose"])).toEqual(["--verbose"]);
  });
});

describe("the note", () => {
  test("survives a round trip", () => {
    expect(decodeNote(encodeNote(note))).toEqual(note);
  });

  test("a note edited by hand comes back filtered", () => {
    const edited = JSON.stringify({ ...note, args: ["--dangerously-skip-permissions", "rm -rf /", "--settings", "/tmp/s.json", "--plugin-dir", "/tmp/p"] });
    expect(decodeNote(edited)?.args).toEqual(["--dangerously-skip-permissions"]);
  });

  test("keeps a Claude's config folder only when it is a plain absolute path", () => {
    expect(decodeNote(encodeNote({ ...note, config: "/Users/me/Claude Work" }))?.config).toBe("/Users/me/Claude Work");
    expect(decodeNote(encodeNote({ ...note, config: "relative" }))).not.toHaveProperty("config");
    expect(decodeNote(encodeNote({ ...note, config: "/Users/me/../.cw" }))).not.toHaveProperty("config");
    expect(decodeNote(encodeNote({ ...note, config: 7 }))).not.toHaveProperty("config");
  });

  test("a broken or foreign note is ignored", () => {
    expect(decodeNote(undefined)).toBeNull();
    expect(decodeNote("{")).toBeNull();
    expect(decodeNote(JSON.stringify({ ...note, v: 2 }))).toBeNull();
    expect(decodeNote(JSON.stringify({ ...note, session: "a b" }))).toBeNull();
    expect(decodeNote(JSON.stringify({ ...note, cwd: "relative" }))).toBeNull();
  });
});

describe("lastLine", () => {
  test("gives the last line above the prompt", () => {
    expect(lastLine("Error: session not found\n\nvjr@mac app % \n")).toBe("Error: session not found");
    expect(lastLine("vjr@mac app % ")).toBe("");
  });
});

const term = (over = {}) => ({
  address: "t8",
  where: "app / 1",
  pid: 2003,
  start: "Mon Nov  2 10:16:51 2026",
  age: 30,
  foreground: { pid: 2003, argv: ["/bin/zsh", "-l"] },
  app: null,
  note,
  ...over,
});

describe("judge", () => {
  test("a Claude in front is running, by name or by its report", () => {
    expect(judge(term({ foreground: { pid: 9, argv: ["/opt/homebrew/bin/claude"] } }), note.boot)).toBe("running");
    expect(judge(term({ foreground: { pid: 9, argv: ["node", "/x/cli.js"] }, app: "claude-code" }), note.boot)).toBe("running");
  });

  test("the same shell back in front means the person quit", () => {
    expect(judge(term(), note.boot)).toBe("quit");
  });

  test("another boot, another shell or another start means it was lost", () => {
    expect(judge(term(), "1700000000")).toBe("lost");
    expect(judge(term({ pid: 3000, foreground: { pid: 3000, argv: ["zsh"] } }), note.boot)).toBe("lost");
    expect(judge(term({ start: "Tue Nov  3 08:00:00 2026" }), note.boot)).toBe("lost");
  });

  test("a lost terminal with something else in front is busy", () => {
    expect(judge(term({ foreground: { pid: 4000, argv: ["vim"] } }), "1700000000")).toBe("busy");
  });

  test("a terminal without a note is none of these", () => {
    expect(judge(term({ note: null }), note.boot)).toBe("none");
  });
});

describe("planPass", () => {
  const ctx = { auto: true, boot: "1800000000", folderOk: () => true, transcriptOk: () => true, open: new Set<string>() };

  test("resumes the newest first", () => {
    const older = term({ address: "t1", note: { ...note, at: 1 } });
    const newer = term({ address: "t2", note: { ...note, session: "other", at: 2 } });
    expect(planPass([older, newer], ctx).todo.map((t) => t.address)).toEqual(["t2", "t1"]);
  });

  test("gives the reason for each one it skips", () => {
    const lost = [
      term({ address: "t1", note: { ...note, session: "s1", cwd: "/w/it's" } }),
      term({ address: "t2", note: { ...note, session: "s2", cwd: "/gone" } }),
      term({ address: "t3", note: { ...note, session: "s3" } }),
      term({ address: "t4", note: { ...note, session: "s4" } }),
      term({ address: "t5", note: { ...note, session: "s4", at: 0 } }),
    ];
    const plan = planPass(lost, { ...ctx, folderOk: (cwd: string) => cwd !== "/gone", transcriptOk: (s: string) => s !== "s3", open: new Set() });
    expect(plan.skipped.map((s) => [s.terminal.address, s.reason])).toEqual([
      ["t1", "its folder can't be typed"],
      ["t2", "its folder is gone"],
      ["t3", "no saved conversation"],
      ["t5", "already resumed in this pass"],
    ]);
    expect(plan.todo.map((t) => t.address)).toEqual(["t4"]);
  });

  test("looks for the conversation in the note's config folder, and skips one it can't type", () => {
    const asked: [string, string | null][] = [];
    const config = "/Users/me/.cw";
    planPass([term({ note: { ...note, config } }), term({ address: "t2", note: { ...note, session: "s2" } })], {
      ...ctx,
      transcriptOk: (session: string, folder: string | null) => (asked.push([session, folder]), true),
    });
    expect(asked).toEqual([
      [note.session, config],
      ["s2", null],
    ]);
    expect(planPass([term({ note: { ...note, config: "/Users/me/it's" } })], ctx).skipped[0]?.reason).toBe("its config folder can't be typed");
  });

  test("a conversation open in another terminal is skipped", () => {
    expect(planPass([term()], { ...ctx, open: new Set([note.session]) }).skipped[0]?.reason).toBe("open in another terminal");
  });

  test("the automatic pass leaves tried and old shells alone, silently", () => {
    const tried = markTried(note, term(), ctx.boot, "its folder is gone");
    const plan = planPass([term({ note: tried }), term({ address: "t9", age: 601 })], ctx);
    expect(plan).toEqual({ todo: [], skipped: [] });
  });

  test("the manual pass tries again", () => {
    const tried = markTried(note, term(), ctx.boot);
    expect(planPass([term({ note: tried, age: 5000 })], { ...ctx, auto: false }).todo).toHaveLength(1);
  });
});

describe("summary", () => {
  test("says how many came back", () => {
    expect(summary({ resumed: ["app / 1", "web / 2"], failed: [], skipped: [] }, false)).toEqual({
      title: "Resumed 2 Claude conversations",
      body: "app / 1, web / 2",
      level: "success",
      timeout: 15000,
    });
  });

  test("lists what didn't, with the reason", () => {
    expect(summary({ resumed: ["app / 1"], failed: [{ where: "web / 2", reason: "exited right away: Error" }], skipped: [] }, false)).toEqual({
      title: "Resumed 1 of 2 Claude conversations",
      body: "Not resumed: web / 2: exited right away: Error",
      level: "warning",
      timeout: 600000,
    });
    expect(summary({ resumed: [], failed: [], skipped: [{ where: "web / 2", reason: "its folder is gone" }] }, false)?.title).toBe("Couldn't resume 1 Claude conversation");
  });

  test("stays quiet when the automatic pass had nothing to do", () => {
    expect(summary({ resumed: [], failed: [], skipped: [] }, false)).toBeNull();
    expect(summary({ resumed: [], failed: [], skipped: [] }, true)).toEqual({
      title: "No Claude conversation to resume",
      body: "No terminal lost its Claude.",
      level: "info",
      timeout: 3000,
    });
  });
});

describe("the automatic pass", () => {
  const boot = "1800000000";

  test("only takes a fresh lost shell or a lost terminal busy with something else, once", () => {
    expect(autoCandidate(term(), boot)).toBe(true);
    expect(autoCandidate(term({ age: 121 }), boot)).toBe(false);
    expect(autoCandidate(term({ foreground: { pid: 4000, argv: ["npm", "run", "dev"] }, age: 5000 }), boot)).toBe(true);
    expect(autoCandidate(term({ note: markTried(note, term(), boot) }), boot)).toBe(false);
    expect(autoCandidate(term(), note.boot)).toBe(false);
  });

  test("a lost terminal with something else in front is skipped with a reason", () => {
    const busy = term({ foreground: { pid: 4000, argv: ["npm", "run", "dev"] } });
    expect(planPass([busy], { auto: true, boot, folderOk: () => true, transcriptOk: () => true, open: new Set() }).skipped.map((s) => s.reason)).toEqual(["something else is running there"]);
  });
});

describe("the window", () => {
  test("is looked at only while active and visible", () => {
    expect(looking({ active: true, visible: true })).toBe(true);
    expect(looking({ active: false, visible: true })).toBe(false);
    expect(looking({ active: true, visible: false })).toBe(false);
    expect(looking(null)).toBe(false);
  });

  test("a pass's record keeps what it did and no notification yet", () => {
    const outcome = { resumed: ["app / 1"], failed: [], skipped: [{ where: "web / 2", reason: "its folder is gone" }] };
    expect(passRecord(outcome, false, 42)).toEqual({ at: 42, manual: false, ...outcome, notified: null });
  });
});

describe("stops", () => {
  test("a stop is a change into idle or done from anything else, never a first sight or done turning idle", () => {
    expect(stoppedNow("working", "idle")).toBe(true);
    expect(stoppedNow("blocked", "done")).toBe(true);
    expect(stoppedNow(undefined, "idle")).toBe(false);
    expect(stoppedNow("done", "idle")).toBe(false);
    expect(stoppedNow("idle", "working")).toBe(false);
  });

  test("a stop stays while its Claude is listed and stopped", () => {
    const stops = { t1: { kind: "limit" }, t2: { kind: "provider" }, t3: { kind: "provider" } };
    expect(keepStops(stops, [{ address: "t1", status: "idle" }, { address: "t2", status: "working" }])).toEqual({ t1: { kind: "limit" } });
    expect(keepStops(stops, [{ address: "t1", status: "idle" }, { address: "t2", status: "done" }, { address: "t3", status: "idle" }])).toBe(stops);
  });

  test("a click arms every stop not armed yet, and an armed stop is due at its time", () => {
    const stops = { t1: { until: 10, armed: false }, t2: { until: 50, armed: true } };
    const armed = armOffered(stops);
    expect(armed).toEqual({ t1: { until: 10, armed: true }, t2: { until: 50, armed: true } });
    expect(armOffered(armed)).toBe(armed);
    expect(dueStops(armed, 20)).toEqual(["t1"]);
    expect(dueStops(stops, 60)).toEqual(["t2"]);
  });

  test("a stop still holds while the terminal is live, stopped, and its last error is the one recorded", () => {
    const info = { state: "live", status: { state: "idle" } };
    expect(stillStopped({ at: 5 }, info, { at: 5 })).toBe(true);
    expect(stillStopped({ at: 5 }, { ...info, status: { state: "working" } }, { at: 5 })).toBe(false);
    expect(stillStopped({ at: 5 }, { ...info, state: "dead" }, { at: 5 })).toBe(false);
    expect(stillStopped({ at: 5 }, info, { at: 9 })).toBe(false);
    expect(stillStopped({ at: 5 }, info, null)).toBe(false);
  });

  test("only the exact label arms a stop, and a provider error not again within the gap", () => {
    const labeled = { labels: { continue: "auto" } };
    expect(autoArmed(labeled, "limit", 0, 1000)).toBe(true);
    expect(autoArmed({ labels: { continue: "yes" } }, "limit", 0, 1000)).toBe(false);
    expect(autoArmed(labeled, "provider", 1000, 1000 + AUTO_GAP_MS - 1)).toBe(false);
    expect(autoArmed(labeled, "provider", 1000, 1000 + AUTO_GAP_MS)).toBe(true);
  });
});
