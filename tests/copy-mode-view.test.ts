import { beforeEach, describe, expect, test } from "bun:test";
import { calls, herdr, makeCx, type Node, texts } from "./app-mocks";

const { default: CopyMode } = await import("../mods/copy-mode/main.js");

const screen = ["$ bun test", "tests/layout.test.ts:", "312 pass"];
const row = (text: string) => ({ cells: [...text].map((ch) => ({ text: ch === " " ? "" : ch, wide: false })), wrapped: false });

let runs: [string, unknown][] = [];
let closed: unknown[] = [];
let notes: unknown[] = [];
let selected: { start: unknown; end: { row: number; col: number } } | null = null;

beforeEach(() => {
  runs = [];
  closed = [];
  notes = [];
  selected = { start: { row: 0, col: 0 }, end: { row: 0, col: 0 } };
  Object.assign(herdr, {
    theme: () => new Proxy({}, { get: (_x, p) => (typeof p === "string" ? `t.${p}` : undefined) }),
    props: () => ({ overlay: "o1" }),
    focused: () => ({ terminal: "t1" }),
    checking: () => false,
    settings: () => ({ font: "JetBrains Mono" }),
    terminals: () => [{ address: "t1", selection: selected }],
    terminalRows: (_t: string, from: number, count: number) => ({ total: screen.length, rows: screen.slice(from, from + count).map(row) }),
    run: (name: string, args: unknown) => runs.push([name, args]),
    closeOverlay: (id: unknown) => closed.push(id),
    notify: (note: unknown) => notes.push(note),
  });
});

function open() {
  const view = new CopyMode();
  view.init({}, makeCx());
  return view;
}

const press = (view: InstanceType<typeof CopyMode>, key: string, shift = false) => {
  const root = view.render() as Node;
  (calls(root, "on_key_down")[0] as (event: unknown, cx: unknown) => void)({ key, modifiers: { shift } }, makeCx());
};

describe("copy mode", () => {
  test("starts a one-cell selection at the program's cursor, in the focused terminal", () => {
    open();
    expect(runs).toEqual([["terminal.select", { terminal: "t1", at: "cursor" }]]);
  });

  test("its bar says Copy and lists the keys", () => {
    expect(texts(open().render() as Node)).toEqual(["Copy", "hjkl move", "w b word", "0 $ line", "v V select", "y copy", "/ find", "esc"]);
  });

  test("moving keeps one cell, and v stretches the selection from where it was", () => {
    const view = open();
    runs = [];
    press(view, "j");
    expect(runs.at(-1)).toEqual(["terminal.select", { terminal: "t1", at: { row: 1, col: 0 }, to: { row: 1, col: 0 }, mode: "cell" }]);
    press(view, "v");
    press(view, "w");
    expect(runs.at(-1)).toEqual(["terminal.select", { terminal: "t1", at: { row: 1, col: 0 }, to: { row: 1, col: 6 }, mode: "cell" }]);
    expect(texts(view.render() as Node)[0]).toBe("Select");
  });

  test("V selects whole lines", () => {
    const view = open();
    press(view, "v", true);
    press(view, "j");
    expect(runs.at(-1)).toEqual(["terminal.select", { terminal: "t1", at: { row: 0, col: 0 }, to: { row: 1, col: 0 }, mode: "line" }]);
  });

  test("y copies, says so and closes, keeping what it copied selected", async () => {
    const view = open();
    press(view, "y");
    expect(runs.at(-1)).toEqual(["terminal.copy", {}]);
    expect(notes).toEqual([{ title: "Copied", level: "info", timeout: 1500 }]);
    expect(closed).toEqual(["o1"]);
    await view.close();
    expect(runs.at(-1)).toEqual(["terminal.copy", {}]);
  });

  test("Esc closes and clears the selection", async () => {
    const view = open();
    press(view, "escape");
    expect(closed).toEqual(["o1"]);
    await view.close();
    expect(runs.at(-1)).toEqual(["terminal.clear_selection", { terminal: "t1" }]);
  });

  test("/ hands over to the terminal's find bar", () => {
    const view = open();
    press(view, "/");
    expect(runs.at(-1)).toEqual(["terminal.search", {}]);
  });
});
