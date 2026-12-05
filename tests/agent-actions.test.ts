import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  ALREADY,
  NO_PROMPTS,
  REPO_STATE,
  SEND_FIRST,
  chooseBase,
  clip,
  firstEnabled,
  folderTail,
  forkArgv,
  keepArgs,
  nextEnabled,
  parseRepoState,
  programsIn,
  reviewOf,
  reviewRows,
  reviewTask,
  sessionItems,
  skipsPrompts,
  spaceOf,
  tabFolder,
  withoutName,
} from "../mods/agent-actions/logic.js";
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
