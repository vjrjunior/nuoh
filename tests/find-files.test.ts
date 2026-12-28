import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_FILES, matches, parseAllFiles, readTarget } from "../lib/find-files.js";
import { removeTempDirs, tempDir } from "./helpers";

afterEach(removeTempDirs);

const sh = (script: string, args: string[] = [], cwd?: string) => execFileSync("sh", ["-c", script, "sh", ...args], { cwd }).toString();
const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd }).toString();

function repo() {
  const top = tempDir();
  git(top, "init", "-q");
  mkdirSync(join(top, "src/deep"), { recursive: true });
  mkdirSync(join(top, "node_modules/pkg"), { recursive: true });
  writeFileSync(join(top, ".gitignore"), "node_modules/\n*.log\n");
  writeFileSync(join(top, "README.md"), "# App\n");
  writeFileSync(join(top, "src/a.ts"), "a\n");
  writeFileSync(join(top, "src/deep/b.ts"), "b\n");
  writeFileSync(join(top, "gone.txt"), "x\n");
  writeFileSync(join(top, "node_modules/pkg/index.js"), "x\n");
  git(top, "add", "-A");
  git(top, "commit", "-qm", "init");
  return execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: top }).toString().trim();
}

describe("filtering by name", () => {
  const files = ["docs/plans/files.md", "mods/files/main.js", "mods/files/logic.js", "tests/files.test.ts", "README.md", "src/profile.ts"];

  test("names that start with the text come first, then names that hold it, then folders", () => {
    expect(matches(files, "files")).toEqual(["docs/plans/files.md", "tests/files.test.ts", "mods/files/main.js", "mods/files/logic.js"]);
  });

  test("every word must be in the path, in any case", () => {
    expect(matches(files, "MODS logic")).toEqual(["mods/files/logic.js"]);
  });

  test("an empty filter matches nothing, and the list stops at the limit", () => {
    expect(matches(files, "  ")).toEqual([]);
    expect(matches(files, "s", 2)).toHaveLength(2);
  });

  test("every file of the repository is listed from its top, untracked ones too, ignored ones not", () => {
    const top = repo();
    writeFileSync(join(top, "src/untracked.ts"), "");
    const listed = parseAllFiles(sh(ALL_FILES, [], join(top, "src")));
    expect(listed.root).toBe(top);
    expect(listed.files.sort()).toEqual([".gitignore", "README.md", "gone.txt", "src/a.ts", "src/deep/b.ts", "src/untracked.ts"]);
  });

  test("outside a repository the folder is searched, without node_modules", () => {
    const folder = tempDir();
    mkdirSync(join(folder, "a/node_modules"), { recursive: true });
    writeFileSync(join(folder, "a/x.md"), "");
    writeFileSync(join(folder, "a/node_modules/y.js"), "");
    const listed = parseAllFiles(sh(ALL_FILES, [], folder));
    expect(listed.files).toEqual(["a/x.md"]);
  });

  const ODD = ["ação.md", "日本.md", "com espaço.md", "linha\nnova.md"];

  test("names with accents, other scripts, spaces and line breaks come back as written, in a repository", () => {
    const top = repo();
    for (const name of ODD) writeFileSync(join(top, "src", name), "");
    git(top, "add", "src/ação.md", "src/linha\nnova.md");
    const listed = parseAllFiles(sh(ALL_FILES, [], top));
    expect(listed.root).toBe(top);
    expect(listed.files.filter((path) => !path.endsWith(".ts")).sort()).toEqual([".gitignore", "README.md", "gone.txt", ...ODD.map((name) => `src/${name}`)].sort());
    expect(listed.files.every((path) => existsSync(join(top, path)))).toBe(true);
  });

  test("names with accents, other scripts, spaces and line breaks come back as written, outside a repository", () => {
    const folder = tempDir();
    mkdirSync(join(folder, "docs"));
    for (const name of ODD) writeFileSync(join(folder, "docs", name), "");
    const listed = parseAllFiles(sh(ALL_FILES, [], folder));
    expect(listed.root).toBe(folder);
    expect(listed.files.sort()).toEqual(ODD.map((name) => `docs/${name}`).sort());
    expect(listed.files.every((path) => existsSync(join(folder, path)))).toBe(true);
  });

  test("outside a repository the search stops at 20,000 files", () => {
    const folder = tempDir();
    for (let index = 0; index <= 20000; index++) writeFileSync(join(folder, `f${index}`), "");
    writeFileSync(join(folder, "linha\nnova.md"), "");
    const files = parseAllFiles(sh(ALL_FILES, [], folder)).files;
    expect(files).toHaveLength(20000);
    expect(files.every((path) => existsSync(join(folder, path)))).toBe(true);
  });
});

describe("filtering by letters in order", () => {
  const files = ["mods/git-panel/main.js", "mods/git-graph/main.js", "lib/open-markdown.js", "docs/map-notes.md", "gp-main.txt", "README.md"];

  test("paths that hold the words come first, then paths that hold their letters in order", () => {
    expect(matches(files, "gp main")).toEqual(["gp-main.txt", "mods/git-panel/main.js", "mods/git-graph/main.js"]);
    expect(matches(files, "opmd")).toEqual(["lib/open-markdown.js"]);
  });

  test("letters that start words in the name beat letters inside folders", () => {
    expect(matches(["some/other/long.ts", "src/session-list.ts", "lib/usual.x"], "sl")[0]).toBe("src/session-list.ts");
  });

  test("the first letter starts a word, so the end of one is no match, and signs are read as typed", () => {
    expect(matches(["src/profile.ts"], "files")).toEqual([]);
    expect(matches(["src/a+b(c).ts", "src/a.ts"], "a(c")).toEqual(["src/a+b(c).ts"]);
  });

  test("letters scattered too far apart are no match", () => {
    expect(matches(["a-long-one-with-more-words/zebr.txt"], "az")).toEqual([]);
  });

  test("20,000 files that all match are ranked without comparing each name", () => {
    const many = Array.from({ length: 20000 }, (_, index) => `src/s${String(index).padStart(5, "0")}.ts`);
    expect(matches(many, "s", 3)).toEqual(["src/s00000.ts", "src/s00001.ts", "src/s00002.ts"]);
  });

  test("the limit counts both kinds, and the first kind fills it alone", () => {
    expect(matches(["ab.x", "a-b.x", "a-bc.x"], "ab", 2)).toEqual(["ab.x", "a-b.x"]);
    expect(matches(["ab.x", "xab.x", "a-b.x"], "ab", 2)).toEqual(["ab.x", "xab.x"]);
  });
});

describe("a line after the name", () => {
  test("a line and a column are read off the end", () => {
    expect(readTarget("app.ts:12:5")).toEqual({ text: "app.ts", line: 12, column: 5 });
    expect(readTarget(" src/app 2.ts:12 ")).toEqual({ text: "src/app 2.ts", line: 12, column: null });
  });

  test("a colon still being typed, no line or line 0 leave the name", () => {
    expect(readTarget("app.ts:")).toEqual({ text: "app.ts", line: null, column: null });
    expect(readTarget("app.ts:12:")).toEqual({ text: "app.ts", line: 12, column: null });
    expect(readTarget("app.ts:0:4")).toEqual({ text: "app.ts", line: null, column: null });
    expect(readTarget("a:b")).toEqual({ text: "a:b", line: null, column: null });
    expect(readTarget(undefined)).toEqual({ text: "", line: null, column: null });
  });
});
