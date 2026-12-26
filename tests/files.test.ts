import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  ALL_FILES,
  canDrop,
  changedRows,
  changeResult,
  cleanName,
  copyParts,
  DONE_MARK,
  DUPLICATE,
  finished,
  clampEntries,
  GIT_STATE,
  hitRows,
  isIgnored,
  isSystemFile,
  kindOfFile,
  LIST,
  languageOf,
  letterOf,
  lineRange,
  MAKE_FOLDER,
  MAKE_ROOM,
  matches,
  MATCHES,
  menuItems,
  MOVE,
  movedPath,
  nameProblem,
  nextPoll,
  parseAllFiles,
  parseEntries,
  parseGitState,
  parseListing,
  parseSearch,
  PER_FILE,
  PER_FOLDER,
  placeKey,
  previewText,
  REFRESH_MS,
  relativeTo,
  rollUp,
  SEARCH,
  snippet,
  statusOf,
  stemRange,
  TOTAL,
  TRASH,
  treeRows,
} from "../mods/files/logic.js";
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

describe("listing a folder", () => {
  test("folders come first, then files, by name, with dot files and without .git", () => {
    const top = repo();
    writeFileSync(join(top, "file10.txt"), "");
    writeFileSync(join(top, "file9.txt"), "");
    const names = parseEntries(sh(LIST, [top])).map((entry) => `${entry.dir ? "d" : "f"} ${entry.name}`);
    expect(names).toEqual(["d node_modules", "d src", "f .gitignore", "f file9.txt", "f file10.txt", "f gone.txt", "f README.md"]);
  });

  test("a link to a folder is a folder, a broken link a file", () => {
    const top = repo();
    symlinkSync(join(top, "src"), join(top, "linked"));
    symlinkSync(join(top, "missing"), join(top, "broken"));
    const entries = parseEntries(sh(LIST, [top]));
    expect(entries.find((entry) => entry.name === "linked")?.dir).toBe(true);
    expect(entries.find((entry) => entry.name === "broken")?.dir).toBe(false);
  });

  test("files the system writes are left out of the folder and the filter", () => {
    const folder = tempDir();
    mkdirSync(join(folder, ".Trashes/501"), { recursive: true });
    mkdirSync(join(folder, "docs"), { recursive: true });
    for (const name of [".DS_Store", "._notes.md", "Thumbs.DB", "Desktop.ini", "Icon\r", ".Trashes/501/old.txt", "docs/.DS_Store", "docs/._plan.md", "notes.md", ".env", "docs/plan.md"]) writeFileSync(join(folder, name), "");
    expect(parseEntries(sh(LIST, [folder])).map((entry) => entry.name)).toEqual(["docs", ".env", "notes.md"]);
    expect(parseAllFiles(sh(ALL_FILES, [], folder)).files.sort()).toEqual([".env", "docs/plan.md", "notes.md"]);
    expect(["Thumbs.db", "._x", ".DS_Store", "Icon\r", "Icon", ".env", "DS_Store"].map(isSystemFile)).toEqual([true, true, true, true, false, false, false]);
  });

  test("in a repository that doesn't ignore them, they still mark nothing and match nothing", () => {
    const top = repo();
    writeFileSync(join(top, "src/.DS_Store"), "");
    writeFileSync(join(top, "._README.md"), "");
    const state = parseGitState(sh(GIT_STATE, [], top));
    expect(state.marks.size).toBe(0);
    expect(state.folders.size).toBe(0);
    expect(parseAllFiles(sh(ALL_FILES, [], top)).files.sort()).toEqual([".gitignore", "README.md", "gone.txt", "src/a.ts", "src/deep/b.ts"]);
  });

  test("a folder that is gone fails", () => {
    expect(() => sh(LIST, ["/no/such/folder"])).toThrow();
  });

  test("a folder keeps at most 500 entries and the tree 5,000", () => {
    const many = Array.from({ length: PER_FOLDER + 2 }, (_, index) => ({ name: `f${index}`, dir: false }));
    expect(clampEntries(many, 0)).toMatchObject({ limited: true });
    expect(clampEntries(many, 0).kept).toHaveLength(PER_FOLDER);
    expect(clampEntries(many.slice(0, 10), TOTAL - 4).kept).toHaveLength(4);
    expect(clampEntries(many.slice(0, 3), 0)).toEqual({ kept: many.slice(0, 3), limited: false });
  });
});

describe("git state", () => {
  test("changes, untracked files, deletions and ignored folders are read from the repository's top", () => {
    const top = repo();
    writeFileSync(join(top, "src/a.ts"), "changed\n");
    writeFileSync(join(top, "src/deep/new.ts"), "new\n");
    writeFileSync(join(top, "debug.log"), "x\n");
    execFileSync("rm", [join(top, "gone.txt")]);
    const state = parseGitState(sh(GIT_STATE, [], join(top, "src")));
    expect(state.top).toBe(top);
    expect([...state.marks.entries()].sort()).toEqual([
      ["gone.txt", "deleted"],
      ["src/a.ts", "modified"],
      ["src/deep/new.ts", "added"],
    ]);
    expect([...state.ignored].sort()).toEqual(["debug.log", "node_modules"]);
  });

  test("outside a repository there is no state", () => {
    expect(parseGitState(sh(GIT_STATE, [], tempDir()))).toMatchObject({ top: null });
  });

  test("conflicts, staged additions and deletions get their kind", () => {
    const state = parseGitState(["/r", "UU both.ts", "A  staged.ts", " D removed.ts", "AA added-twice.ts", "MM twice.ts", ""].join("\0"));
    expect(Object.fromEntries(state.marks)).toEqual({ "both.ts": "conflict", "staged.ts": "added", "removed.ts": "deleted", "added-twice.ts": "conflict", "twice.ts": "modified" });
  });

  test("a folder takes the worst change below it", () => {
    const folders = rollUp(
      new Map([
        ["a/b/new.ts", "added"],
        ["a/b/c/old.ts", "deleted"],
        ["a/x.ts", "modified"],
        ["z/fight.ts", "conflict"],
      ]),
    );
    expect(Object.fromEntries(folders)).toEqual({ "a/b/c": "deleted", "a/b": "deleted", a: "modified", z: "conflict" });
  });

  test("files show their own change and a letter, folders the rolled-up one", () => {
    const state = parseGitState(["/r", " M src/a.ts", ""].join("\0"));
    expect(statusOf("src/a.ts", false, state)).toBe("modified");
    expect(statusOf("src", true, state)).toBe("modified");
    expect(statusOf("src", false, state)).toBeNull();
    expect(statusOf("x", false, null)).toBeNull();
    expect(["added", "modified", "deleted", "conflict", null].map(letterOf)).toEqual(["A", "M", "D", "C", ""]);
  });

  test("anything under an ignored folder is ignored", () => {
    const state = parseGitState(["/r", ":ignored:", "node_modules/", "debug.log", ""].join("\0"));
    expect(isIgnored("node_modules/pkg/index.js", state)).toBe(true);
    expect(isIgnored("debug.log", state)).toBe(true);
    expect(isIgnored("src/a.ts", state)).toBe(false);
    expect(isIgnored("src/a.ts", null)).toBe(false);
  });
});

describe("the tree", () => {
  const entries = new Map([
    ["", [{ name: "src", dir: true }, { name: "README.md", dir: false }]],
    ["src", [{ name: "deep", dir: true }, { name: "a.ts", dir: false }]],
    ["src/deep", [{ name: "b.ts", dir: false }]],
  ]);

  test("open folders show what they hold, one level deeper", () => {
    const { rows } = treeRows(entries, new Set(["src"]));
    expect(rows.map((row) => `${row.depth} ${row.path}${row.open ? " open" : ""}`)).toEqual(["0 src open", "1 src/deep", "1 src/a.ts", "0 README.md"]);
  });

  test("a folder open under a closed one stays hidden", () => {
    expect(treeRows(entries, new Set(["src/deep"])).rows.map((row) => row.path)).toEqual(["src", "README.md"]);
  });

  test("changed only lists the changed files under their folders, all open", () => {
    const state = parseGitState(["/r", " M src/deep/b.ts", "?? notes.md", " D src/old.ts", ""].join("\0"));
    expect(changedRows(state).map((row) => `${row.depth} ${row.path}${row.open ? " open" : ""}`)).toEqual([
      "0 src open",
      "1 src/deep open",
      "2 src/deep/b.ts",
      "1 src/old.ts",
      "0 notes.md",
    ]);
    expect(changedRows(null)).toEqual([]);
  });
});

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

describe("what a file is", () => {
  test("Markdown opens in the viewer, pictures and documents in their app, the rest as text", () => {
    expect(["PLAN.md", "a.markdown", "b.mdx", "shot.PNG", "logo.svg", "spec.pdf", "a.zip", "main.ts", "Makefile"].map(kindOfFile)).toEqual([
      "markdown",
      "markdown",
      "markdown",
      "image",
      "image",
      "document",
      "document",
      "text",
      "text",
    ]);
  });

  test("the code view gets a language it knows", () => {
    expect(["a.ts", "b.tsx", "c.json", "d.toml", "e.rs", "Makefile", ".env"].map(languageOf)).toEqual(["js", "js", "json", "yaml", "rs", "text", "text"]);
  });

  test("binary text has no preview and long text is cut", () => {
    expect(previewText("a\0b")).toBeNull();
    expect(previewText("short")).toBe("short");
    expect(previewText("x".repeat(400001))).toEndWith("\n… (file truncated)");
  });

});

describe("the row menu", () => {
  const CHANGES = ["New file…", "New folder…", "Rename…", "Duplicate", "Move to Trash"];

  test("a Markdown file opens beside, then the editor, Finder, the paths and the changes", () => {
    expect(menuItems({ dir: false, markdown: true, editor: "Zed" }).map((item) => item.label)).toEqual(["Open beside", "Open in Zed", "Reveal in Finder", "Copy path", "Copy relative path", ...CHANGES]);
  });

  test("another file has no Open beside, and without an editor the default app opens it", () => {
    expect(menuItems({ dir: false, markdown: false, editor: null }).map((item) => item.label)).toEqual(["Open with default app", "Reveal in Finder", "Copy path", "Copy relative path", ...CHANGES]);
  });

  test("a folder can start a terminal", () => {
    expect(menuItems({ dir: true, markdown: false, editor: null }).map((item) => item.id)).toEqual(["editor", "terminal", "reveal", "copy", "copy-relative", "new-file", "new-folder", "rename", "duplicate", "trash"]);
  });

  test("the repository's own menu makes files and folders, and can't be renamed, copied or trashed", () => {
    expect(menuItems({ dir: true, root: true, markdown: false, editor: null }).map((item) => item.id)).toEqual(["editor", "terminal", "reveal", "copy", "new-file", "new-folder"]);
  });

  test("Move to Trash is the danger item, last", () => {
    expect(menuItems({ dir: false, markdown: false, editor: null }).at(-1)).toEqual({ id: "trash", label: "Move to Trash", icon: "trash-2", danger: true });
  });
});

describe("names", () => {
  test("a name is needed, a rename stays in its folder, and . or .. are never a part", () => {
    expect(nameProblem("  ")).toBe("Type a name");
    expect(nameProblem("a/b.ts")).toBe('A name can\'t hold "/"');
    expect(nameProblem("a/b.ts", { nested: true })).toBeNull();
    expect(nameProblem("docs/", { nested: true })).toBeNull();
    for (const bad of [".", "..", "a/../b", "a//b", "/a"]) expect(nameProblem(bad, { nested: true })).not.toBeNull();
    expect(nameProblem(".env")).toBeNull();
  });

  test("a name loses its spaces around and a trailing slash", () => {
    expect(cleanName("  notes.md ")).toBe("notes.md");
    expect(cleanName("docs/")).toBe("docs");
  });

  test("Rename selects the name without its extension", () => {
    expect(stemRange("notes.draft.md", false)).toEqual({ start: 0, end: 11 });
    expect(stemRange(".env", false)).toEqual({ start: 0, end: 4 });
    expect(stemRange("v1.2", true)).toEqual({ start: 0, end: 4 });
  });

  test("a copy keeps the extension after its name", () => {
    expect(copyParts("a.ts", false)).toEqual({ stem: "a", extension: ".ts" });
    expect(copyParts(".env", false)).toEqual({ stem: ".env", extension: "" });
    expect(copyParts("v1.2", true)).toEqual({ stem: "v1.2", extension: "" });
  });
});

describe("moving paths", () => {
  test("a path under the root, relative", () => {
    expect(relativeTo("/r/app", "/r/app/src/a.ts")).toBe("src/a.ts");
    expect(relativeTo("/r/app", "/r/app")).toBe("");
    expect(relativeTo("/r/app", "/r/apple/a.ts")).toBeNull();
    expect(relativeTo("/r/app", null)).toBeNull();
  });

  test("a path follows its folder's move, and goes with it to the Trash", () => {
    expect(movedPath("src/a.ts", "src", "lib/src")).toBe("lib/src/a.ts");
    expect(movedPath("src", "src", "lib/src")).toBe("lib/src");
    expect(movedPath("srcx/a.ts", "src", "lib/src")).toBe("srcx/a.ts");
    expect(movedPath("src/a.ts", "src", null)).toBeNull();
  });

  test("a row drops on another folder, never on itself, inside itself or where it already is", () => {
    expect(canDrop("src/a.ts", "lib")).toBe(true);
    expect(canDrop("src/a.ts", "")).toBe(true);
    expect(canDrop("a.ts", "")).toBe(false);
    expect(canDrop("src/a.ts", "src")).toBe(false);
    expect(canDrop("src", "src")).toBe(false);
    expect(canDrop("src", "src/deep")).toBe(false);
    expect(canDrop("src", "srcx")).toBe(true);
    expect(canDrop("src/a.ts", null)).toBe(false);
  });
});

describe("changing files", () => {
  const result = (script: string, args: string[]) => changeResult({ code: 0, stdout: sh(script, args), stderr: "" });

  test("a new folder is made with the folders above it, and an existing name is refused", () => {
    const top = tempDir();
    expect(result(MAKE_FOLDER, [join(top, "a/b")])).toEqual({ ok: true, path: null });
    expect(existsSync(join(top, "a/b"))).toBe(true);
    writeFileSync(join(top, "a/file"), "x");
    expect(result(MAKE_FOLDER, [join(top, "a/file")])).toEqual({ taken: true });
    expect(result(MAKE_FOLDER, [join(top, "a/b")])).toEqual({ taken: true });
  });

  test("room for a new file makes its folders, and refuses a name taken, a dangling link too", () => {
    const top = tempDir();
    expect(result(MAKE_ROOM, [join(top, "docs/notes.md")])).toEqual({ ok: true, path: null });
    expect(existsSync(join(top, "docs"))).toBe(true);
    expect(existsSync(join(top, "docs/notes.md"))).toBe(false);
    symlinkSync(join(top, "nowhere"), join(top, "docs/link.md"));
    expect(result(MAKE_ROOM, [join(top, "docs/link.md")])).toEqual({ taken: true });
  });

  test("a move never replaces what is there, and a folder never lands inside a folder of that name", () => {
    const top = tempDir();
    writeFileSync(join(top, "a.txt"), "a");
    writeFileSync(join(top, "b.txt"), "b");
    mkdirSync(join(top, "dir/sub"), { recursive: true });
    mkdirSync(join(top, "other/sub"), { recursive: true });
    expect(result(MOVE, [join(top, "a.txt"), join(top, "b.txt")])).toEqual({ taken: true });
    expect(readFileSync(join(top, "b.txt"), "utf8")).toBe("b");
    expect(result(MOVE, [join(top, "dir/sub"), join(top, "other/sub")])).toEqual({ taken: true });
    expect(readdirSync(join(top, "other/sub"))).toEqual([]);
    expect(result(MOVE, [join(top, "a.txt"), join(top, "dir/a.txt")])).toEqual({ ok: true, path: null });
    expect(existsSync(join(top, "dir/a.txt"))).toBe(true);
  });

  test("a rename that changes only the case goes through", () => {
    const top = tempDir();
    writeFileSync(join(top, "readme.md"), "x");
    expect(result(MOVE, [join(top, "readme.md"), join(top, "README.md")])).toEqual({ ok: true, path: null });
    expect(readdirSync(top)).toEqual(["README.md"]);
  });

  test("a duplicate takes the next free copy name, folders whole", () => {
    const top = tempDir();
    writeFileSync(join(top, "a.ts"), "a");
    mkdirSync(join(top, "src/deep"), { recursive: true });
    writeFileSync(join(top, "src/deep/b.ts"), "b");
    expect(result(DUPLICATE, [join(top, "a.ts"), top, "a", ".ts"])).toEqual({ ok: true, path: join(top, "a copy.ts") });
    expect(result(DUPLICATE, [join(top, "a.ts"), top, "a", ".ts"])).toEqual({ ok: true, path: join(top, "a copy 2.ts") });
    expect(readFileSync(join(top, "a copy 2.ts"), "utf8")).toBe("a");
    expect(result(DUPLICATE, [join(top, "src"), top, "src", ""])).toEqual({ ok: true, path: join(top, "src copy") });
    expect(readFileSync(join(top, "src copy/deep/b.ts"), "utf8")).toBe("b");
  });

  test("the Trash goes through the system's trash or the Finder, and says failed while the path is still there", () => {
    expect(TRASH).toContain('/usr/bin/trash -s "$1"');
    expect(TRASH).toContain('tell application "Finder" to delete');
    expect(TRASH).not.toContain("rm ");
    const top = tempDir();
    writeFileSync(join(top, "kept.txt"), "x");
    const offline = TRASH.replaceAll("/usr/bin/trash", join(top, "no-trash")).replace("osascript", "true");
    expect(sh(offline, [join(top, "kept.txt")])).toBe("failed");
    expect(existsSync(join(top, "kept.txt"))).toBe(true);
  });

  test("a result is read from its marker, never from a bare exit", () => {
    expect(changeResult({ code: 0, stdout: "ok", stderr: "" })).toEqual({ ok: true, path: null });
    expect(changeResult({ code: 0, stdout: "ok\0/r/a copy.ts", stderr: "" })).toEqual({ ok: true, path: "/r/a copy.ts" });
    expect(changeResult({ code: 0, stdout: "", stderr: "" })).toEqual({ error: true });
    expect(changeResult({ code: 1, stdout: "ok", stderr: "" })).toEqual({ error: true });
    expect(changeResult(null)).toEqual({ error: true });
  });
});

describe("searching inside files", () => {
  const search = (cwd: string, query: string) => parseSearch(sh(SEARCH, [query], cwd));

  test("in a repository: tracked and untracked files, any case, never ignored or binary ones", () => {
    const top = repo();
    writeFileSync(join(top, "src/a.ts"), "const Needle = 1;\nnone\nneedle again\r\n");
    writeFileSync(join(top, "new.md"), "# needle\n");
    writeFileSync(join(top, "build.log"), "needle\n");
    writeFileSync(join(top, "blob.bin"), Buffer.from([0, 110, 101, 101, 100, 108, 101]));
    writeFileSync(join(top, "._needle.md"), "needle\n");
    writeFileSync(join(top, "ação: notes.md"), "a needle\n");
    const found = search(join(top, "src"), "needle");
    expect(found.root).toBe(top);
    expect(found.lines).toEqual([
      { path: "ação: notes.md", line: 1, text: "a needle" },
      { path: "new.md", line: 1, text: "# needle" },
      { path: "src/a.ts", line: 1, text: "const Needle = 1;" },
      { path: "src/a.ts", line: 3, text: "needle again" },
    ]);
  });

  test("outside a repository: the folder's files, without node_modules", () => {
    const top = tempDir();
    mkdirSync(join(top, "notes"), { recursive: true });
    mkdirSync(join(top, "node_modules/pkg"), { recursive: true });
    writeFileSync(join(top, "notes/todo.txt"), "one\nbuy milk\n");
    writeFileSync(join(top, "node_modules/pkg/index.js"), "milk\n");
    const found = search(top, "MILK");
    expect(found.lines).toEqual([{ path: "notes/todo.txt", line: 2, text: "buy milk" }]);
  });

  test("a text with spaces, quotes or a dash is looked for as written", () => {
    const top = repo();
    writeFileSync(join(top, "a.txt"), `say "it's -x" now\nsay it\n`);
    expect(search(top, `"it's -x"`).lines).toEqual([{ path: "a.txt", line: 1, text: `say "it's -x" now` }]);
    expect(search(top, "-x").lines).toHaveLength(1);
  });

  test(`at most ${PER_FILE} lines a file and ${MATCHES} in all`, () => {
    const top = repo();
    for (let at = 0; at < 12; at += 1) writeFileSync(join(top, `f${String(at).padStart(2, "0")}.txt`), "hit\n".repeat(30));
    const found = search(top, "hit");
    expect(found.lines).toHaveLength(MATCHES);
    expect(found.lines.filter((hit) => hit.path === "f00.txt")).toHaveLength(PER_FILE);
  });

  test("the answer is read by its NUL, the second one a NUL or a colon", () => {
    expect(parseSearch("/r\0a:b.ts\x0012\0x = 1\n./c.ts\x007:y = 2\r\n")).toEqual({
      root: "/r",
      lines: [
        { path: "a:b.ts", line: 12, text: "x = 1" },
        { path: "c.ts", line: 7, text: "y = 2" },
      ],
    });
    expect(parseSearch("")).toEqual({ root: null, lines: [] });
    expect(parseSearch("/r\0.DS_Store\x001\0x\nbroken\n")).toEqual({ root: "/r", lines: [] });
  });

  test("lines come under their file, numbered in the order shown", () => {
    const rows = hitRows([
      { path: "a.ts", line: 3, text: "x" },
      { path: "b.ts", line: 1, text: "y" },
      { path: "a.ts", line: 9, text: "z" },
    ]);
    expect(rows.map((row) => (row.kind === "file" ? `${row.path} ${row.count}` : `${row.path}:${row.line} #${row.index}`))).toEqual(["a.ts 2", "a.ts:3 #0", "a.ts:9 #1", "b.ts 1", "b.ts:1 #2"]);
  });

  test("a line shows a little before what was found, and the rest after it", () => {
    expect(snippet("\t\tconst Foo = 1;", "foo")).toEqual({ before: "const ", match: "Foo", after: " = 1;" });
    const long = `${"x".repeat(100)}foo${"y".repeat(500)}`;
    const cut = snippet(long, "foo");
    expect(cut.before).toBe(`…${"x".repeat(24)}`);
    expect(cut.match).toBe("foo");
    expect(cut.after).toHaveLength(200);
    expect(snippet("no match here", "zzz")).toEqual({ before: "no match here", match: "", after: "" });
  });

  test("a line's range in the text, for the code view's selection", () => {
    const text = "one\ntwo\nthree";
    expect(lineRange(text, 1)).toEqual({ start: 0, end: 3 });
    expect(lineRange(text, 2)).toEqual({ start: 4, end: 7 });
    expect(lineRange(text, 3)).toEqual({ start: 8, end: 13 });
    expect(lineRange(text, 9)).toEqual({ start: 13, end: 13 });
    expect(lineRange("日本\n語", 2)).toEqual({ start: 3, end: 4 });
  });
});

describe("reading on another machine", () => {
  test("a listing counts only when it ends with its mark", () => {
    const top = tempDir();
    writeFileSync(join(top, "a.txt"), "a");
    writeFileSync(join(top, DONE_MARK), "x");
    const out = sh(LIST, [top]);
    expect(out.endsWith(`${DONE_MARK}\0`)).toBe(true);
    expect(parseListing(out)).toEqual([
      { name: DONE_MARK, dir: false },
      { name: "a.txt", dir: false },
    ]);
    expect(parseListing(`f\0a.txt\0f\0${DONE_MARK}\0`)).toBeNull();
    expect(parseListing("")).toBeNull();
    expect(parseListing(`${DONE_MARK}\0`)).toEqual([]);
  });

  test("a folder that isn't there prints no mark", () => {
    expect(() => sh(LIST, [join(tempDir(), "gone")])).toThrow();
  });

  test("git's state counts only when it ends with its mark, which is never an ignored path", () => {
    const top = repo();
    const out = sh(GIT_STATE, [], top);
    expect(finished(out)).toBe(true);
    expect(finished(out.slice(0, -2))).toBe(false);
    expect(parseGitState(out).ignored.has(DONE_MARK)).toBe(false);
  });

  test("a slow machine waits five times its read, at most a minute, and a quick one every tick", () => {
    expect(nextPoll(1000, 300)).toBe(0);
    expect(nextPoll(1000, REFRESH_MS / 5)).toBe(0);
    expect(nextPoll(1000, 4000)).toBe(21000);
    expect(nextPoll(1000, 30000)).toBe(61000);
  });

  test("a place is its machine and its folder", () => {
    expect(placeKey("vps", "/w")).not.toBe(placeKey(null, "/w"));
    expect(placeKey(undefined, "/w")).toBe(placeKey(null, "/w"));
  });

  test("the menu on another machine keeps what works there", () => {
    expect(menuItems({ dir: false, markdown: true, canvas: false, editor: "Zed", remote: true }).map((item) => item.id)).toEqual(["open", "copy", "copy-relative"]);
    expect(menuItems({ dir: true, markdown: false, editor: null, remote: true }).map((item) => item.id)).toEqual(["terminal", "copy", "copy-relative"]);
    expect(menuItems({ dir: true, root: true, markdown: false, editor: null, remote: true }).map((item) => item.id)).toEqual(["terminal", "copy"]);
  });
});

describe("on Windows", () => {
  test("the row menu reveals in Explorer", () => {
    expect(menuItems({ dir: false, markdown: false, editor: null, windows: true }).find((item) => item.id === "reveal")?.label).toBe("Reveal in Explorer");
  });

  test("a name can't hold what Windows refuses, and can elsewhere", () => {
    expect(nameProblem("a:b.ts", { windows: true })).toBe('A name can\'t hold < > : " | ? *');
    expect(nameProblem("docs/what?.md", { nested: true, windows: true })).not.toBeNull();
    expect(nameProblem("[id] ’x’.ts", { windows: true })).toBeNull();
    expect(nameProblem("a:b.ts")).toBeNull();
  });
});
