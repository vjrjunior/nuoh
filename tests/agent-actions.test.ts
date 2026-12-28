import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  ALREADY,
  CODEX_NOTES,
  NO_PROMPTS,
  SEND_FIRST,
  clip,
  codexArgv,
  codexHomeOf,
  codexInFront,
  codexItems,
  codexResumeCommand,
  entryTime,
  etimeSeconds,
  findCodexSession,
  firstEnabled,
  folderTail,
  forkArgv,
  keepArgs,
  keepCodexArgs,
  nextEnabled,
  openFiles,
  parseMeta,
  readCodex,
  programsIn,
  reviewOf,
  reviewRows,
  reviewTask,
  sessionItems,
  skipsCodexPrompts,
  skipsPrompts,
  spaceOf,
  tabFolder,
  treeFrom,
  withoutName,
} from "../mods/agent-actions/logic.js";
import { chooseBase, parseRepoState, REPO_STATE } from "../lib/repo-base.js";
import { removeTempDirs, tempDir } from "./helpers";

afterEach(removeTempDirs);

const ID = "152ba1e2-45b7-4fc9-83c9-33b8dfdadf6e";
const HOME = "/Users/me";
const found = (extra: Record<string, unknown> = {}) => ({ session: ID, cwd: `${HOME}/w/app`, args: [] as string[], sent: true, ...extra });

describe("a Claude's options", () => {
  test("keep the ones worth keeping, the prompt and unknown flags left out", () => {
    expect(keepArgs(["claude", "--model", "opus", "fix the login", "--debug", "--name", "login", "--settings", "s.json"], "/w/app")).toEqual(["--model", "opus", "--name", "login", "--settings", "/w/app/s.json"]);
  });

  test("a fork leaves out the name, so it doesn't take the original's", () => {
    expect(withoutName(["--model", "opus", "--name", "login", "--name=other", "--verbose"])).toEqual(["--model", "opus", "--verbose"]);
    expect(forkArgv(found({ args: ["--name", "login", "--model", "opus"] }))).toEqual(["claude", "--resume", ID, "--fork-session", "--model", "opus"]);
  });

  test("permission prompts are off with the dangerous flag or the bypass mode", () => {
    expect(skipsPrompts(["--dangerously-skip-permissions"])).toBe(true);
    expect(skipsPrompts(["--permission-mode", "bypassPermissions"])).toBe(true);
    expect(skipsPrompts(["--permission-mode=bypassPermissions"])).toBe(true);
    expect(skipsPrompts(["--allow-dangerously-skip-permissions", "--permission-mode", "plan"])).toBe(false);
  });
});

describe("the session's items", () => {
  test("copy the ID, copy the resume command with its options, and fork in the session's folder", () => {
    const items = sessionItems(found({ args: ["--model", "opus"] }), HOME);
    expect(items.map((item) => item.label)).toEqual(["Copy session ID", "Copy resume command", "Fork into new tab"]);
    expect(items[0]).toMatchObject({ icon: "copy", description: ID, copy: ID });
    expect(items[1]).toMatchObject({ icon: "terminal", copy: `cd ${HOME}/w/app && claude --resume ${ID} --model opus` });
    expect(items[1]?.description).toBe(`claude --resume ${ID.slice(0, 23)}…`);
    expect(items[2]).toMatchObject({ icon: "git-fork", description: "In ~/w/app", fork: ["claude", "--resume", ID, "--fork-session", "--model", "opus"] });
    expect(items.some((item) => item.disabled)).toBe(false);
  });

  test("before any message, only the ID can be copied", () => {
    const items = sessionItems(found({ sent: false }), HOME);
    expect(items[0]?.disabled).toBeUndefined();
    expect(items.slice(1).map((item) => [item.disabled, item.description])).toEqual([
      [true, SEND_FIRST],
      [true, SEND_FIRST],
    ]);
    expect(SEND_FIRST).toBe("Send it a message first");
  });

  test("a Claude without permission prompts says the fork starts the same way", () => {
    expect(sessionItems(found({ args: ["--dangerously-skip-permissions"] }), HOME)[2]?.description).toBe(NO_PROMPTS);
  });

  test("a folder a shell can't take can't be resumed by a command", () => {
    const items = sessionItems(found({ cwd: "/w/it's" }), HOME);
    expect(items[1]).toMatchObject({ disabled: true, description: "Its folder can't be typed in a shell" });
    expect(items[2]?.disabled).toBeUndefined();
  });

  test("a Claude with its own config folder resumes and forks with it", () => {
    const config = "/Users/me/.claude-work";
    const items = sessionItems(found({ config, args: ["--model", "opus"] }), HOME);
    expect(items[1]).toMatchObject({ copy: `cd ${HOME}/w/app && CLAUDE_CONFIG_DIR=${config} claude --resume ${ID} --model opus` });
    expect(items[2]?.fork).toEqual(["env", `CLAUDE_CONFIG_DIR=${config}`, "claude", "--resume", ID, "--fork-session", "--model", "opus"]);
    expect(forkArgv(found({ config: null }))).toEqual(["claude", "--resume", ID, "--fork-session"]);
  });

  test("a config folder a shell can't take dims only the command", () => {
    const items = sessionItems(found({ config: "/Users/me/it's" }), HOME);
    expect(items[1]).toMatchObject({ disabled: true, description: "Its config folder can't be typed in a shell" });
    expect(items[2]?.fork?.[1]).toBe("CLAUDE_CONFIG_DIR=/Users/me/it's");
  });

  test("a long folder keeps its end", () => {
    expect(sessionItems(found({ cwd: `${HOME}/.herdr/worktrees/nuoh/feat-a-very-long-branch-name` }), HOME)[2]?.description).toBe("In …/nuoh/feat-a-very-long-branch-name");
  });

  test("descriptions are clipped to one line", () => {
    expect(clip("x".repeat(50))).toBe(`${"x".repeat(39)}…`);
    expect(clip("short")).toBe("short");
    expect(folderTail("~/a/b/c", 6)).toBe("…/b/c");
    expect(folderTail("~/a", 6)).toBe("~/a");
  });

  test("the keys skip what can't run", () => {
    const items = [{ disabled: true }, { disabled: false }, { disabled: true }, {}];
    expect(firstEnabled(items)).toBe(1);
    expect(nextEnabled(items, 1, 1)).toBe(3);
    expect(nextEnabled(items, 3, 1)).toBe(1);
    expect(nextEnabled(items, 1, -1)).toBe(3);
    expect(firstEnabled([{ disabled: true }])).toBe(0);
  });
});

describe("the fork's space", () => {
  const panes = [{ pane: "p1", tab: "tb1" }];
  const spaces = [
    { id: "s1", tabs: [{ id: "tb0" }] },
    { id: "s2", tabs: [{ id: "tb1" }] },
  ];

  test("is the space of the right-clicked pane, else the terminal's label", () => {
    expect(spaceOf({ pane: "p1", labels: { "herdr.space": "s9" } }, panes, spaces)).toBe("s2");
    expect(spaceOf({ pane: "block-1", labels: { "herdr.space": "s9" } }, panes, spaces)).toBe("s9");
    expect(spaceOf({ pane: null, labels: {} }, panes, spaces)).toBeNull();
  });
});

describe("Review with…", () => {
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } });
  const state = (cwd: string) => parseRepoState(execFileSync("sh", ["-c", REPO_STATE], { cwd, encoding: "utf8" }));
  const commit = (cwd: string, file: string) => {
    writeFileSync(join(cwd, file), file);
    git(cwd, "add", file);
    git(cwd, "commit", "-q", "-m", file);
  };
  const repoWithMain = () => {
    const dir = tempDir();
    git(dir, "init", "-q", "-b", "main");
    commit(dir, "a.txt");
    return dir;
  };

  test("a branch with commits is reviewed against main", () => {
    const dir = repoWithMain();
    git(dir, "switch", "-q", "-c", "feat/login");
    commit(dir, "b.txt");
    expect(reviewOf(state(dir))).toEqual({ branch: "feat/login", base: "main" });
  });

  test("a clone goes by origin/HEAD first", () => {
    const origin = repoWithMain();
    const clone = tempDir();
    execFileSync("git", ["clone", "-q", origin, clone]);
    git(clone, "switch", "-q", "-c", "fix/cart");
    commit(clone, "c.txt");
    const found = state(clone);
    expect(found?.bases.map((base) => base.name)).toEqual(["origin/main", "main"]);
    expect(reviewOf(found)).toEqual({ branch: "fix/cart", base: "origin/main" });
  });

  test("the base at the tip is passed over for one the branch left", () => {
    const origin = repoWithMain();
    const clone = tempDir();
    execFileSync("git", ["clone", "-q", origin, clone]);
    commit(clone, "local.txt");
    expect(reviewOf(state(clone))).toEqual({ branch: "main", base: "origin/main" });
    git(clone, "reset", "-q", "--hard", "origin/main");
    expect(reviewOf(state(clone))).toEqual({ note: "Nothing to review against origin/main" });
  });

  test("uncommitted changes alone are worth a review", () => {
    const dir = repoWithMain();
    writeFileSync(join(dir, "a.txt"), "changed");
    expect(reviewOf(state(dir))).toEqual({ branch: "main", base: "main" });
  });

  test("a detached HEAD goes by its short commit", () => {
    const dir = repoWithMain();
    commit(dir, "b.txt");
    const head = git(dir, "rev-parse", "HEAD").trim();
    git(dir, "switch", "-q", "--detach");
    git(dir, "branch", "-q", "-f", "main", "HEAD~1");
    expect(reviewOf(state(dir))).toEqual({ branch: head.slice(0, 7), base: "main" });
  });

  test("outside a repository, or without main or master, there is nothing to review", () => {
    expect(state(tempDir())).toBeNull();
    expect(reviewOf(null)).toEqual({ note: "Nothing to review: this tab isn't in a git repository." });
    const dir = tempDir();
    git(dir, "init", "-q", "-b", "trunk");
    commit(dir, "a.txt");
    expect(reviewOf(state(dir))).toEqual({ note: "Nothing to review: no main or master to compare with." });
  });

  test("the state reads its lines and keeps each base once", () => {
    expect(parseRepoState("branch feat/x\nhead abc\nchanges 2\nbase origin/main m1\nbase origin/main m1\nbase main \n")).toEqual({
      branch: "feat/x",
      head: "abc",
      changes: 2,
      bases: [
        { name: "origin/main", mergeBase: "m1" },
        { name: "main", mergeBase: null },
      ],
    });
    expect(parseRepoState("")).toBeNull();
    expect(chooseBase({ branch: "x", head: "h", changes: 0, bases: [{ name: "origin/main", mergeBase: "h" }, { name: "main", mergeBase: "m" }] })).toEqual({ base: "main", commits: true });
  });

  test("the task asks for a review of the diff and the uncommitted changes, without changing files", () => {
    expect(reviewTask({ branch: "feat/login", base: "origin/main" })).toBe(
      "Review the changes on feat/login against origin/main: git diff origin/main...HEAD, plus the uncommitted changes in git status. Don't change any file. List the problems you find, most severe first, each with its file and line.",
    );
  });

  test("the rows are the installed agents in their order, one already in the tab marked", () => {
    const known = [
      { key: "codex", name: "Codex", installed: true, run: ["codex"], icon: "icons/codex.svg" },
      { key: "gemini", name: "Gemini", installed: false, run: ["gemini"] },
      { key: "claude", name: "Claude Code", installed: true, run: ["claude"], icon: "icons/claude.svg" },
      { key: "odd", name: "Odd", installed: true, run: [] },
    ];
    const rows = reviewRows(known, { branch: "feat/login", base: "main" }, new Set(["claude"]));
    expect(rows.map((row) => [row.label, row.description, row.argv])).toEqual([
      ["Codex", "Review feat/login against main", ["codex"]],
      ["Claude Code", ALREADY, ["claude"]],
    ]);
    expect(ALREADY).toBe("Already in this tab");
    expect(rows[0]?.program).toBe(known[0]);
  });

  test("the tab's folder is its focused terminal's, else its first's, else the space's", () => {
    const panes = [
      { pane: "p1", tab: "tb1", terminal: "t1", cwd: "/w/a" },
      { pane: "p2", tab: "tb1", terminal: "t2", cwd: "/w/b", focused: true },
      { pane: "p3", tab: "tb2", terminal: null, cwd: null, mod: "markdown" },
    ];
    expect(tabFolder("tb1", panes, { folder: "/w" })).toBe("/w/b");
    expect(tabFolder("tb1", panes.slice(0, 1), { folder: "/w" })).toBe("/w/a");
    expect(tabFolder("tb2", panes, { folder: "/w" })).toBe("/w");
    expect([...programsIn("tb1", [{ pane: "p1", tab: "tb1", program: { key: "claude" } }, { pane: "p9", tab: "tb9", program: { key: "codex" } }])]).toEqual(["claude"]);
  });
});

describe("Codex session…", () => {
  const CODEX_ID = "01a10e88-8ea7-7be3-9f24-790580c68eb4";
  const SUB_ID = "01a10e90-0000-7000-8000-000000000001";
  const OTHER_ID = "01a10e99-0000-7000-8000-000000000002";
  const SESSIONS = `${HOME}/.codex/sessions/2026/12/05`;
  const file = (id: string) => `${SESSIONS}/rollout-2026-12-05T10-00-00-${id}.jsonl`;
  const meta = (payload: Record<string, unknown>) => JSON.stringify({ type: "session_meta", payload: { source: "cli", originator: "codex-tui", cwd: "/w/app", ...payload } });
  const mainMeta = (id = CODEX_ID, extra: Record<string, unknown> = {}) => meta({ id, session_id: id, ...extra });

  const NOW = Date.parse("2026-12-05T13:10:00.000Z");
  const at = (seconds: number) => JSON.stringify({ timestamp: new Date(NOW - seconds * 1000).toISOString(), type: "event_msg" });
  const START = { pid: 10, folder: "/w/app", home: HOME, own: null, now: NOW };

  type World = { ps?: string; lsof?: Record<string, string> | null; lines?: Record<string, string>; last?: Record<string, string>; etime?: string | null; recent?: string[] };
  function codexIo(world: World) {
    const asked: string[][] = [];
    return {
      asked,
      processes: async () => world.ps ?? "  10     1\n  11    10\n  12    11\n  30     1\n",
      lsof: async (args: string[]) => {
        asked.push(["lsof", ...args]);
        if (world.lsof === null) return null;
        return (world.lsof ?? {})[args.at(-1) as string] ?? "";
      },
      firstLine: async (path: string) => world.lines?.[path] ?? null,
      lastLine: async (path: string) => world.last?.[path] ?? at(60),
      now: () => NOW,
      elapsed: async () => (world.etime === undefined ? "   05:30\n" : world.etime),
      recent: async (root: string, minutes: number) => {
        asked.push(["find", root, String(minutes)]);
        return (world.recent ?? []).join("\n");
      },
    };
  }
  const lsofOf = (rows: [number, string[]][]) => rows.map(([pid, names]) => [`p${pid}`, "fcwd", "n/w/app", ...names.flatMap((name) => ["f20w", `n${name}`])].join("\n")).join("\n");

  test("a Codex is in front by its program, its script or its report, never with the shell in front", () => {
    expect(codexInFront({ pid: 10, foreground: { pid: 11, argv: ["codex", "--no-daemon"] } })).toBe(true);
    expect(codexInFront({ pid: 10, foreground: { pid: 11, argv: ["/x/codex-aarch64-apple-darwin"] } })).toBe(true);
    expect(codexInFront({ pid: 10, foreground: { pid: 11, argv: ["node", "/x/bin/codex.js"] } })).toBe(true);
    expect(codexInFront({ pid: 10, foreground: { pid: 11, argv: ["node", "/x/cli.js"] }, status: { app: "codex" } })).toBe(true);
    expect(codexInFront({ pid: 10, foreground: { pid: 10, argv: ["-zsh"] }, app: "codex" })).toBe(false);
    expect(codexInFront({ pid: 10, foreground: { pid: 11, argv: ["claude"] } })).toBe(false);
    expect(codexInFront({ pid: 10 })).toBe(false);
  });

  test("the process tree, the open files and the first line read as Codex keeps them", () => {
    expect(treeFrom("  10 1\n  11 10\n  12 11\n  13 30\n", 10)).toEqual([10, 11, 12]);
    expect(treeFrom("", 10)).toEqual([10]);
    expect([...openFiles("p10\nfcwd\nn/w/app\np11\nf20w\nn/x.jsonl\n").entries()]).toEqual([
      [10, ["/w/app"]],
      [11, ["/x.jsonl"]],
    ]);
    expect(parseMeta(mainMeta())).toEqual({ session: CODEX_ID, cwd: "/w/app", main: true, shown: true });
    expect(parseMeta(meta({ id: SUB_ID, session_id: CODEX_ID, source: { subagent: "review" } }))).toEqual({ session: CODEX_ID, cwd: "/w/app", main: false, shown: false });
    expect(parseMeta(meta({ id: OTHER_ID, source: "exec", originator: "codex_exec" }))?.shown).toBe(false);
    expect(parseMeta('{"type":"response_item"}')).toBeNull();
    expect(parseMeta("{")).toBeNull();
    expect(parseMeta(null as never)).toBeNull();
    expect(etimeSeconds("   05:30\n")).toBe(330);
    expect(etimeSeconds("1-02:03:04")).toBe(((24 + 2) * 60 + 3) * 60 + 4);
    expect(etimeSeconds("")).toBeNull();
    expect(entryTime(at(5))).toBe(NOW - 5000);
    expect(entryTime("{")).toBeNull();
  });

  test("the session is the rollout the Codex or its child holds open, named by its first line", async () => {
    const lines = { [file(CODEX_ID)]: mainMeta(), [file(SUB_ID)]: meta({ id: SUB_ID, session_id: CODEX_ID, source: { subagent: "x" } }) };
    const io = codexIo({ lsof: { "10,11,12": lsofOf([[10, []], [12, [file(CODEX_ID), file(SUB_ID)]]]) }, lines });
    expect(await findCodexSession(io, START)).toEqual({ session: CODEX_ID, cwd: "/w/app" });
    expect(io.asked).toEqual([["lsof", "-w", "-Fn", "-p", "10,11,12"]]);
  });

  test("two sessions open at once is not a guess", async () => {
    const io = codexIo({ lsof: { "10,11,12": lsofOf([[10, [file(CODEX_ID), file(OTHER_ID)]]]) }, lines: { [file(CODEX_ID)]: mainMeta(), [file(OTHER_ID)]: mainMeta(OTHER_ID) } });
    expect(await findCodexSession(io, START)).toEqual({ note: CODEX_NOTES.unsure });
  });

  test("with nothing open and nothing written since it started, the Codex has no session yet", async () => {
    const io = codexIo({ lsof: { "10,11,12": lsofOf([[10, []]]) } });
    expect(await findCodexSession(io, START)).toEqual({ note: CODEX_NOTES.empty });
    expect(io.asked.at(-1)).toEqual(["find", `${HOME}/.codex/sessions`, "7"]);
  });

  test("a rollout of this folder last written before the Codex started is another Codex's", async () => {
    const io = codexIo({ lsof: { "10,11,12": lsofOf([[10, []]]) }, lines: { [file(OTHER_ID)]: mainMeta(OTHER_ID) }, last: { [file(OTHER_ID)]: at(400) }, recent: [file(OTHER_ID)] });
    expect(await findCodexSession(io, START)).toEqual({ note: CODEX_NOTES.empty });
  });

  test("without lsof, the one rollout of this folder written since the Codex started is the session", async () => {
    const lines = {
      [file(CODEX_ID)]: mainMeta(),
      [file(OTHER_ID)]: mainMeta(OTHER_ID, { cwd: "/w/other" }),
      [file(SUB_ID)]: meta({ id: SUB_ID, session_id: SUB_ID, source: "exec", originator: "codex_exec" }),
    };
    const io = codexIo({ lsof: null, lines, recent: [file(CODEX_ID), file(OTHER_ID), file(SUB_ID), `${SESSIONS}/rollout-old.jsonl.zst`] });
    expect(await findCodexSession(io, { ...START, own: "/Users/me/.codex-work" })).toEqual({ session: CODEX_ID, cwd: "/w/app" });
    expect(io.asked.find((call) => call[0] === "find")).toEqual(["find", "/Users/me/.codex-work/sessions", "7"]);
  });

  test("two rollouts of this folder, or none, without lsof is not a guess", async () => {
    const lines = { [file(CODEX_ID)]: mainMeta(), [file(OTHER_ID)]: mainMeta(OTHER_ID) };
    const two = codexIo({ lsof: null, lines, recent: [file(CODEX_ID), file(OTHER_ID)] });
    expect(await findCodexSession(two, START)).toEqual({ note: CODEX_NOTES.unsure });
    const none = codexIo({ lsof: null, recent: [] });
    expect(await findCodexSession(none, START)).toEqual({ note: CODEX_NOTES.unsure });
    const ageless = codexIo({ lsof: null, etime: null });
    expect(await findCodexSession(ageless, START)).toEqual({ note: CODEX_NOTES.unsure });
  });

  test("a rollout of this folder that another process holds open is that one's, not this Codex's", async () => {
    const lines = { [file(OTHER_ID)]: mainMeta(OTHER_ID) };
    const held = codexIo({ lsof: { "10,11,12": lsofOf([[10, []]]), [file(OTHER_ID)]: lsofOf([[30, [file(OTHER_ID)]]]) }, lines, recent: [file(OTHER_ID)] });
    expect(await findCodexSession(held, START)).toEqual({ note: CODEX_NOTES.unsure });
    const free = codexIo({ lsof: { "10,11,12": lsofOf([[10, []]]) }, lines, recent: [file(OTHER_ID)] });
    expect(await findCodexSession(free, START)).toEqual({ session: OTHER_ID, cwd: "/w/app" });
  });

  test("reads its home from the environment, its options from its argv, and its folder from the terminal", async () => {
    const io = {
      ...codexIo({ lsof: { "10,11,12": lsofOf([[10, [file(CODEX_ID)]]]) }, lines: { [file(CODEX_ID)]: mainMeta() } }),
      read: async () => {
        throw new Error("no /proc");
      },
      exec: async () => ({ code: 0, stdout: "codex PATH=/usr/bin CODEX_HOME=/Users/me/.codex-work\n", stderr: "" }),
    };
    const argv = ["codex", "--no-daemon", "-m", "gpt-5", "resume", CODEX_ID, "--add-dir", "../shared", "-C", "/elsewhere", "fix it"];
    const info = { pid: 9, cwd: "/w/app", foreground: { pid: 10, cwd: "/w/app", argv } };
    expect(await readCodex(io, info, HOME)).toEqual({ session: CODEX_ID, cwd: "/w/app", own: "/Users/me/.codex-work", args: ["-m", "gpt-5", "--add-dir", "/w/shared"] });
    expect(codexHomeOf({ env: "codex PATH=/usr/bin CODEX_HOME=~/.codex", argv: [], home: HOME })).toBeNull();
    expect(codexHomeOf({ env: null, argv: ["env", "CODEX_HOME=/Users/me/.cw", "codex"], home: HOME })).toBe("/Users/me/.cw");
  });

  test("keeps the options a fork takes, and knows when it skips the prompts", () => {
    const argv = ["codex", "-a", "never", "-s", "workspace-write", "--search", "-c", 'model="o3"', "--worktree", "-i", "x.png", "prompt"];
    expect(keepCodexArgs(argv, "/w")).toEqual(["-a", "never", "-s", "workspace-write", "--search", "-c", 'model="o3"']);
    expect(skipsCodexPrompts(["--dangerously-bypass-approvals-and-sandbox"])).toBe(true);
    expect(skipsCodexPrompts(["-a", "never"])).toBe(true);
    expect(skipsCodexPrompts(["--ask-for-approval=never"])).toBe(true);
    expect(skipsCodexPrompts(["-a", "on-request"])).toBe(false);
  });

  test("copy the ID, copy the resume command, and fork in the terminal's folder without the shared daemon", () => {
    const codex = { session: CODEX_ID, cwd: `${HOME}/w/app`, own: null, args: ["-m", "gpt-5"] };
    const items = codexItems(codex, HOME);
    expect(items.map((item) => item.label)).toEqual(["Copy session ID", "Copy resume command", "Fork into new tab"]);
    expect(items[0]).toMatchObject({ icon: "copy", description: CODEX_ID, copy: CODEX_ID });
    expect(items[1]).toMatchObject({ icon: "terminal", description: `codex resume ${CODEX_ID.slice(0, 26)}…`, copy: `cd ${HOME}/w/app && codex resume --no-daemon -m gpt-5 ${CODEX_ID}` });
    expect(items[2]).toMatchObject({ icon: "git-fork", description: "In ~/w/app", fork: ["codex", "fork", "--no-daemon", "-m", "gpt-5", CODEX_ID] });
    expect(items.some((item) => item.disabled)).toBe(false);
  });

  test("a Codex with its own home resumes and forks with it, and one a shell can't type dims the command", () => {
    const codex = { session: CODEX_ID, cwd: "/w/app", own: "/Users/me/Codex Work", args: ["--dangerously-bypass-approvals-and-sandbox"] };
    expect(codexResumeCommand(codex)).toBe(`cd /w/app && CODEX_HOME='/Users/me/Codex Work' codex resume --no-daemon --dangerously-bypass-approvals-and-sandbox ${CODEX_ID}`);
    expect(codexArgv("fork", codex)).toEqual(["env", "CODEX_HOME=/Users/me/Codex Work", "codex", "fork", "--no-daemon", "--dangerously-bypass-approvals-and-sandbox", CODEX_ID]);
    expect(codexItems(codex, HOME)[2]?.description).toBe(NO_PROMPTS);
    expect(codexItems({ ...codex, own: "/Users/me/it's" }, HOME)[1]).toMatchObject({ disabled: true, description: "Its Codex home can't be typed in a shell" });
    expect(codexItems({ ...codex, cwd: "/w/it's" }, HOME)[1]).toMatchObject({ disabled: true, description: "Its folder can't be typed in a shell" });
  });
});
