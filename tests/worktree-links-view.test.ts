import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generate } from "../scripts/generate-layout";
import { herdr, makeCx } from "./app-mocks";
import { removeTempDirs, repo, tempDir } from "./helpers";
import { makeHerdrHome } from "./herdr-home";

const built = realpathSync(mkdtempSync(join(tmpdir(), "nuoh-worktree-copy-")));
const fakeHome = join(built, "home");
makeHerdrHome(fakeHome);
writeFileSync(join(built, "main.js"), generate([], { home: fakeHome, version: "0.1.20", repo, bun: "/bin/bun" }).mods["nuoh-worktree"]?.["main.js"] ?? "");
const { default: Worktree } = await import(join(built, "main.js"));

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

type Result = { code: number; stdout: string; stderr: string };
let execs: { command: string; args: string[] }[] = [];
let runs: { name: string; args: Record<string, unknown>; docs: boolean }[] = [];
let answer: (command: string, args: string[]) => Result | null = () => null;
let main = "";
let root = "";

const isLink = (path: string) => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true;

function git(cwd: string, ...args: string[]): void {
  const done = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd, env: GIT_ENV });
  if (done.exitCode !== 0) throw new Error(done.stderr.toString());
}

function open(props: Record<string, unknown>) {
  herdr.props = () => props;
  const view = new Worktree();
  view.init(props, makeCx());
  return view;
}

const repoProps = (top: string) => ({ repo: { name: "app", main, top }, root });
const worktree = () => join(root, "app", "feat-x");

beforeEach(() => {
  const base = tempDir();
  main = join(base, "app");
  root = join(base, "worktrees");
  mkdirSync(join(main, "docs"), { recursive: true });
  mkdirSync(join(main, "node_modules"));
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, ".gitignore"), "/docs\nnode_modules\n");
  writeFileSync(join(main, ".worktreelinks"), "docs\n");
  writeFileSync(join(main, "docs/plan.md"), "plan");
  git(main, "add", ".gitignore", ".worktreelinks");
  git(main, "commit", "-q", "-m", "start");
  execs = [];
  runs = [];
  answer = () => null;
  herdr.exec = (async (command: string, args: string[], options: { cwd?: string } = {}) => {
    execs.push({ command, args });
    const given = answer(command, args);
    if (given) return given;
    const done = Bun.spawnSync([command, ...args], { cwd: options.cwd, env: GIT_ENV, stdout: "pipe", stderr: "pipe" });
    return { code: done.exitCode, stdout: done.stdout.toString(), stderr: done.stderr.toString() };
  }) as never;
  herdr.readTextFile = (async (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : null)) as never;
  herdr.run = ((name: string, args: Record<string, unknown>) => {
    runs.push({ name, args, docs: isLink(join(String(args?.folder ?? ""), "docs")) });
  }) as never;
});

afterEach(removeTempDirs);
afterAll(() => rmSync(built, { recursive: true, force: true }));

describe("New worktree", () => {
  test("links the main checkout's folders before the new space opens there", async () => {
    expect(await open({ ...repoProps(main), branch: "feat-x" }).create()).toBe("");
    expect(runs).toEqual([{ name: "space.new", args: { folder: worktree(), machine: "", tab: undefined, argv: undefined }, docs: true }]);
    expect(isLink(join(worktree(), "node_modules"))).toBe(true);
    expect(readFileSync(join(worktree(), "docs/plan.md"), "utf8")).toBe("plan");
  });

  test("opens the space even when linking fails", async () => {
    answer = (command) => (command === "sh" ? { code: 127, stdout: "", stderr: "sh: not found" } : null);
    expect(await open({ ...repoProps(main), branch: "feat-x" }).create()).toBe("");
    expect(runs.map((one) => [one.name, one.docs])).toEqual([["space.new", false]]);
  });
});

describe("Remove worktree", () => {
  test("removes the links before git removes the checkout, and leaves the main checkout's folders", async () => {
    await open({ ...repoProps(main), branch: "feat-x" }).create();
    execs = [];
    expect(await open(repoProps(worktree())).remove(makeCx())).toBe("");
    const drop = execs.findIndex((one) => one.command === "sh" && one.args.includes(join(worktree(), "docs")));
    const remove = execs.findIndex((one) => one.command === "git" && one.args.includes("remove"));
    expect(drop).toBeGreaterThan(-1);
    expect(drop).toBeLessThan(remove);
    expect(existsSync(worktree())).toBe(false);
    expect(readFileSync(join(main, "docs/plan.md"), "utf8")).toBe("plan");
    expect(existsSync(join(main, "node_modules"))).toBe(true);
  });

  test("a link it can't remove keeps the checkout and says why", async () => {
    await open({ ...repoProps(main), branch: "feat-x" }).create();
    answer = (command, args) => (command === "sh" && args.includes(join(worktree(), "docs")) ? { code: 1, stdout: "", stderr: "rm: docs: Operation not permitted" } : null);
    await expect(open(repoProps(worktree())).remove(makeCx())).rejects.toThrow("rm: docs: Operation not permitted");
    expect(execs.some((one) => one.command === "git" && one.args.includes("remove"))).toBe(false);
    expect(isLink(join(worktree(), "docs"))).toBe(true);
  });
});
