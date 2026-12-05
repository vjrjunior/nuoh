import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  checkoutDirs,
  ignoredIn,
  LINKS_FILE,
  linkList,
  linksToMake,
  linksToRemove,
  linkWorktree,
  parseProbe,
  pathsIn,
  pointsInto,
  unlinkWorktree,
} from "../lib/worktree-links.js";
import { localIo } from "../scripts/worktree-links";
import { removeTempDirs, repo, run, tempDir } from "./helpers";

afterEach(removeTempDirs);

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

function git(cwd: string, ...args: string[]): string {
  const done = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd, env: GIT_ENV });
  if (done.exitCode !== 0) throw new Error(done.stderr.toString());
  return done.stdout.toString();
}

function repoWith(ignore: string, list?: string): { main: string; top: string } {
  const root = tempDir();
  const main = join(root, "app");
  mkdirSync(main);
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, ".gitignore"), ignore);
  if (list !== undefined) writeFileSync(join(main, ".worktreelinks"), list);
  git(main, "add", ".");
  git(main, "commit", "-q", "-m", "start");
  const top = join(root, "worktrees", "feat-x");
  git(main, "worktree", "add", "-q", "-b", "feat/x", top);
  return { main, top };
}

const isLink = (path: string) => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true;
const probeOf = (entries: Record<string, [boolean, string, string?]>) =>
  new Map(Object.entries(entries).map(([path, [inMain, state, target]]) => [path, { inMain, state, target: target ?? "" }]));

describe("the list", () => {
  test("takes one relative path per line, without blanks, comments, doubles or trailing slashes", () => {
    expect(pathsIn("docs\n\n# notes\n./plans/\ndocs\n  .env  \r\nweb/node_modules\n")).toEqual(["docs", "plans", ".env", "web/node_modules"]);
  });

  test("refuses paths that leave the checkout or reach git", () => {
    expect(pathsIn("/etc\n../up\na/../b\n.git\nsub/.git/hooks\na//b\nok\ntab\there\n")).toEqual(["ok"]);
  });

  test("always starts with node_modules, once", () => {
    expect(linkList(null)).toEqual(["node_modules"]);
    expect(linkList("docs\nnode_modules\n")).toEqual(["node_modules", "docs"]);
  });
});

describe("what to link", () => {
  test("reads the probe line by line, in the order asked", () => {
    const probe = parseProbe(["a", "b"], "1\tfree\t\n0\tlink\t/main/b\n");
    expect(probe.get("a")).toEqual({ inMain: true, state: "free", target: "" });
    expect(probe.get("b")).toEqual({ inMain: false, state: "link", target: "/main/b" });
  });

  test("a probe with a line more or less than asked says nothing", () => {
    expect(parseProbe(["a"], "1\tfree\t\n1\tfree\t\n").size).toBe(0);
    expect(parseProbe(["a", "b"], "1\tfree\t\n").size).toBe(0);
    expect(parseProbe(["a"], "").size).toBe(0);
  });

  test("a probe whose output lost its last newline or trailing tab still reads", () => {
    expect(parseProbe(["a", "b"], "1\tfree\t\n1\tlink\t/main/b").get("b")).toEqual({ inMain: true, state: "link", target: "/main/b" });
    expect(parseProbe(["a"], "1\tfree").get("a")).toEqual({ inMain: true, state: "free", target: "" });
  });

  test("links only what the main checkout has, the worktree leaves free and git ignores", () => {
    const probe = probeOf({ node_modules: [true, "free"], docs: [true, "free"], gone: [false, "free"], taken: [true, "taken"], deep: [true, "nowhere"], kept: [true, "free"] });
    expect(linksToMake(["node_modules", "docs", "gone", "taken", "deep", "kept"], probe, ignoredIn("node_modules\ndocs\ngone\ntaken\ndeep\n"))).toEqual(["node_modules", "docs"]);
  });

  test("removes only links that point into the main checkout", () => {
    const probe = probeOf({ docs: [true, "link", "/r/app/docs"], other: [true, "link", "/elsewhere/docs"], near: [true, "link", "/r/application/x"], dir: [true, "taken"] });
    expect(linksToRemove(["docs", "other", "near", "dir"], probe, "/r/app")).toEqual(["docs"]);
    expect(pointsInto("/r/app", "/r/app")).toBe(false);
    expect(pointsInto("/r/app/x", "")).toBe(false);
  });

  test("tells a linked worktree from the main checkout", () => {
    expect(checkoutDirs("/r/app/.git\n/r/app/.git/worktrees/x\n")).toEqual({ main: "/r/app", gitDir: "/r/app/.git/worktrees/x", linked: true });
    expect(checkoutDirs("/r/app/.git\n/r/app/.git\n")?.linked).toBe(false);
    expect(checkoutDirs("C:/r/app/.git\nC:/r/app/.git/worktrees/x\n")).toBeNull();
  });
});

describe("in a real repository", () => {
  test("links node_modules and the listed folders the main checkout has, and records them in the worktree's git folder", async () => {
    const { main, top } = repoWith("/docs\nnode_modules\n.env\n", "docs\n.env\nmissing\n");
    mkdirSync(join(main, "docs"));
    writeFileSync(join(main, "docs/plan.md"), "plan");
    mkdirSync(join(main, "node_modules/x"), { recursive: true });
    writeFileSync(join(main, ".env"), "k=v");
    expect(await linkWorktree(localIo, top)).toEqual(["node_modules", "docs", ".env"]);
    expect(readlinkSync(join(top, "docs"))).toBe(join(main, "docs"));
    expect(readFileSync(join(top, "docs/plan.md"), "utf8")).toBe("plan");
    expect(isLink(join(top, "node_modules"))).toBe(true);
    expect(existsSync(join(top, "missing"))).toBe(false);
    expect(git(top, "status", "--porcelain")).toBe("");
    const gitDir = git(top, "rev-parse", "--absolute-git-dir").trim();
    expect(readFileSync(join(gitDir, LINKS_FILE), "utf8")).toBe("node_modules\ndocs\n.env\n");
  });

  test("leaves a path git would show as a new file: a folder ignored only as a folder", async () => {
    const { main, top } = repoWith("docs/\nnode_modules/\n", "docs\n");
    mkdirSync(join(main, "docs"));
    mkdirSync(join(main, "node_modules"));
    expect(await linkWorktree(localIo, top)).toEqual([]);
    expect(existsSync(join(top, "docs"))).toBe(false);
  });

  test("never replaces what the worktree has, and needs the folder it goes in", async () => {
    const { main, top } = repoWith("/docs\nnode_modules\nweb/node_modules\n", "docs\nweb/node_modules\n");
    mkdirSync(join(main, "docs"));
    mkdirSync(join(main, "node_modules"));
    mkdirSync(join(main, "web/node_modules"), { recursive: true });
    mkdirSync(join(top, "docs"));
    writeFileSync(join(top, "docs/mine.md"), "mine");
    symlinkSync("/elsewhere", join(top, "node_modules"));
    expect(await linkWorktree(localIo, top)).toEqual([]);
    expect(readFileSync(join(top, "docs/mine.md"), "utf8")).toBe("mine");
    expect(readlinkSync(join(top, "node_modules"))).toBe("/elsewhere");
    expect(existsSync(join(top, "web"))).toBe(false);
  });

  test("reads the list from the main checkout, never the new worktree", async () => {
    const { main, top } = repoWith("/docs\n/plans\nnode_modules\n", "docs\n");
    mkdirSync(join(main, "docs"));
    mkdirSync(join(main, "plans"));
    writeFileSync(join(top, ".worktreelinks"), "plans\n");
    expect(await linkWorktree(localIo, top)).toEqual(["docs"]);
  });

  test("does nothing in the main checkout", async () => {
    const { main } = repoWith("node_modules\n");
    mkdirSync(join(main, "node_modules"));
    expect(await linkWorktree(localIo, main)).toEqual([]);
    expect(await unlinkWorktree(localIo, main)).toEqual([]);
  });

  test("unlinking removes the recorded links and nothing in the main checkout", async () => {
    const { main, top } = repoWith("/docs\nnode_modules\n", "docs\n");
    mkdirSync(join(main, "docs"));
    writeFileSync(join(main, "docs/plan.md"), "plan");
    mkdirSync(join(main, "node_modules"));
    await linkWorktree(localIo, top);
    expect(await unlinkWorktree(localIo, top)).toEqual(["node_modules", "docs"]);
    expect(existsSync(join(top, "docs"))).toBe(false);
    expect(existsSync(join(top, "node_modules"))).toBe(false);
    expect(readFileSync(join(main, "docs/plan.md"), "utf8")).toBe("plan");
    git(main, "worktree", "remove", top);
    expect(readFileSync(join(main, "docs/plan.md"), "utf8")).toBe("plan");
  });

  test("unlinking leaves a recorded path that is no longer a link into the main checkout", async () => {
    const { main, top } = repoWith("/docs\n/notes\nnode_modules\n", "docs\nnotes\n");
    mkdirSync(join(main, "docs"));
    mkdirSync(join(main, "notes"));
    await linkWorktree(localIo, top);
    const outside = join(tempDir(), "notes");
    mkdirSync(outside);
    localIo.run("rm", [join(top, "notes")]);
    symlinkSync(outside, join(top, "notes"));
    localIo.run("rm", [join(top, "docs")]);
    mkdirSync(join(top, "docs"));
    expect(await unlinkWorktree(localIo, top)).toEqual([]);
    expect(isLink(join(top, "notes"))).toBe(true);
    expect(existsSync(join(top, "docs"))).toBe(true);
  });

  test("a worktree with no record has nothing to unlink", async () => {
    const { main, top } = repoWith("node_modules\n");
    symlinkSync(join(main, "node_modules"), join(top, "node_modules"));
    expect(await unlinkWorktree(localIo, top)).toEqual([]);
    expect(isLink(join(top, "node_modules"))).toBe(true);
  });
});

describe("the script", () => {
  test("links and unlinks the worktree it's given, printing each path", async () => {
    const { main, top } = repoWith("/docs\nnode_modules\n", "docs\n");
    mkdirSync(join(main, "docs"));
    const linked = run(repo, "worktree-links.ts", ["link", top], GIT_ENV as Record<string, string>);
    expect(linked).toMatchObject({ code: 0, stdout: "docs\n" });
    expect(isLink(join(top, "docs"))).toBe(true);
    const unlinked = run(repo, "worktree-links.ts", ["unlink", top], GIT_ENV as Record<string, string>);
    expect(unlinked).toMatchObject({ code: 0, stdout: "docs\n" });
    expect(existsSync(join(top, "docs"))).toBe(false);
  });

  test("refuses the main checkout, a folder outside git and an unknown command", () => {
    const { main, top } = repoWith("node_modules\n");
    expect(run(repo, "worktree-links.ts", ["link", main], GIT_ENV as Record<string, string>).stderr).toContain("is the main checkout, not a worktree");
    expect(run(repo, "worktree-links.ts", ["link", tempDir()], GIT_ENV as Record<string, string>).stderr).toContain("is not in a git repository");
    const wrong = run(repo, "worktree-links.ts", ["copy", top], GIT_ENV as Record<string, string>);
    expect(wrong.code).toBe(1);
    expect(wrong.stderr).toContain("usage: worktree-links.ts link|unlink <worktree>");
  });
});
