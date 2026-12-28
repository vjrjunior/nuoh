import { beforeEach, describe, expect, test } from "bun:test";
import { byKey, click, find, flush, herdr, makeCx, texts } from "./app-mocks";

const { default: GoToFile } = await import("../mods/go-to-file/main.js");

const ROOT = "/Users/me/w/app";
const PLACE = JSON.stringify([null, ROOT]);

let files: string[];
let listing: "ok" | "fails";
let shared: Record<string, any>;
let closed: string[];
let ran: [string, unknown][];
let execs: [string, string[], Record<string, unknown> | undefined][];
let machine: string | null;
let cwd: string | null;

beforeEach(() => {
  files = ["src/app.ts", "src/app-shell.ts", "logo.png", "docs/plan.md"];
  listing = "ok";
  shared = {};
  closed = [];
  ran = [];
  execs = [];
  machine = null;
  cwd = `${ROOT}/src`;
  Object.assign(herdr, {
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? `t.${prop}` : undefined) }),
    settings: () => ({ dark: true }),
    checking: () => false,
    props: () => ({ overlay: "o1" }),
    focused: () => ({ tab: "t1", pane: "p1", terminal: "t7", cwd }),
    panes: () => [{ pane: "p1", tab: "t1", terminal: "t7", cwd }],
    spaces: () => [{ id: "s1", active: true, machine, folder: cwd }],
    exec: async (command: string, args: string[], options?: Record<string, unknown>) => {
      execs.push([command, args, options]);
      if (command === "sh" && listing === "fails") return { code: 1, stdout: "", stderr: "" };
      return { code: 0, stdout: command === "sh" ? `${ROOT}\0${files.join("\0")}\0` : "", stderr: "" };
    },
    run: (name: string, args?: unknown) => ran.push([name, args]),
    closeOverlay: (id: string) => closed.push(id),
    notify: () => undefined,
    shared: (key: string) => shared[key],
    setShared: (key: string, value: unknown) => {
      shared[key] = value;
    },
  });
});

async function open() {
  const cx = makeCx();
  const view = new GoToFile() as Record<string, any>;
  view.init({}, cx);
  const before = texts(view.render(cx));
  await flush();
  const type = (text: string) => {
    view.input.set_value(text);
    view.input.emit("change", cx);
  };
  const key = (name: string) => {
    for (const handler of byKey(view.render(cx), "go-to-file").calls.filter(([call]: [string, unknown[]]) => call === "on_key_down")) (handler[1][0] as (event: unknown, cx: unknown) => void)({ key: name }, cx);
  };
  const names = () => view.list.paths;
  const shown = () => texts(view.render(cx));
  return { view, cx, before, type, key, names, shown, enter: () => view.input.emit("submit", cx) };
}

describe("Go to file", () => {
  test("says it is listing, then lists the files opened lately that are still there", async () => {
    shared["go-to-file.recent"] = { [PLACE]: ["gone.ts", "src/app.ts"] };
    const { before, names, shown } = await open();
    expect(before).toContain("Listing the files…");
    expect(names()).toEqual(["src/app.ts"]);
    expect(shown()).toContain("RECENT");
    expect(shown()).toEqual(expect.arrayContaining(["app.ts", "src"]));
  });

  test("with nothing opened yet it says what to do", async () => {
    const { shown } = await open();
    expect(shown().join(" ")).toContain("Type some of a file's name");
  });

  test("typing ranks, the arrows wrap, and Enter opens the chosen one at its line and remembers it", async () => {
    const { view, type, key, names, enter } = await open();
    type("app:12");
    expect(names()).toEqual(["src/app.ts", "src/app-shell.ts"]);
    key("up");
    expect(view.at).toBe(1);
    key("down");
    expect(view.at).toBe(0);
    key("down");
    enter();
    expect(shared["go-to-file.recent"]).toEqual({ [PLACE]: ["src/app-shell.ts"] });
    expect(shared["files.request"]).toMatchObject({ cwd, on: null, path: "src/app-shell.ts", line: 12 });
    expect(closed).toEqual(["o1"]);
  });

  test("a click opens a row: Markdown in the viewer, beside the pane it was opened from", async () => {
    const { view, cx, type } = await open();
    type("plan");
    click(byKey(view.render(cx), "go-to-file-0"), cx);
    expect(ran).toEqual([["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: `${ROOT}/docs/plan.md` } }]]);
  });

  test("on another machine it lists there and opens in the Files panel", async () => {
    machine = "vps";
    const { type, enter } = await open();
    expect(execs[0][2]).toEqual({ cwd, on: "vps" });
    type("logo");
    enter();
    expect(shared["files.request"]).toMatchObject({ on: "vps", path: "logo.png" });
    expect(Object.keys(shared["go-to-file.recent"])).toEqual([JSON.stringify(["vps", ROOT])]);
  });

  test("Enter with no match does nothing, and Escape closes", async () => {
    const { type, shown, enter, key } = await open();
    type("zzzz");
    expect(shown()).toContain("No file matches");
    enter();
    expect(closed).toEqual([]);
    key("escape");
    expect(closed).toEqual(["o1"]);
    expect(shared).toEqual({});
  });

  test("a listing that fails and a place without a folder say so", async () => {
    listing = "fails";
    expect((await open()).shown()).toContain("Couldn't list the files here");
    cwd = null;
    expect((await open()).shown()).toContain("No folder to look in");
  });

  test("a check draws it without reading anything", () => {
    Object.assign(herdr, { checking: () => true, props: () => null, focused: () => null, panes: () => [], spaces: () => [] });
    const view = new GoToFile() as Record<string, any>;
    const cx = makeCx();
    view.init(null, cx);
    expect(find(view.render(cx), (node) => node.key === "go-to-file")).not.toBeNull();
    expect(execs).toEqual([]);
  });
});
