import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  baseOf,
  cleanupHeight,
  cleanupPlan,
  CLEANUP_POPUP,
  dueMarks,
  IGNORED,
  ignoredNote,
  judge,
  LINK_CHECK,
  linkCandidates,
  lockedIn,
  lostIgnored,
  markFor,
  markKey,
  markLook,
  nulList,
  readLinks,
  remotesKey,
  removeMerged,
  stashedBranches,
} from "../mods/spaces-tree/merged.js";
import { parseRefs, REFS_FORMAT } from "../mods/spaces-tree/tree.js";
import { generate } from "../scripts/generate-layout";
import { removeTempDirs, repo, tempDir } from "./helpers";
import { makeHerdrHome } from "./herdr-home";

afterEach(removeTempDirs);

type Result = { code: number; stdout: string; stderr: string };

function realGit(cwd: string, args: string[]): Result {
  const done = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "init.defaultBranch=main", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  return { code: done.exitCode ?? 1, stdout: done.stdout.toString(), stderr: done.stderr.toString() };
}

function sh(cwd: string, ...args: string[]) {
  const done = realGit(cwd, args);
  if (done.code !== 0) throw new Error(`git ${args.join(" ")}: ${done.stderr}`);
  return done.stdout;
}

function commit(cwd: string, file: string, text: string, message = file) {
  writeFileSync(join(cwd, file), text);
  sh(cwd, "add", file);
  sh(cwd, "commit", "-q", "-m", message);
}

const ok = (stdout = ""): Result => ({ code: 0, stdout, stderr: "" });
const head = (sha: string, over = {}) => ({ ahead: 0, behind: 0, at: 0, sha, upstream: "", gone: false, ...over });
const base = { ref: "refs/remotes/origin/main", sha: "base", name: "origin/main" };

function fakeRun(answers: Record<string, Result>) {
  const calls: string[] = [];
  const run = async (args: string[]) => {
    const key = args.join(" ");
    calls.push(key);
    return answers[key] ?? { code: 1, stdout: "", stderr: `no answer for ${key}` };
  };
  return { run, calls };
}

describe("the default branch", () => {
  test("is where the origin's HEAD points", () => {
    const refs = { heads: { main: head("local") }, remotes: { "refs/remotes/origin/trunk": "t", "refs/remotes/origin/main": "m" }, symrefs: { "refs/remotes/origin/HEAD": "refs/remotes/origin/trunk" } };
    expect(baseOf(refs)).toEqual({ ref: "refs/remotes/origin/trunk", sha: "t", name: "origin/trunk" });
  });

  test("takes the origin's HEAD before another remote's", () => {
    const refs = { remotes: { "refs/remotes/up/dev": "d", "refs/remotes/origin/main": "m" }, symrefs: { "refs/remotes/up/HEAD": "refs/remotes/up/dev", "refs/remotes/origin/HEAD": "refs/remotes/origin/main" } };
    expect(baseOf(refs)?.name).toBe("origin/main");
    expect(baseOf({ remotes: { "refs/remotes/up/dev": "d" }, symrefs: { "refs/remotes/up/HEAD": "refs/remotes/up/dev" } })?.name).toBe("up/dev");
  });

  test("without a remote HEAD, is the origin's main or master, then a local main or master", () => {
    expect(baseOf({ remotes: { "refs/remotes/origin/master": "m" } })).toEqual({ ref: "refs/remotes/origin/master", sha: "m", name: "origin/master" });
    expect(baseOf({ heads: { master: head("x") }, remotes: { "refs/remotes/origin/feat": "f" } })).toEqual({ ref: "refs/heads/master", sha: "x", name: "master" });
  });

  test("is unknown in a repository with none of those", () => {
    expect(baseOf({ heads: { trunk: head("x") } })).toBeNull();
    expect(baseOf()).toBeNull();
  });
});

describe("judging a branch", () => {
  test("a branch on the default branch's tip, or with no default branch, gets no mark and runs nothing", async () => {
    const { run, calls } = fakeRun({});
    expect(await judge(head("base"), base, true, run)).toBeNull();
    expect(await judge(head("tip"), null, true, run)).toBeNull();
    expect(calls).toEqual([]);
  });

  test("a branch whose changed files all match the default branch is merged, as a squash merge leaves it", async () => {
    const { run, calls } = fakeRun({
      "diff --name-only -z --no-renames base...tip": ok("a.txt\0b.txt\0"),
      "diff --name-only -z --no-renames base tip": ok("c.txt\0"),
    });
    expect(await judge(head("tip"), base, true, run)).toBe("merged");
    expect(calls).toHaveLength(2);
  });

  test("a branch with a changed file the default branch doesn't have is not merged; with an upstream it gets no mark", async () => {
    const { run, calls } = fakeRun({
      "diff --name-only -z --no-renames base...tip": ok("a.txt\0"),
      "diff --name-only -z --no-renames base tip": ok("a.txt\0"),
    });
    expect(await judge(head("tip", { upstream: "refs/remotes/origin/feat" }), base, true, run)).toBeNull();
    expect(calls).toHaveLength(2);
  });

  test("without an upstream, or with a gone one, it is local when its commits are on no remote", async () => {
    const answers = {
      "diff --name-only -z --no-renames base...tip": ok("a.txt\0"),
      "diff --name-only -z --no-renames base tip": ok("a.txt\0"),
      "rev-list --count tip --not --remotes": ok("2\n"),
    };
    expect(await judge(head("tip"), base, true, fakeRun(answers).run)).toBe("local");
    expect(await judge(head("tip", { upstream: "refs/remotes/origin/feat", gone: true }), base, true, fakeRun(answers).run)).toBe("local");
    expect(await judge(head("tip"), base, true, fakeRun({ ...answers, "rev-list --count tip --not --remotes": ok("0\n") }).run)).toBeNull();
  });

  test("in a repository with no remote, nothing is local", async () => {
    const { run, calls } = fakeRun({
      "diff --name-only -z --no-renames base...tip": ok("a.txt\0"),
      "diff --name-only -z --no-renames base tip": ok("a.txt\0"),
    });
    expect(await judge(head("tip"), { ...base, ref: "refs/heads/main" }, false, run)).toBeNull();
    expect(calls).toHaveLength(2);
  });

  test("a branch with nothing of its own is merged only when its tip is off the default branch's first-parent line", async () => {
    const merged = fakeRun({ "diff --name-only -z --no-renames base...tip": ok(""), "rev-list --first-parent base --not tip^@": ok("base\nm1\n") });
    expect(await judge(head("tip"), base, true, merged.run)).toBe("merged");
    const fresh = fakeRun({ "diff --name-only -z --no-renames base...tip": ok(""), "rev-list --first-parent base --not tip^@": ok("base\ntip\n") });
    expect(await judge(head("tip"), base, true, fresh.run)).toBeNull();
  });

  test("a git error gives no mark", async () => {
    expect(await judge(head("tip"), base, true, fakeRun({}).run)).toBeNull();
    expect(await judge(head("tip"), base, true, fakeRun({ "diff --name-only -z --no-renames base...tip": ok("a\0") }).run)).toBeNull();
  });
});

describe("judging branches in a real repository", () => {
  test("marks squash and merge-commit merges, and local-only work, but not a fresh branch or a pushed one", async () => {
    const root = tempDir();
    const remote = join(root, "remote.git");
    const app = join(root, "app");
    sh(root, "init", "-q", "--bare", remote);
    mkdirSync(app);
    sh(app, "init", "-q");
    commit(app, "README.md", "x\n");
    sh(app, "remote", "add", "origin", remote);
    sh(app, "push", "-q", "-u", "origin", "main");
    sh(app, "branch", "fresh");
    sh(app, "switch", "-q", "-c", "squash");
    commit(app, "a.txt", "1\n");
    commit(app, "a.txt", "2\n");
    commit(app, "b.txt", "b\n");
    sh(app, "push", "-q", "-u", "origin", "squash");
    sh(app, "switch", "-q", "-c", "merged", "main");
    commit(app, "c.txt", "c\n");
    sh(app, "push", "-q", "-u", "origin", "merged");
    sh(app, "switch", "-q", "-c", "local", "main");
    commit(app, "d.txt", "d\n");
    sh(app, "switch", "-q", "-c", "pushed", "main");
    commit(app, "e.txt", "e\n");
    sh(app, "push", "-q", "-u", "origin", "pushed");
    sh(app, "switch", "-q", "-c", "nou", "main");
    commit(app, "f.txt", "f\n");
    sh(app, "push", "-q", "origin", "nou");
    sh(app, "switch", "-q", "main");
    sh(app, "merge", "-q", "--squash", "squash");
    sh(app, "commit", "-q", "-m", "Squash");
    sh(app, "merge", "-q", "--no-ff", "-m", "Merge", "merged");
    commit(app, "g.txt", "g\n");
    sh(app, "push", "-q", "origin", "main");
    sh(app, "push", "-q", "origin", "--delete", "squash");
    sh(app, "fetch", "-q", "--prune");
    sh(app, "remote", "set-head", "origin", "main");
    const common = join(app, ".git");
    const parsed = parseRefs(sh(common, "for-each-ref", `--format=${REFS_FORMAT}`, "refs/heads", "refs/remotes"));
    const found = baseOf(parsed);
    expect(found?.name).toBe("origin/main");
    expect(parsed.heads.squash?.gone).toBe(true);
    const run = async (args: string[]) => realGit(common, args);
    const marks: Record<string, unknown> = {};
    for (const branch of ["squash", "merged", "fresh", "local", "pushed", "nou"]) marks[branch] = await judge(parsed.heads[branch], found, remotesKey(parsed) !== "", run);
    expect(marks).toEqual({ squash: "merged", merged: "merged", fresh: null, local: "local", pushed: null, nou: null });
  });
});

describe("which branches need judging", () => {
  const repo = {
    checkouts: [
      { path: "/r/app", branch: "main", main: true },
      { path: "/w/one", branch: "one", main: false },
      { path: "/w/two", branch: "two", main: false },
      { path: "/w/loose", branch: null, main: false },
    ],
    refs: { main: head("m"), one: head("o1"), two: head("t1", { upstream: "refs/remotes/origin/two" }) },
    base,
    remotes: "refs/remotes/origin/main=base",
  };

  test("every worktree's branch at first, never the main checkout or a detached one", () => {
    expect(dueMarks(repo, {}).map((one) => one.branch)).toEqual(["one", "two"]);
    expect(dueMarks(undefined, {})).toEqual([]);
  });

  test("not again while its tip, the default branch, its upstream and the remotes stay as they were", () => {
    const known = Object.fromEntries(dueMarks(repo, {}).map((one) => [one.branch, { key: one.key, sha: one.head.sha, mark: null }]));
    expect(dueMarks(repo, known)).toEqual([]);
    expect(dueMarks({ ...repo, base: { ...base, sha: "moved" } }, known).map((one) => one.branch)).toEqual(["one", "two"]);
    expect(dueMarks({ ...repo, remotes: "other" }, known).map((one) => one.branch)).toEqual(["one", "two"]);
    expect(dueMarks({ ...repo, refs: { ...repo.refs, one: head("o2") } }, known).map((one) => one.branch)).toEqual(["one"]);
    expect(dueMarks({ ...repo, refs: { ...repo.refs, two: head("t1", { upstream: "refs/remotes/origin/two", gone: true }) } }, known).map((one) => one.branch)).toEqual(["two"]);
  });

  test("a merged branch stays merged while its tip stays, wherever the default branch goes", () => {
    const known = { one: { key: "old", sha: "o1", mark: "merged" }, two: { key: "old", sha: "t1", mark: null } };
    expect(dueMarks(repo, known).map((one) => one.branch)).toEqual(["two"]);
  });

  test("the key changes with what the verdict reads", () => {
    expect(markKey(head("a"), base, "r")).toBe("a|base||r");
    expect(markKey(head("a", { upstream: "u" }), null, "")).toBe("a||u|");
    expect(markKey(head("a", { upstream: "u", gone: true }), base, "")).toBe("a|base||");
  });
});

describe("a row's mark", () => {
  const repo = { refs: { one: head("o1") } };

  test("shows only while the branch is at the tip it was judged on", () => {
    expect(markFor(repo, { one: { key: "k", sha: "o1", mark: "merged" } }, "one")).toBe("merged");
    expect(markFor(repo, { one: { key: "k", sha: "o0", mark: "merged" } }, "one")).toBeNull();
    expect(markFor(repo, {}, "one")).toBeNull();
    expect(markFor(repo, { one: { key: "k", sha: "o1", mark: "merged" } }, null)).toBeNull();
  });

  test("merged reads in the done tone and names the default branch; local in gray", () => {
    expect(markLook("merged", base)).toEqual({ label: "merged", tone: "done", tooltip: "Merged into origin/main" });
    expect(markLook("merged", null)?.tooltip).toBe("Merged into the default branch");
    expect(markLook("local", base)).toEqual({ label: "local", tone: "neutral", tooltip: "Not pushed anywhere: only on this computer" });
    expect(markLook(null, base)).toBeNull();
  });
});

describe("what git lists", () => {
  test("a locked worktree, with or without a reason", () => {
    const text = ["worktree /r/app", "HEAD a", "branch refs/heads/main", "", "worktree /w/one", "HEAD b", "branch refs/heads/one", "locked", "", "worktree /w/two", "HEAD c", "branch refs/heads/two", "locked on a USB disk", "", "worktree /w/three", "HEAD d", "branch refs/heads/three", ""].join("\n");
    expect([...lockedIn(text)]).toEqual(["/w/one", "/w/two"]);
    expect([...lockedIn(undefined)]).toEqual([]);
  });

  test("the branches a stash was made on", () => {
    const text = ["WIP on feat/a: abc123 Fix it", "On feat/b: keep this", "WIP on (no branch): abc Detached", "autostash"].join("\n");
    expect([...stashedBranches(text)]).toEqual(["feat/a", "feat/b", "(no branch)"]);
  });
});

describe("what Clean up merged removes", () => {
  const rows = [{ path: "/w/one", branch: "one", sha: "o1" }];
  const facts = (over = {}) => ({
    checkouts: [
      { path: "/r/app", branch: "main", main: true },
      { path: "/w/one", branch: "one", main: false },
    ],
    locked: new Set<string>(),
    heads: { one: { sha: "o1" } },
    stashed: new Set<string>(),
    status: { "/w/one": ok("") },
    ignored: { "/w/one": ok("node_modules/\0docs\0.DS_Store\0") },
    links: { "/w/one": new Set(["docs"]) },
    places: ["/r/app", "/w/one-two"],
    terminals: ["/elsewhere"],
    ...over,
  });
  const reason = (over = {}) => cleanupPlan(rows, facts(over))[0]?.reason;

  test("a clean, merged worktree no space shows goes", () => {
    expect(cleanupPlan(rows, facts())).toEqual([{ path: "/w/one", branch: "one", sha: "o1", reason: null }]);
  });

  test("anything that would lose work, or that a space or a terminal is in, stays and says why", () => {
    expect(reason({ checkouts: [{ path: "/r/app", branch: "main", main: true }] })).toBe("Gone already");
    expect(reason({ checkouts: [{ path: "/w/one", branch: "one", main: true }] })).toBe("Main checkout");
    expect(reason({ locked: new Set(["/w/one"]) })).toBe("Locked");
    expect(reason({ checkouts: [{ path: "/w/one", branch: "other", main: false }] })).toBe("On another branch now");
    expect(reason({ heads: { one: { sha: "o2" } } })).toBe("New commits since");
    expect(reason({ places: ["/w/one/src"] })).toBe("Open in a space");
    expect(reason({ terminals: ["/w/one"] })).toBe("A terminal is in it");
    expect(reason({ status: { "/w/one": ok("?? new.txt\n") } })).toBe("Uncommitted changes");
    expect(reason({ stashed: new Set(["one"]) })).toBe("Has a stash");
    expect(reason({ ignored: { "/w/one": ok(".env\0docs\0") } })).toBe("Ignored files: .env");
    expect(reason({ links: {} })).toBe("Ignored files: docs");
  });

  test("what git couldn't answer stays", () => {
    expect(reason({ checkouts: null })).toBe("Can't read the worktrees");
    expect(reason({ heads: null })).toBe("Can't read its branch");
    expect(reason({ status: {} })).toBe("Can't read its changes");
    expect(reason({ status: { "/w/one": { code: 128, stdout: "", stderr: "fatal" } } })).toBe("Can't read its changes");
    expect(reason({ stashed: null })).toBe("Can't read the stash");
    expect(reason({ ignored: {} })).toBe("Can't read its ignored files");
    expect(reason({ ignored: { "/w/one": { code: 128, stdout: "", stderr: "fatal" } } })).toBe("Can't read its ignored files");
  });

  test("ignored files lose nothing only when they are links or node_modules (and Finder's .DS_Store)", () => {
    const entries = nulList(".env\0data.db\0docs\0node_modules\0pkg/node_modules/\0.DS_Store\0sub/.DS_Store\0real/\0cache/\0");
    expect(linkCandidates(entries)).toEqual([".env", "data.db", "docs"]);
    expect(lostIgnored(entries, readLinks("./docs\0"))).toEqual([".env", "data.db", "real/", "cache/"]);
    expect(lostIgnored(["node_modules", "a/b/node_modules/", ".DS_Store"])).toEqual([]);
    expect(linkCandidates(Array.from({ length: LINK_CHECK + 5 }, (_, at) => `f${at}`))).toHaveLength(LINK_CHECK);
  });

  test("names the first three ignored entries, then how many more", () => {
    expect(ignoredNote([".env", "data.db"])).toBe("Ignored files: .env, data.db");
    expect(ignoredNote([".env", "data.db", "docs/", "a", "b"])).toBe("Ignored files: .env, data.db, docs/ +2");
  });

  test("in a real worktree, keeps a .env, a database and a real folder, and passes links and node_modules", async () => {
    const root = realpathSync(tempDir());
    const app = join(root, "app");
    mkdirSync(join(app, "docs"), { recursive: true });
    sh(app, "init", "-q");
    writeFileSync(join(app, ".gitignore"), "node_modules\n.env\n*.db\n/docs\n/notes\n.DS_Store\nempty/\n");
    commit(app, ".gitignore", "node_modules\n.env\n*.db\n/docs\n/notes\n.DS_Store\nempty/\n");
    const safe = join(root, "safe");
    const kept = join(root, "kept");
    sh(app, "worktree", "add", "-q", "-b", "safe", safe);
    sh(app, "worktree", "add", "-q", "-b", "kept", kept);
    for (const tree of [safe, kept]) {
      symlinkSync(join(app, "docs"), join(tree, "docs"));
      mkdirSync(join(tree, "node_modules", "pkg"), { recursive: true });
      writeFileSync(join(tree, "node_modules", "pkg", "index.js"), "x");
      writeFileSync(join(tree, ".DS_Store"), "x");
      mkdirSync(join(tree, "empty"));
    }
    writeFileSync(join(kept, ".env"), "SECRET=1\n");
    writeFileSync(join(kept, "data.db"), "rows");
    mkdirSync(join(kept, "notes"));
    writeFileSync(join(kept, "notes", "plan.md"), "# plan\n");
    const lost = (tree: string) => {
      const entries = nulList(realGit(tree, IGNORED).stdout);
      const asks = linkCandidates(entries);
      const found = Bun.spawnSync(["find", ...asks.map((entry) => `./${entry}`), "-maxdepth", "0", "-type", "l", "-print0"], { cwd: tree, stdout: "pipe" });
      return lostIgnored(entries, readLinks(found.stdout.toString()));
    };
    expect(lost(safe)).toEqual([]);
    expect(lost(kept)).toEqual([".env", "data.db", "notes/"]);
    expect(ignoredNote(lost(kept))).toBe("Ignored files: .env, data.db, notes/");
  });

  test("the popup is as tall as its rows, up to six", () => {
    const { pad, head: top, gap, row, foot } = CLEANUP_POPUP;
    expect(cleanupHeight(1)).toBe(pad * 2 + top + gap + row + gap + foot);
    expect(cleanupHeight(3) - cleanupHeight(1)).toBe(2 * row);
    expect(cleanupHeight(20)).toBe(cleanupHeight(6));
  });
});

describe("removing", () => {
  const rows = [
    { path: "/w/one", branch: "one", sha: "o1" },
    { path: "/w/two", branch: "two", sha: "t1" },
  ];

  test("removes each worktree, then deletes its branch, in order", async () => {
    const { run, calls } = fakeRun({ "worktree remove /w/one": ok(), "branch -D one": ok(), "worktree remove /w/two": ok(), "branch -D two": ok() });
    expect(await removeMerged(rows, run)).toEqual({ removed: rows, failed: null });
    expect(calls).toEqual(["worktree remove /w/one", "branch -D one", "worktree remove /w/two", "branch -D two"]);
  });

  test("a failure stops there and says which and why", async () => {
    const refused = fakeRun({ "worktree remove /w/one": { code: 128, stdout: "", stderr: "fatal: '/w/one' contains modified or untracked files, use --force to delete it\n" } });
    expect(await removeMerged(rows, refused.run)).toEqual({ removed: [], failed: { ...rows[0], message: "fatal: '/w/one' contains modified or untracked files, use --force to delete it" } });
    expect(refused.calls).toEqual(["worktree remove /w/one"]);
    const kept = fakeRun({ "worktree remove /w/one": ok(), "branch -D one": { code: 1, stdout: "", stderr: "error: branch 'one' not found\n" } });
    expect(await removeMerged(rows, kept.run)).toEqual({ removed: [rows[0]], failed: { ...rows[0], message: "Removed its folder, kept the branch: error: branch 'one' not found" } });
    expect(kept.calls).toEqual(["worktree remove /w/one", "branch -D one"]);
  });

  test("a git that can't start stops too", async () => {
    const run = async () => {
      throw new Error("spawn git ENOENT");
    };
    expect(await removeMerged(rows, run)).toEqual({ removed: [], failed: { ...rows[0], message: "spawn git ENOENT" } });
  });

  test("in a real repository, from its git folder, a clean worktree and its branch go and a changed one stops the run", async () => {
    const root = tempDir();
    const app = join(root, "app");
    mkdirSync(app);
    sh(app, "init", "-q");
    commit(app, "README.md", "x\n");
    sh(app, "worktree", "add", "-q", "-b", "done", join(root, "done"));
    sh(app, "worktree", "add", "-q", "-b", "dirty", join(root, "dirty"));
    writeFileSync(join(root, "dirty", "new.txt"), "work\n");
    sh(app, "worktree", "add", "-q", "-b", "later", join(root, "later"));
    const common = join(app, ".git");
    const run = async (args: string[]) => realGit(common, args);
    const result = await removeMerged(
      [
        { path: join(root, "done"), branch: "done" },
        { path: join(root, "dirty"), branch: "dirty" },
        { path: join(root, "later"), branch: "later" },
      ],
      run,
    );
    expect(result.removed.map((row) => row.branch)).toEqual(["done"]);
    expect(result.failed?.branch).toBe("dirty");
    expect(result.failed?.message).toContain("modified or untracked");
    expect(existsSync(join(root, "done"))).toBe(false);
    expect(existsSync(join(root, "dirty", "new.txt"))).toBe(true);
    expect(existsSync(join(root, "later"))).toBe(true);
    expect(sh(app, "branch", "--list", "done", "dirty", "later").split("\n").map((line) => line.replace(/^[*+ ]+/, "")).filter(Boolean)).toEqual(["dirty", "later"]);
  });
});

describe("the space menu", () => {
  test("offers Clean up merged… after the worktree items, and opens the tree's own cleanup popup", () => {
    const home = tempDir();
    makeHerdrHome(home);
    const menu = generate([], { home, version: "0.1.10", repo, bun: "/bin/bun" }).mods["nuoh-menu"]?.["main.js"] ?? "";
    expect(menu).toContain('        ...(p.cleanup ? [["Clean up merged…", "spaces-cleanup", p.cleanup]] : []),\n        ...(p.folder ?');
    expect(menu).toContain('  if (command === "spaces-cleanup") return "mods/workspace-chrome/archive.svg";');
    expect(menu).toContain(`    if (it[1] === "spaces-cleanup") return openOverlay({ mod: "nuoh-spaces-tree", kind: "popup", width: ${CLEANUP_POPUP.width}, height: it[2].height, props: { ...it[2], role: "cleanup" } });`);
  });
});
