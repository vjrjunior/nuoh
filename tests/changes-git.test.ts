import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { countsOf, hunkPatch, parsePatch } from "../mods/changes/diff.js";
import { parseState, repository, signatureOf } from "../mods/changes/git.js";
import { chooseBase } from "../lib/repo-base.js";
import { removeTempDirs, tempDir } from "./helpers";

afterEach(removeTempDirs);

const numbered = (change: Record<number, string> = {}) => `${Array.from({ length: 40 }, (_, i) => change[i + 1] ?? `line ${i + 1}`).join("\n")}\n`;

function setup({ commit = true } = {}) {
  const dir = tempDir();
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  git("config", "user.name", "t");
  git("config", "user.email", "t@t");
  const write = (path: string, text: string) => writeFileSync(join(dir, path), text);
  mkdirSync(join(dir, "app"));
  write("a b.txt", numbered());
  write("app/[id].ts", "one\n");
  write("gone.txt", "bye\n");
  if (commit) {
    git("add", "-A");
    git("commit", "-qm", "one");
  }
  const repo = repository({
    exec: async (command: string, args: string[]) => {
      const result = spawnSync(command, args, { cwd: dir, encoding: "utf8" });
      return { code: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
    },
    read: async (path: string) => readFileSync(join(dir, path), "utf8"),
  });
  const files = async (base?: string) => (await repo.files(base)).files;
  const named = async (path: string, group = "work") => (await files()).find((file) => file.path === path && file.group === group) as any;
  return { dir, git, write, repo, files, named };
}

describe("reading the changes", () => {
  test("lists staged and unstaged apart, new files with the unstaged, names with spaces and brackets as they are", async () => {
    const { git, write, files, dir } = setup();
    write("a b.txt", numbered({ 5: "five" }));
    git("add", "-A");
    write("a b.txt", numbered({ 5: "five", 30: "thirty" }));
    write("app/[id].ts", "two\n");
    write("app/i.ts", "new\n");
    rmSync(join(dir, "gone.txt"));
    expect((await files()).map(({ group, path, letter, add, del, fresh }) => [group, path, letter, add, del, fresh])).toEqual([
      ["staged", "a b.txt", "M", 1, 1, false],
      ["work", "a b.txt", "M", 1, 1, false],
      ["work", "app/[id].ts", "M", 1, 1, false],
      ["work", "app/i.ts", "A", 0, 0, true],
      ["work", "gone.txt", "D", 0, 1, false],
    ]);
  });

  test("a repository without a commit lists what is staged and what is new", async () => {
    const { git, files } = setup({ commit: false });
    git("add", "gone.txt");
    expect((await files()).map(({ group, path, letter }) => [group, path, letter])).toEqual([["staged", "gone.txt", "A"], ["work", "a b.txt", "A"], ["work", "app/[id].ts", "A"]]);
  });

  test("the branch holds its commits and what isn't committed, in one list", async () => {
    const { git, write, files, repo } = setup();
    git("switch", "-qc", "feat");
    write("a b.txt", numbered({ 5: "five" }));
    git("commit", "-qam", "two");
    write("app/[id].ts", "two\n");
    write("late.txt", "x\n");
    const state = (await repo.base()) as any;
    const { base } = chooseBase(state);
    expect(base).toBe("main");
    const merge = state.bases.find((one: any) => one.name === base).mergeBase;
    expect((await files(merge)).map(({ group, path, letter }) => [group, path, letter])).toEqual([["branch", "a b.txt", "M"], ["branch", "app/[id].ts", "M"], ["branch", "late.txt", "A"]]);
  });

  test("a conflict shows once, as a conflict", async () => {
    const { git, write, files } = setup();
    git("switch", "-qc", "feat");
    write("gone.txt", "mine\n");
    git("commit", "-qam", "mine");
    git("switch", "-q", "main");
    write("gone.txt", "theirs\n");
    git("commit", "-qam", "theirs");
    expect(() => git("merge", "feat")).toThrow();
    const found = (await files()).filter((file) => file.path === "gone.txt");
    expect(found.map(({ group, letter, conflict }) => [group, letter, conflict])).toEqual([["work", "U", true]]);
  });

  test("reading writes nothing in the repository's index", async () => {
    const { dir, write, files, repo, named } = setup();
    write("app/[id].ts", "two\n");
    const index = readFileSync(join(dir, ".git/index"));
    await files();
    await repo.diff(await named("app/[id].ts"));
    await repo.hashes(["app/[id].ts"]);
    expect(readFileSync(join(dir, ".git/index")).equals(index)).toBe(true);
  });

  test("a folder outside a repository fails with git's words", async () => {
    const { dir, repo } = setup();
    rmSync(join(dir, ".git"), { recursive: true });
    expect(repo.files()).rejects.toThrow(/not a git repository/);
    expect(parseState("")).toBeNull();
  });
});

describe("one file's diff", () => {
  test("staged, unstaged and new files each give theirs, and brackets match only themselves", async () => {
    const { git, write, repo, named } = setup();
    write("app/[id].ts", "two\n");
    git("add", "-A");
    write("app/[id].ts", "three\n");
    write("app/i.ts", "new\n");
    const marks = async (path: string, group?: string) => parsePatch((await repo.diff(await named(path, group))).text).hunks.flatMap((hunk) => hunk.lines.map((line) => line.mark + line.text));
    expect(await marks("app/[id].ts", "staged")).toEqual(["-one", "+two"]);
    expect(await marks("app/[id].ts")).toEqual(["-two", "+three"]);
    expect(await marks("app/i.ts")).toEqual(["+new"]);
  });

  test("a person's own diff settings don't change how it reads", async () => {
    const { git, write, repo, named } = setup();
    git("config", "diff.noprefix", "true");
    git("config", "diff.context", "0");
    git("config", "color.diff", "always");
    write("a b.txt", numbered({ 5: "five" }));
    const patch = parsePatch((await repo.diff(await named("a b.txt"))).text);
    expect(patch.header).toContain("--- a/a b.txt\t");
    expect(countsOf(patch)).toEqual({ add: 1, del: 1 });
    expect(await repo.hunk(hunkPatch(patch, 0) as string, false)).toBe(true);
  });

  test("a binary has no lines", async () => {
    const { dir, repo, named } = setup();
    writeFileSync(join(dir, "x.bin"), Buffer.from([0, 1, 2, 0]));
    expect(parsePatch((await repo.diff(await named("x.bin"))).text)).toMatchObject({ binary: true, hunks: [] });
  });

  test("the signature follows the content, for a file in the folder and one that is staged", async () => {
    const { dir, git, write, repo, named } = setup();
    write("gone.txt", "one\n");
    const sign = async (group?: string) => {
      const file = await named("gone.txt", group);
      return signatureOf(file, (await repo.hashes(["gone.txt"]))["gone.txt"]);
    };
    const first = await sign();
    expect((await repo.diff(await named("gone.txt"))).hash).toBe(git("hash-object", "gone.txt").trim());
    write("gone.txt", "two\n");
    expect(await sign()).not.toBe(first);
    write("gone.txt", "one\n");
    expect(await sign()).toBe(first);
    git("add", "-A");
    const staged = await sign("staged");
    write("gone.txt", "later\n");
    expect(await sign("staged")).toBe(staged);
    symlinkSync("nowhere", join(dir, "link"));
    expect(await repo.hashes(["link", "missing", "gone.txt"])).toMatchObject({ link: "-", missing: "-" });
  });
});

describe("staging", () => {
  test("one hunk of two is staged, and taken back, with the file untouched", async () => {
    const { dir, git, write, repo, named } = setup();
    const text = numbered({ 5: "five\tx", 30: "thirty" });
    write("a b.txt", text);
    chmodSync(join(dir, "a b.txt"), 0o755);
    const patch = parsePatch((await repo.diff(await named("a b.txt"))).text);
    expect(patch.hunks).toHaveLength(2);
    const second = hunkPatch(patch, 1) as string;
    expect(await repo.hunk(second, false)).toBe(true);
    const staged = parsePatch((await repo.diff(await named("a b.txt", "staged"))).text);
    expect(staged.hunks.flatMap((hunk) => hunk.lines).filter((line) => line.mark === "+").map((line) => line.text)).toEqual(["thirty"]);
    expect(git("diff", "--cached", "--raw")).toStartWith(":100644 100644");
    expect(readFileSync(join(dir, "a b.txt"), "utf8")).toBe(text);
    expect(await repo.hunk(second, false)).toBe(false);
    expect(await repo.hunk(hunkPatch(staged, 0) as string, true)).toBe(true);
    expect(git("diff", "--cached")).toBe("");
  });

  test("a file without a last newline, and one with Windows line ends, stage by hunk", async () => {
    const { git, write, repo, named } = setup();
    write("crlf.txt", "a\r\nb\r\n");
    write("bare.txt", "a");
    git("add", "-A");
    git("commit", "-qm", "two");
    write("crlf.txt", "a\r\nc\r\n");
    write("bare.txt", "b");
    for (const path of ["crlf.txt", "bare.txt"]) {
      const patch = parsePatch((await repo.diff(await named(path))).text);
      expect(await repo.hunk(hunkPatch(patch, 0) as string, false)).toBe(true);
    }
    expect(git("show", ":crlf.txt")).toBe("a\r\nc\r\n");
    expect(git("show", ":bare.txt")).toBe("b");
  });

  test("whole files go in and out, a deleted and a new one too, and brackets take only themselves", async () => {
    const { dir, git, write, repo } = setup();
    rmSync(join(dir, "gone.txt"));
    write("app/[id].ts", "two\n");
    write("app/i.ts", "new\n");
    await repo.stage(["gone.txt", "app/[id].ts"]);
    expect(git("diff", "--cached", "--name-only").trim().split("\n")).toEqual(["app/[id].ts", "gone.txt"]);
    await repo.unstage(["app/[id].ts"]);
    expect(git("diff", "--cached", "--name-only").trim()).toBe("gone.txt");
  });

  test("a commit takes only what is staged, or everything when asked", async () => {
    const { git, write, repo } = setup();
    write("gone.txt", "one\n");
    git("add", "-A");
    write("app/[id].ts", "two\n");
    await repo.commit("Only this", true);
    expect(git("show", "--name-only", "--format=%s", "HEAD").trim().split("\n")).toEqual(["Only this", "", "gone.txt"]);
    await repo.commit("The rest", false);
    expect(git("status", "--porcelain")).toBe("");
    expect(repo.commit("Nothing", true)).rejects.toThrow(/nothing to commit/);
  });

  test("the unchanged lines come from the index for a staged file, else from the folder", async () => {
    const { git, write, repo, named } = setup();
    write("gone.txt", "a\nb\n");
    git("add", "-A");
    write("gone.txt", "a\nc\r\n");
    expect(await repo.lines(await named("gone.txt", "staged"))).toEqual(["a", "b"]);
    expect(await repo.lines(await named("gone.txt"))).toEqual(["a", "c"]);
  });
});
