import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { changedPart, countsOf, gapBefore, hunkPatch, LONG_LINE, MAX_LINES, parsePatch, shown, splitRows, unifiedRows } from "../mods/changes/diff.js";
import { languageOf, linesNeeded, piecesOf, tonesIn, wrapPieces } from "../mods/changes/syntax.js";
import { removeTempDirs, tempDir } from "./helpers";

afterEach(removeTempDirs);

function diffOf(before: string, after: string, name = "a b.ts") {
  const dir = tempDir();
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  git("init", "-q");
  writeFileSync(join(dir, name), before);
  git("add", "-A");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "one");
  writeFileSync(join(dir, name), after);
  return git("diff", "--no-color", "-U3");
}

const numbered = (count: number, change: Record<number, string> = {}) => `${Array.from({ length: count }, (_, i) => change[i + 1] ?? `line ${i + 1}`).join("\n")}\n`;

describe("reading a diff", () => {
  const text = diffOf(numbered(40), numbered(40, { 10: "ten", 30: "thirty\nand more" }));
  const patch = parsePatch(text);

  test("each hunk numbers its lines on both sides", () => {
    expect(patch.hunks.map(({ old, next }) => [old, next])).toEqual([[7, 7], [27, 27]]);
    const changed = patch.hunks[1].lines.filter((line) => line.mark !== " ");
    expect(changed).toEqual([
      { mark: "-", old: 30, next: null, text: "line 30" },
      { mark: "+", old: null, next: 30, text: "thirty" },
      { mark: "+", old: null, next: 31, text: "and more" },
    ]);
    expect(countsOf(patch)).toEqual({ add: 3, del: 2 });
  });

  test("a line starting with dashes or pluses is content, not a header", () => {
    const odd = parsePatch(diffOf("-- a\nb\n", "++ a\nb\n"));
    expect(odd.hunks[0].lines.map((line) => line.mark + line.text)).toEqual(["--- a", "+++ a", " b"]);
  });

  test("the gaps before each hunk are the lines git left out, in both sides' numbers", () => {
    expect(gapBefore(patch.hunks, 0)).toEqual({ old: 1, next: 1, count: 6 });
    expect(gapBefore(patch.hunks, 1)).toEqual({ old: 14, next: 14, count: 13 });
    const top = parsePatch(diffOf(numbered(5), `new\n${numbered(5)}`));
    expect(gapBefore(top.hunks, 0)).toBeNull();
  });

  test("text cut mid-line, or past the limit, is marked and can't be staged by hunk", () => {
    expect(parsePatch(text.slice(0, -4)).cut).toBe(true);
    const long = parsePatch(diffOf("a\n", numbered(MAX_LINES + 50)));
    expect(long.cut).toBe(true);
    expect(long.hunks[0].lines).toHaveLength(MAX_LINES);
    expect(hunkPatch(long, 0)).toBeNull();
  });

  test("nothing, a binary and a conflict have no hunks to draw", () => {
    expect(parsePatch("").hunks).toEqual([]);
    expect(parsePatch("diff --git a/x b/x\nindex 1..2 100644\nBinary files a/x and b/x differ\n").binary).toBe(true);
    expect(parsePatch("diff --cc x\nindex 1,2..3\n--- a/x\n+++ b/x\n@@@ -1,1 -1,1 +1,5 @@@\n++<<<<\n")).toMatchObject({ conflict: true, hunks: [] });
  });

  test("a hunk's patch keeps git's own lines and leaves a mode change out", () => {
    const own = hunkPatch(patch, 1) as string;
    expect(own.split("\n").slice(0, 4)).toEqual(["diff --git a/a b.ts b/a b.ts", "--- a/a b.ts\t", "+++ b/a b.ts\t", "@@ -27,7 +27,8 @@ line 26"]);
    const moded = parsePatch("diff --git a/x b/x\nold mode 100644\nnew mode 100755\nindex 1..2\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n");
    expect(hunkPatch(moded, 0)).toBe("diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n");
  });

  test("a new or deleted file and a symlink are staged whole", () => {
    const with_ = (header: string) => parsePatch(`diff --git a/x b/x\n${header}\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n`);
    expect(hunkPatch(with_("new file mode 100644\nindex 0..2"), 0)).toBeNull();
    expect(hunkPatch(with_("index 1..2 120000"), 0)).toBeNull();
    expect(hunkPatch(with_("index 1..2 100644"), 0)).not.toBeNull();
  });
});

describe("rows", () => {
  const patch = parsePatch(diffOf(numbered(20), numbered(20, { 10: "ten", 11: "eleven\nplus" })));

  test("unified puts what went out before what came in, each with the line it pairs with", () => {
    const rows = unifiedRows(patch).filter((row) => row.kind === "line" && row.line.mark !== " ");
    expect(rows.map((row) => [row.line.mark, row.line.text, row.pair])).toEqual([["-", "line 10", "ten"], ["-", "line 11", "eleven"], ["+", "ten", "line 10"], ["+", "eleven", "line 11"], ["+", "plus", null]]);
  });

  test("split puts the pairs side by side and leaves the missing side empty", () => {
    const rows = splitRows(patch).filter((row) => row.kind === "pair" && row.left?.mark !== " ");
    expect(rows.map((row) => [row.left?.text ?? null, row.right?.text ?? null])).toEqual([["line 10", "ten"], ["line 11", "eleven"], [null, "plus"]]);
  });

  test("an opened gap shows its lines nearest the hunk, and the rest stays closed", () => {
    const opened = new Map([[0, ["line 5", "line 6"]]]);
    const rows = unifiedRows(patch, opened);
    expect(rows[0]).toMatchObject({ kind: "gap", count: 4, next: 1, all: 6 });
    expect(rows.slice(1, 3).map((row) => [row.line.old, row.line.next, row.line.text])).toEqual([[5, 5, "line 5"], [6, 6, "line 6"]]);
    expect(rows[3].kind).toBe("hunk");
    expect(splitRows(patch, new Map([[0, Array.from({ length: 9 }, (_, i) => `l${i}`)]]))[0].kind).toBe("pair");
  });
});

describe("a line's look", () => {
  test("the changed part is what differs between the words both lines start and end with", () => {
    const part = changedPart("const a = one(x);", "const a = two(x);") as { start: number; end: number };
    expect("const a = one(x);".slice(part.start, part.end)).toBe("one");
    expect(changedPart("same", "same")).toBeNull();
    expect(changedPart("x", null)).toBeNull();
    expect(changedPart("alpha beta gamma", "one two three")).toBeNull();
    expect(changedPart("call(a)", "call(a, b)")).toBeNull();
  });

  test("tabs stop every 4 columns and a very long line is cut", () => {
    expect(shown("\tif\tx")).toBe("    if  x");
    expect(shown("x".repeat(LONG_LINE + 5))).toBe(`${"x".repeat(LONG_LINE)}…`);
  });

  test("words, strings, numbers and comments get their tone by the file's language", () => {
    const tones = (path: string, text: string) => tonesIn(text, languageOf(path)).map(({ start, end, tone }) => [text.slice(start, end), tone]);
    expect(tones("a.ts", 'const n = call("x", 42); // done')).toEqual([["const", "keyword"], ["call", "function"], ['"x"', "string"], ["42", "number"], ["// done", "comment"]]);
    expect(tones("a.py", "x = 'a#b' # note")).toEqual([["'a#b'", "string"], ["# note", "comment"]]);
    expect(tones("q.sql", "SELECT id")).toEqual([["SELECT", "keyword"]]);
    expect(tones("notes.txt", "const x")).toEqual([]);
    expect(languageOf("Dockerfile")).toBe(languageOf("x.sh"));
  });

  test("pieces keep every character, with the tone and the change laid over each other", () => {
    const text = "const one = 1;";
    const pieces = piecesOf(text, tonesIn(text, languageOf("a.ts")), { start: 6, end: 9 });
    expect(pieces.map((piece) => piece.text).join("")).toBe(text);
    expect(pieces.find((piece) => piece.changed)).toEqual({ text: "one", tone: null, changed: true });
  });

  test("a line wraps by columns, wide letters counting two, and the row count agrees", () => {
    const wrap = (text: string, width: number) => wrapPieces([{ text, tone: null, changed: false }], width).map((line) => line.map((piece) => piece.text).join(""));
    expect(wrap("abcdefgh", 3)).toEqual(["abc", "def", "gh"]);
    expect(wrap("a漢字b", 3)).toEqual(["a漢", "字b"]);
    expect(wrap("漢", 1)).toEqual(["漢"]);
    for (const text of ["", "abc", "abcd", "a漢字b", "🎉🎉🎉"]) expect(linesNeeded(text, 3)).toBe(wrap(text, 3).length);
  });
});
