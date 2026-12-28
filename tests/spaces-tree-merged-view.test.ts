import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { click as press, flush, herdr, makeCx, type Node, texts } from "./app-mocks";
import { reset, SpacesTree, app, common, fire, pathTo, setup, space, timers } from "./spaces-tree-harness";
import { cleanupHeight, IGNORED, MENU_ROW } from "../mods/spaces-tree/merged.js";
import { removeTempDirs, tempDir } from "./helpers";

beforeEach(reset);
afterEach(removeTempDirs);

type Result = { code: number; stdout: string; stderr: string };
const ok = (stdout = ""): Result => ({ code: 0, stdout, stderr: "" });
const PREFIX = ["--no-optional-locks", "-c", "core.fsmonitor=false"];
const FOR_EACH = "for-each-ref --format=%(refname)%09%(upstream:track)%09%(committerdate:unix)%09%(objectname)%09%(upstream)%09%(symref) refs/heads refs/remotes";

const LIST = ["worktree /r/app", "HEAD m1", "branch refs/heads/main", "", "worktree /w/app/one", "HEAD o1", "branch refs/heads/one", "", "worktree /w/app/two", "HEAD t1", "branch refs/heads/two", ""].join("\n");
const REFS = [
  "refs/heads/main\t\t30\tm1\trefs/remotes/origin/main\t",
  "refs/heads/one\t[gone]\t20\to1\trefs/remotes/origin/one\t",
  "refs/heads/two\t\t10\tt1\t\t",
  "refs/remotes/origin/HEAD\t\t30\tm1\t\trefs/remotes/origin/main",
  "refs/remotes/origin/main\t\t30\tm1\t\t",
].join("\n");

function gitAnswers(answers: Record<string, Result | ((cwd: unknown) => Result)>) {
  const calls: { args: string[]; cwd: unknown }[] = [];
  herdr.exec = (async (command: string, args: string[], options: { cwd?: unknown }) => {
    expect(command).toBe("git");
    expect(args.slice(0, 3)).toEqual(PREFIX);
    const rest = args.slice(3);
    calls.push({ args: rest, cwd: options?.cwd });
    const answer = answers[rest.join(" ")];
    if (typeof answer === "function") return answer(options?.cwd);
    return answer ?? { code: 1, stdout: "", stderr: `no answer for ${rest.join(" ")}` };
  }) as never;
  return calls;
}

const repoAnswers = {
  "worktree list --porcelain": ok(LIST),
  [FOR_EACH]: ok(REFS),
  "diff --name-only -z --no-renames m1...o1": ok("a.txt\0"),
  "diff --name-only -z --no-renames m1 o1": ok("z.txt\0"),
  "diff --name-only -z --no-renames m1...t1": ok("b.txt\0"),
  "diff --name-only -z --no-renames m1 t1": ok("b.txt\0"),
  "rev-list --count t1 --not --remotes": ok("1\n"),
};

const twoWorktrees = [
  { path: "/r/app", branch: "main", main: true },
  { path: "/w/app/one", branch: "one", main: false },
  { path: "/w/app/two", branch: "two", main: false },
];

async function judged() {
  const view = setup(twoWorktrees);
  const live = makeCx();
  const calls = gitAnswers(repoAnswers);
  await view.readRepo(common, live);
  await flush();
  return { view, calls, live };
}

const kid = (view: { render(): Node }, path: string) => pathTo(view.render(), `kid-${path}`)?.at(-1) as Node;

describe("marks on worktree rows", () => {
  test("a worktree whose checks fail reads failing in place of its own mark, unless another mod's line covers it", async () => {
    const { view } = await judged();
    const state: Record<string, unknown> = { "checks.state": { '[null,"/w/app/two"]': { state: "failing", failed: [{ name: "test" }] }, '[null,"/w/app/one"]': { state: "passed", failed: [] } } };
    const before = herdr.shared as (key: string) => unknown;
    herdr.shared = ((key: string) => state[key] ?? before(key)) as never;
    expect(texts(kid(view, "/w/app/two"))).toContain("failing");
    expect(texts(kid(view, "/w/app/two"))).not.toContain("local");
    expect(texts(kid(view, "/w/app/one"))).toContain("merged");
    state["spaces-tree.lines"] = { "/w/app/two": { text: "PR open", tone: "blocked" } };
    expect(texts(kid(view, "/w/app/two"))).not.toContain("failing");
  });

  test("a squash-merged worktree reads merged and a local-only one reads local, through the mod's git", async () => {
    const { view, calls } = await judged();
    expect(texts(kid(view, "/w/app/one"))).toContain("merged");
    expect(texts(kid(view, "/w/app/two"))).toContain("local");
    expect(texts(kid(view, "/w/app/two"))).not.toContain("merged");
    expect(calls.every((call) => call.cwd === common)).toBe(true);
    const mark = pathTo(view.render(), "kid-/w/app/one-mark")?.at(-1) as Node;
    expect(mark.calls.find(([name]) => name === "tooltip")?.[1]).toEqual(["Merged into origin/main"]);
  });

  test("reading the repository again with nothing changed judges nothing again", async () => {
    const { view, calls, live } = await judged();
    const before = calls.length;
    await view.readRepo(common, live);
    await flush();
    expect(calls.slice(before).map((call) => call.args[0])).toEqual(["worktree", "for-each-ref"]);
  });

  test("a new commit on a branch judges that branch alone, and its old mark goes until then", async () => {
    const { view, live } = await judged();
    const calls = gitAnswers({
      ...repoAnswers,
      [FOR_EACH]: ok(REFS.replace("\to1\t", "\to2\t")),
      "diff --name-only -z --no-renames m1...o2": ok("a.txt\0"),
      "diff --name-only -z --no-renames m1 o2": ok("a.txt\0"),
      "rev-list --count o2 --not --remotes": ok("1\n"),
    });
    view.repos[common].refs.one.sha = "o2";
    expect(texts(kid(view, "/w/app/one"))).not.toContain("merged");
    await view.readRepo(common, live);
    await flush();
    expect(texts(kid(view, "/w/app/one"))).toContain("local");
    expect(calls.map((call) => call.args.join(" ")).slice(2)).toEqual(["diff --name-only -z --no-renames m1...o2", "diff --name-only -z --no-renames m1 o2", "rev-list --count o2 --not --remotes"]);
  });

  test("a repository without a default branch marks nothing and runs no verdict", async () => {
    const view = setup(twoWorktrees);
    const calls = gitAnswers({ ...repoAnswers, [FOR_EACH]: ok("refs/heads/trunk\t\t1\tx\t\t\nrefs/heads/one\t\t1\to1\t\t\n") });
    await view.readRepo(common, makeCx());
    await flush();
    expect(calls.map((call) => call.args[0])).toEqual(["worktree", "for-each-ref"]);
    expect(texts(kid(view, "/w/app/one"))).not.toContain("merged");
  });
});

describe("the repository's menu", () => {
  const openMenu = (view: { render(): Node }) => {
    fire(pathTo(view.render(), `head-${common}`) as Node[], "down:right");
    return app.overlays.find((spec) => spec.mod === "menu") as Record<string, any>;
  };

  test("offers Clean up merged… with the merged worktrees, and grows a row for it", async () => {
    const { view } = await judged();
    const menu = openMenu(view);
    expect(menu.props.cleanup).toEqual({ common, name: "app", base: "origin/main", height: cleanupHeight(1), rows: [{ path: "/w/app/one", branch: "one", sha: "o1" }] });
    expect(menu.height).toBe(292 + MENU_ROW);
  });

  test("leaves it out while nothing is merged", () => {
    const menu = openMenu(setup(twoWorktrees));
    expect(menu.props.cleanup).toBeUndefined();
    expect(menu.height).toBe(292);
  });
});

describe("the Clean up merged popup", () => {
  beforeEach(() => {
    app.spaces = [];
  });

  const STATUS = "status --porcelain";
  const rows = [
    { path: "/w/app/one", branch: "one", sha: "o1" },
    { path: "/w/app/two", branch: "two", sha: "t1" },
  ];
  const popupAnswers = (over: Record<string, Result | ((cwd: unknown) => Result)> = {}) => ({
    "worktree list --porcelain": ok(LIST),
    "for-each-ref --format=%(refname)%09%(upstream:track)%09%(committerdate:unix)%09%(objectname)%09%(upstream)%09%(symref) refs/heads": ok(REFS),
    "stash list --format=%gs": ok("On main: old\n"),
    [STATUS]: ok(""),
    [IGNORED.join(" ")]: ok("node_modules/\0"),
    "worktree remove /w/app/one": ok(),
    "branch -D one": ok(),
    "worktree remove /w/app/two": ok(),
    "branch -D two": ok(),
    ...over,
  });
  const notices: Record<string, unknown>[] = [];

  async function popup(answers = popupAnswers(), given = rows) {
    notices.length = 0;
    herdr.notify = ((spec: Record<string, unknown>) => {
      notices.push(spec);
      return "n";
    }) as never;
    herdr.terminals = (() => [{ address: "t1", state: "live", cwd: "/r/app" }]) as never;
    const calls = gitAnswers(answers);
    app.props = { role: "cleanup", common, name: "app", base: "origin/main", rows: given, height: cleanupHeight(given.length), overlay: "o1" };
    const view = new SpacesTree();
    const live = makeCx();
    view.init({}, live);
    await flush();
    return { view, calls, live };
  }

  const button = (view: { render(): Node }) => pathTo(view.render(), "cleanup-go")?.at(-1) as Node;
  const row = (view: { render(): Node }, path: string) => texts(pathTo(view.render(), `cleanup-row-${path}`)?.at(-1) as Node);

  test("lists the merged worktrees and what will go, reading git once each", async () => {
    const { view, calls } = await popup();
    expect(texts(view.render())).toEqual(expect.arrayContaining(["Clean up merged", "app · merged into origin/main"]));
    expect(row(view, "/w/app/one")).toEqual(["one", "Will be removed"]);
    expect(row(view, "/w/app/two")).toEqual(["two", "Will be removed"]);
    expect(texts(button(view))).toEqual(["Clean up"]);
    const cwdOf = (args: string) => calls.filter((call) => call.args.join(" ") === args).map((call) => call.cwd);
    expect(cwdOf(STATUS)).toEqual(["/w/app/one", "/w/app/two"]);
    expect(cwdOf(IGNORED.join(" "))).toEqual(["/w/app/one", "/w/app/two"]);
    expect(cwdOf("stash list --format=%gs")).toEqual(["/r/app"]);
    expect(calls.filter((call) => ["worktree", "for-each-ref"].includes(call.args[0] as string)).every((call) => call.cwd === common)).toBe(true);
  });

  test("keeps a worktree a space shows, one with changes and one with a stash, and says why", async () => {
    app.spaces = [space("w", { folder: "/w/app/one" })];
    const { view } = await popup(popupAnswers({ [STATUS]: (cwd) => (cwd === "/w/app/two" ? ok(" M a.txt\n") : ok("")) }));
    expect(row(view, "/w/app/one")).toEqual(["one", "Open in a space"]);
    expect(row(view, "/w/app/two")).toEqual(["two", "Uncommitted changes"]);
    expect(button(view).calls.find(([name]) => name === "opacity")?.[1]).toEqual([0.4]);
    const stashed = await popup(popupAnswers({ "stash list --format=%gs": ok("WIP on two: abc Half done\n") }));
    expect(row(stashed.view, "/w/app/two")).toEqual(["two", "Has a stash"]);
  });

  test("the first click says how many will go, the second removes each and deletes its branch, then closes", async () => {
    const { view, calls, live } = await popup();
    press(button(view), live);
    expect(texts(button(view))).toEqual(["Remove 2 worktrees"]);
    expect(calls.some((call) => call.args[0] === "worktree" && call.args[1] === "remove")).toBe(false);
    const before = calls.length;
    press(button(view), live);
    await flush();
    const after = calls.slice(before).map((call) => call.args.join(" "));
    expect(after.filter((call) => /^(worktree remove|branch -D)/.test(call))).toEqual(["worktree remove /w/app/one", "branch -D one", "worktree remove /w/app/two", "branch -D two"]);
    expect(after).toContain(STATUS);
    expect(calls.slice(before).filter((call) => /^(worktree|branch)$/.test(call.args[0] ?? "") && call.args[1] !== "list").every((call) => call.cwd === common)).toBe(true);
    expect(notices).toEqual([{ title: "Removed 2 worktrees", body: "one, two", level: "success" }]);
    expect(app.closed).toEqual(["o1"]);
  });

  test("checks again before removing, and leaves what changed since", async () => {
    const answers = popupAnswers();
    const { view, calls, live } = await popup(answers);
    press(button(view), live);
    answers[STATUS] = (cwd) => (cwd === "/w/app/one" ? ok("?? new.txt\n") : ok(""));
    press(button(view), live);
    await flush();
    expect(calls.map((call) => call.args.join(" ")).filter((call) => /^(worktree remove|branch -D)/.test(call))).toEqual(["worktree remove /w/app/two", "branch -D two"]);
    expect(notices[0]?.title).toBe("Removed 1 worktree");
  });

  test("a failure stops there and says which, and the popup stays", async () => {
    const { view, calls, live } = await popup(popupAnswers({ "worktree remove /w/app/one": { code: 128, stdout: "", stderr: "fatal: '/w/app/one' is locked\n" } }));
    press(button(view), live);
    press(button(view), live);
    await flush();
    expect(calls.map((call) => call.args.join(" "))).not.toContain("worktree remove /w/app/two");
    expect(texts(view.render())).toContain("Stopped at one: fatal: '/w/app/one' is locked");
    expect(app.closed).toEqual([]);
    expect(notices).toEqual([]);
  });

  test("nothing that can go leaves the button disabled, and a press elsewhere or its time disarms it", async () => {
    app.spaces = [space("a", { folder: "/w/app/one" }), space("b", { folder: "/w/app/two" })];
    const blocked = await popup();
    press(button(blocked.view), blocked.live);
    expect(texts(button(blocked.view))).toEqual(["Clean up"]);
    app.spaces = [];
    const { view, live } = await popup(popupAnswers(), [rows[0] as (typeof rows)[number]]);
    press(button(view), live);
    expect(texts(button(view))).toEqual(["Remove 1 worktree"]);
    button(view).handlers.down_out?.[0]?.({}, live);
    expect(texts(button(view))).toEqual(["Clean up"]);
    press(button(view), live);
    live.afters.at(-1)?.(live);
    expect(texts(button(view))).toEqual(["Clean up"]);
    expect(timers).toEqual([]);
  });
});

describe("the Clean up merged popup in a real repository", () => {
  type Run = { code: number; stdout: string; stderr: string };
  const spawn = (command: string, args: string[], cwd?: unknown): Run => {
    const done = Bun.spawnSync([command, ...args], { cwd: typeof cwd === "string" ? cwd : undefined, stdout: "pipe", stderr: "pipe" });
    return { code: done.exitCode ?? 1, stdout: done.stdout.toString(), stderr: done.stderr.toString() };
  };
  const sh = (cwd: string, ...args: string[]) => {
    const done = spawn("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "init.defaultBranch=main", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], cwd);
    if (done.code !== 0) throw new Error(done.stderr);
    return done.stdout.trim();
  };

  test("keeps a worktree whose ignored files would be lost, removes one with only links and node_modules, and checks again at the second click", async () => {
    const root = realpathSync(tempDir());
    const main = join(root, "app");
    mkdirSync(join(main, "docs"), { recursive: true });
    sh(main, "init", "-q");
    writeFileSync(join(main, ".gitignore"), "node_modules\n.env\n*.db\n/docs\n");
    sh(main, "add", ".gitignore");
    sh(main, "commit", "-q", "-m", "first");
    const names = ["safe", "kept", "later", "stashed"];
    const trees = Object.fromEntries(names.map((name) => [name, join(root, name)]));
    for (const [name, path] of Object.entries(trees)) {
      sh(main, "worktree", "add", "-q", "-b", name, path);
      symlinkSync(join(main, "docs"), join(path, "docs"));
      mkdirSync(join(path, "node_modules", "pkg"), { recursive: true });
      writeFileSync(join(path, "node_modules", "pkg", "index.js"), "x");
    }
    writeFileSync(join(trees.kept as string, ".env"), "SECRET=1\n");
    writeFileSync(join(trees.kept as string, "data.db"), "rows");
    writeFileSync(join(trees.stashed as string, ".gitignore"), "changed\n");
    sh(trees.stashed as string, "stash", "-q");
    const git = join(main, ".git");
    herdr.exec = (async (command: string, args: string[], options: { cwd?: unknown }) => spawn(command, args, options?.cwd)) as never;
    herdr.terminals = (() => []) as never;
    herdr.notify = (() => "n") as never;
    app.spaces = [];
    app.props = { role: "cleanup", common: git, name: "app", base: "main", rows: names.map((name) => ({ path: trees[name], branch: name, sha: sh(main, "rev-parse", name) })), overlay: "o1" };
    const view = new SpacesTree();
    const live = makeCx();
    view.init({}, live);
    await flush(40);
    const row = (path: string) => texts(pathTo(view.render(), `cleanup-row-${path}`)?.at(-1) as Node);
    expect(row(trees.safe as string)).toEqual(["safe", "Will be removed"]);
    expect(row(trees.kept as string)).toEqual(["kept", "Ignored files: .env, data.db"]);
    expect(row(trees.later as string)).toEqual(["later", "Will be removed"]);
    expect(row(trees.stashed as string)).toEqual(["stashed", "Has a stash"]);
    const button = () => pathTo(view.render(), "cleanup-go")?.at(-1) as Node;
    press(button(), live);
    expect(texts(button())).toEqual(["Remove 2 worktrees"]);
    writeFileSync(join(trees.later as string, "cache.db"), "rows");
    press(button(), live);
    for (let round = 0; round < 50 && app.closed.length === 0; round++) await flush(4);
    expect(app.closed).toEqual(["o1"]);
    expect(existsSync(trees.safe as string)).toBe(false);
    expect(existsSync(join(main, "docs"))).toBe(true);
    expect(existsSync(join(trees.kept as string, ".env"))).toBe(true);
    expect(existsSync(join(trees.later as string, "cache.db"))).toBe(true);
    expect(sh(main, "branch", "--format=%(refname:short)").split("\n").sort()).toEqual(["kept", "later", "main", "stashed"]);
  });
});
