import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { powershell, psq } from "../lib/powershell.js";
import {
  ALL_FILES_PS,
  changeResult,
  DUPLICATE_PS,
  finished,
  GIT_STATE_PS,
  LIST_PS,
  MAKE_FOLDER_PS,
  MAKE_ROOM_PS,
  MOVE_PS,
  OPEN_IN_PS,
  OPEN_PS,
  parseAllFiles,
  parseGitState,
  parseListing,
  parseSearch,
  PER_FILE,
  REVEAL_PS,
  SEARCH_PS,
  TRASH_PS,
} from "../mods/files/logic.js";
import { EXISTING_PS, INDEX_PS, LIST_PS as FOLDERS_PS, parseFolders, parseRepos, REPOS_PS } from "../mods/places/logic.js";
import { removeTempDirs, tempDir } from "./helpers";

afterEach(removeTempDirs);

const PROGRAM = Bun.which("powershell") ?? Bun.which("pwsh");
const LEGACY = "$PSNativeCommandArgumentPassing='Legacy';";
const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd }).toString();

function ps(script: string, cwd?: string) {
  const [, args] = powershell(script);
  const out = spawnSync(PROGRAM as string, args, { cwd, encoding: "utf8" });
  return { code: out.status, stdout: out.stdout, stderr: out.stderr };
}

function tree(files: Record<string, string>) {
  const root = tempDir();
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

describe("a value inside a PowerShell string", () => {
  test("every quote PowerShell reads as one is doubled, the curly ones too", () => {
    expect(psq("it's")).toBe("'it''s'");
    expect(psq("a’b‘c‚d‛e")).toBe("'a’’b‘‘c‚‚d‛‛e'");
    expect(psq(null)).toBe("''");
  });
});

describe.skipIf(!PROGRAM)("the scripts in a real PowerShell", () => {
  test("a name with quotes stays text and runs nothing", () => {
    for (const name of ["x’;'RAN';‘", "x';'RAN';'", "$(1+1)`n"]) expect(ps(`[Console]::Out.Write(${psq(name)})`).stdout).toBe(name);
  });

  test("a folder lists its files and folders, keeps Icon and hides the system's files", () => {
    const root = tree({ "Icon/a.txt": "", "src/a.ts": "", "ação’s.md": "", "[id].tsx": "", ".env": "", ".DS_Store": "", "Thumbs.db": "", "._x": "", "Icon\r": "" });
    expect(parseListing(ps(LIST_PS(root)).stdout)?.map((entry) => entry.name)).toEqual(["Icon", "src", ".env", "[id].tsx", "ação’s.md"]);
    expect(parseListing(ps(LIST_PS(tempDir())).stdout)).toEqual([]);
    expect(ps(LIST_PS(join(root, "gone"))).code).toBe(1);
  });

  test("git's state and file list", () => {
    const root = tree({ "src/a.ts": "a", "ação.md": "b", ".gitignore": "out\n" });
    git(root, "init", "-q");
    git(root, "add", ".");
    git(root, "commit", "-qm", "x");
    writeFileSync(join(root, "src/a.ts"), "changed");
    writeFileSync(join(root, "não.txt"), "n");
    writeFileSync(join(root, "out"), "o");
    const out = ps(GIT_STATE_PS, root).stdout;
    const state = parseGitState(out);
    expect(finished(out)).toBe(true);
    expect(state.top).toBe(root);
    expect(Object.fromEntries(state.marks)).toEqual({ "src/a.ts": "modified", "não.txt": "added" });
    expect([...state.ignored]).toEqual(["out"]);
    expect(parseAllFiles(ps(ALL_FILES_PS, join(root, "src")).stdout).files.sort()).toEqual([".gitignore", "ação.md", "não.txt", "src/a.ts"].sort());
  });

  test("outside a repository the file list goes six levels down and follows no link", () => {
    const root = tree({ "a.txt": "", "1/2/3/4/5/six.txt": "", "1/2/3/4/5/6/seven.txt": "", "node_modules/x.js": "", ".git-not/y": "" });
    symlinkSync(root, join(root, "loop"));
    expect(ps(GIT_STATE_PS, root).stdout).toBe("");
    expect(parseAllFiles(ps(ALL_FILES_PS, root).stdout).files.sort()).toEqual([".git-not/y", "1/2/3/4/5/six.txt", "a.txt"]);
  });

  test("text is found as written, quotes and dashes included, inside and outside a repository", () => {
    const files = { "a.ts": 'import x from "foo bar";\r\nfoo bar\n--flag É\n', "bin.dat": 'from "foo bar"\0', "many.txt": "row\n".repeat(PER_FILE + 5) };
    const plain = tree(files);
    const repo = tree(files);
    git(repo, "init", "-q");
    for (const root of [plain, repo]) {
      const search = (query: string) => parseSearch(ps(LEGACY + SEARCH_PS(query), root).stdout).lines;
      expect(search('FROM "foo bar"')).toEqual([{ path: "a.ts", line: 1, text: 'import x from "foo bar";' }]);
      expect(search("--flag É")).toEqual([{ path: "a.ts", line: 3, text: "--flag É" }]);
      expect(search("row")).toHaveLength(PER_FILE);
      expect(search("nowhere")).toEqual([]);
    }
  }, 30000);

  test("a new file or folder makes its folders, and a name taken or a folder that can't be made says so", () => {
    const root = tree({ "a[1]/b.ts": "" });
    expect(changeResult(ps(MAKE_FOLDER_PS(`${root}/a[1]/new/deep`)))).toMatchObject({ ok: true });
    expect(existsSync(join(root, "a[1]/new/deep"))).toBe(true);
    expect(changeResult(ps(MAKE_ROOM_PS(`${root}/a[1]/c/d.ts`)))).toMatchObject({ ok: true });
    expect(readdirSync(join(root, "a[1]/c"))).toEqual([]);
    expect(changeResult(ps(MAKE_FOLDER_PS(`${root}/a[1]/b.ts`)))).toEqual({ taken: true });
    expect(changeResult(ps(MAKE_ROOM_PS(`${root}/a[1]/b.ts`)))).toEqual({ taken: true });
    expect(changeResult(ps(MAKE_FOLDER_PS(`${root}/a[1]/b.ts/under`)))).toEqual({ error: true });
  }, 30000);

  test("a move keeps what is there, and a change of case alone goes through for files and folders", () => {
    const root = tree({ "a.ts": "a", "b.ts": "b", "src/x.ts": "x" });
    expect(changeResult(ps(MOVE_PS(`${root}/a.ts`, `${root}/b.ts`)))).toEqual({ taken: true });
    expect(readFileSync(join(root, "b.ts"), "utf8")).toBe("b");
    expect(changeResult(ps(MOVE_PS(`${root}/a.ts`, `${root}/src/a.ts`)))).toMatchObject({ ok: true });
    expect(changeResult(ps(MOVE_PS(`${root}/b.ts`, `${root}/B.ts`)))).toMatchObject({ ok: true });
    expect(changeResult(ps(MOVE_PS(`${root}/src`, `${root}/Src`)))).toMatchObject({ ok: true });
    expect(readdirSync(root).sort()).toEqual(["B.ts", "Src"]);
    expect(readdirSync(join(root, "Src")).sort()).toEqual(["a.ts", "x.ts"]);
    expect(changeResult(ps(MOVE_PS(`${root}/gone`, `${root}/there`)))).toEqual({ error: true });
  }, 30000);

  test("a copy takes the next free name, a folder whole", () => {
    const root = tree({ "a.ts": "a", "d[1]/x": "x" });
    const copy = (path: string, stem: string, extension: string) => changeResult(ps(DUPLICATE_PS(`${root}/${path}`, `${root}/`, stem, extension)));
    expect(copy("a.ts", "a", ".ts")).toEqual({ ok: true, path: `${root}/a copy.ts` });
    expect(copy("a.ts", "a", ".ts")).toEqual({ ok: true, path: `${root}/a copy 2.ts` });
    expect(copy("d[1]", "d[1]", "")).toEqual({ ok: true, path: `${root}/d[1] copy` });
    expect(readdirSync(join(root, "d[1] copy"))).toEqual(["x"]);
  }, 30000);

  test("Places finds the folders there, their repositories and what is under home", () => {
    const home = tree({ "code/app/a.txt": "", "code/.hidden/x": "", "node_modules/m/x": "", "1/2/3/4/5/x": "" });
    git(join(home, "code/app"), "init", "-q");
    symlinkSync(home, join(home, "loop"));
    const app = join(home, "code/app");
    expect(parseFolders(ps(EXISTING_PS([app, join(home, "gone"), join(app, "a.txt")])).stdout)).toEqual([app]);
    expect(parseFolders(ps(FOLDERS_PS(join(home, "code"))).stdout)).toEqual([app]);
    expect([...parseRepos(ps(REPOS_PS([app, home])).stdout)]).toEqual([[app, app]]);
    const index = parseFolders(ps(INDEX_PS(home)).stdout).map((path) => path.slice(home.length + 1));
    expect(index.sort()).toEqual(["1", "1/2", "1/2/3", "1/2/3/4", "code", "code/app", "loop"]);
  }, 30000);

  test("an editor gets its arguments and the path whole", () => {
    const root = tempDir();
    const editor = join(root, "my editor");
    writeFileSync(editor, '#!/bin/sh\nprintf "%s|" "$@"\n');
    chmodSync(editor, 0o755);
    if (process.platform !== "win32") expect(ps(OPEN_IN_PS([editor, "-g"], "C:/a b/it's [x].ts")).stdout).toBe("-g|C:/a b/it's [x].ts|");
  });

  test("the scripts only Windows can run parse", () => {
    for (const script of [TRASH_PS("C:/it’s a.ts"), OPEN_PS("C:/a.ts"), REVEAL_PS("C:/a,b/c.ts")]) {
      expect(ps(`$e=$null;[void][Management.Automation.Language.Parser]::ParseInput(${psq(script)},[ref]$null,[ref]$e);[Console]::Out.Write($e.Count)`).stdout).toBe("0");
    }
  });
});
