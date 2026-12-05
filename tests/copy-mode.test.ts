import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repo } from "./helpers";

const { clampTo, keyOf, lastCol, move, selection } = await import("../mods/copy-mode/logic.js");

const screen = ["$ bun test", "tests/layout.test.ts:", "  ok builds the skeleton", "", "312 pass"];
const row = (text: string) => ({ cells: [...text].map((ch) => ({ text: ch === " " ? "" : ch, wide: false })), wrapped: false });
const world = { total: screen.length, line: (index: number) => (screen[index] == null ? null : row(screen[index] as string)) };

describe("moving", () => {
  test("h, j, k and l move a cell, stopping at the line's text and the screen's edges", () => {
    expect(move({ row: 0, col: 0 }, "h", world)).toEqual({ row: 0, col: 0 });
    expect(move({ row: 0, col: 9 }, "l", world)).toEqual({ row: 0, col: 9 });
    expect(move({ row: 0, col: 2 }, "j", world)).toEqual({ row: 1, col: 2 });
    expect(move({ row: 4, col: 0 }, "j", world)).toEqual({ row: 4, col: 0 });
    expect(move({ row: 0, col: 0 }, "k", world)).toEqual({ row: 0, col: 0 });
  });

  test("w and b go to the next and the previous word, across lines", () => {
    expect(move({ row: 0, col: 0 }, "w", world)).toEqual({ row: 0, col: 2 });
    expect(move({ row: 0, col: 2 }, "w", world)).toEqual({ row: 0, col: 6 });
    expect(move({ row: 0, col: 6 }, "w", world)).toEqual({ row: 1, col: 0 });
    expect(move({ row: 1, col: 0 }, "b", world)).toEqual({ row: 0, col: 6 });
  });

  test("0 and $ go to the line's ends, g and G to the history's", () => {
    expect(move({ row: 2, col: 5 }, "0", world)).toEqual({ row: 2, col: 0 });
    expect(move({ row: 2, col: 0 }, "$", world)).toEqual({ row: 2, col: 23 });
    expect(move({ row: 2, col: 3 }, "g", world)).toEqual({ row: 0, col: 0 });
    expect(move({ row: 2, col: 3 }, "G", world)).toEqual({ row: 4, col: 0 });
  });

  test("an unknown key moves nothing", () => {
    expect(move({ row: 1, col: 1 }, "x", world)).toBeNull();
  });

  test("a wide character takes two columns, as the terminal counts them", () => {
    const wide = { total: 1, line: () => ({ cells: [{ text: "界", wide: true }, { text: "a", wide: false }], wrapped: false }) };
    expect(move({ row: 0, col: 0 }, "$", wide)).toEqual({ row: 0, col: 2 });
  });

  test("a line's last cell skips trailing blanks", () => {
    expect(lastCol(["a", "b", " ", " "])).toBe(1);
    expect(lastCol([])).toBe(0);
  });

  test("a position stays inside the history", () => {
    expect(clampTo({ row: 9, col: -2 }, 5)).toEqual({ row: 4, col: 0 });
  });
});

describe("selecting", () => {
  test("without an anchor the cursor is one cell, with one a range, in lines for V", () => {
    expect(selection({ anchor: null, mode: "cell", pos: { row: 1, col: 2 } })).toEqual({ at: { row: 1, col: 2 }, to: { row: 1, col: 2 }, mode: "cell" });
    expect(selection({ anchor: { row: 0, col: 0 }, mode: "line", pos: { row: 2, col: 1 } })).toEqual({ at: { row: 0, col: 0 }, to: { row: 2, col: 1 }, mode: "line" });
  });

  test("shifted keys read as their letter or symbol", () => {
    expect(keyOf({ key: "g", modifiers: { shift: true } })).toBe("G");
    expect(keyOf({ key: "v", modifiers: { shift: true } })).toBe("V");
    expect(keyOf({ key: "$", modifiers: { shift: false } })).toBe("$");
    expect(keyOf({ key: "4", modifiers: { shift: true } })).toBe("$");
    expect(keyOf({ key: "j", modifiers: {} })).toBe("j");
  });
});

test("logic.js imports nothing from the app", () => {
  expect(readFileSync(join(repo, "mods/copy-mode/logic.js"), "utf8")).not.toContain("import ");
});
