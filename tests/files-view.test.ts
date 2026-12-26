import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { byKey, calls, find, flush, herdr, makeCx, type Node, svgs, texts, walk } from "./app-mocks";

const { default: Files, locate } = await import("../mods/files/main.js");
const { ALL_FILES_PS, DUPLICATE, GIT_STATE: GIT_SCRIPT, GIT_STATE_PS, LIST: LIST_SCRIPT, LIST_PS, MAKE_FOLDER, MAKE_ROOM, MOVE, OPEN_PS, REVEAL_PS, SEARCH, SEARCH_PS, TRASH, TRASH_PS } = await import("../mods/files/logic.js");

const ROOT = "/Users/me/w/app";
const OTHER = "/Users/me/w/other";

let folders: Record<string, [string, boolean][]>;
let gitState: string;
let allFiles: string[];
let files: Record<string, string>;
let execs: [string, string[], Record<string, unknown> | undefined][];
let ran: [string, unknown][];
let overlays: Record<string, any>[];
let closed: string[];
let watches: { dir: string; resolve: (paths: string[]) => void }[];
let cwd: string;
let machine: string | null;
let shared: Record<string, unknown>;
let notices: Record<string, unknown>[];
let written: [string, string, string | null][];
let changes: Record<string, string>;
let searchOut: (query: string) => string;

const entries = (list: [string, boolean][]) => `${list.map(([name, dir]) => `${dir ? "d" : "f"}\0${name}\0`).join("")}:done:\0`;

beforeEach(() => {
  folders = {
    [ROOT]: [["src", true], ["node_modules", true], ["README.md", false], ["logo.png", false], ["notes.txt", false]],
    [`${ROOT}/src`]: [["a.ts", false], ["b.ts", false]],
    [OTHER]: [["other.md", false]],
  };
  gitState = [ROOT, " M src/a.ts", "?? notes.txt", ":ignored:", "node_modules/", ":done:", ""].join("\0");
  allFiles = ["README.md", "notes.txt", "src/a.ts", "src/b.ts", "docs/plan.md"];
  files = { [`${ROOT}/notes.txt`]: "hello", [`${ROOT}/src/a.ts`]: "const a = 1;" };
  execs = [];
  ran = [];
  overlays = [];
  closed = [];
  watches = [];
  cwd = `${ROOT}/src`;
  machine = null;
  shared = {};
  notices = [];
  written = [];
  changes = {};
  searchOut = () => `${ROOT}\0`;
  Object.assign(herdr, {
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? `t.${prop}` : undefined) }),
    home: () => "/Users/me",
    settings: () => ({ font_family: "Mono" }),
    checking: () => false,
    props: () => undefined,
    focused: () => ({ tab: "t1", pane: "p1", terminal: "t7", cwd }),
    panes: () => [{ pane: "p1", tab: "t1", terminal: "t7", cwd }],
    spaces: () => [{ id: "s1", active: true, machine, folder: ROOT }],
    exec: async (command: string, args: string[], options?: Record<string, unknown>) => {
      execs.push([command, args, options]);
      if (command === "git") return { code: 0, stdout: `${String(options?.cwd).startsWith(OTHER) ? OTHER : ROOT}\n`, stderr: "" };
      if (command !== "sh") return { code: 0, stdout: "", stderr: "" };
      const script = args[1];
      if (script === SEARCH) return { code: 0, stdout: searchOut(args[3]), stderr: "" };
      const change = [MAKE_ROOM, MAKE_FOLDER, MOVE, DUPLICATE, TRASH].indexOf(script);
      if (change !== -1) return { code: 0, stdout: changes[["room", "folder", "move", "duplicate", "trash"][change]] ?? "ok", stderr: "" };
      if (script.includes("status --porcelain")) return { code: 0, stdout: options?.cwd === ROOT ? gitState : "", stderr: "" };
      if (script.includes("ls-files --cached --others --exclude-standard -z;")) return { code: 0, stdout: `${options?.cwd}\0${allFiles.join("\0")}\0`, stderr: "" };
      const folder = args[3];
      if (!(folder in folders)) return { code: 1, stdout: "", stderr: "" };
      return { code: 0, stdout: entries(folders[folder]), stderr: "" };
    },
    readTextFile: async (path: string) => (path in files ? files[path] : null),
    watchFolder: (dir: string) => Object.assign(new Promise((resolve) => watches.push({ dir, resolve })), { cancel() {} }),
    run: (name: string, args?: unknown) => ran.push([name, args]),
    openOverlay: (spec: Record<string, any>) => {
      overlays.push(spec);
      return "o1";
    },
    closeOverlay: (id: string) => closed.push(id),
    nextCommand: () => undefined,
    shared: (key: string) => shared[key],
    setShared: (key: string, value: unknown) => {
      shared[key] = value;
    },
    notify: (notice: Record<string, unknown>) => notices.push(notice),
    writeTextFile: async (path: string, text: string, expected: string | null) => {
      written.push([path, text, expected]);
      return null;
    },
  });
});

async function open() {
  const cx = makeCx();
  const view = new Files();
  view.init({}, cx);
  view.render(cx);
  await flush();
  return { view, cx, shown: () => texts(view.render(cx)) };
}

const node = (view: { render(cx: unknown): Node }, cx: unknown, key: string) => byKey(view.render(cx), key);

function fire(view: { render(cx: unknown): Node }, cx: unknown, key: string, kind = "click") {
  for (const handler of node(view, cx, key).handlers[kind] ?? []) handler({}, cx);
}

const icons = (item: Node) => walk(item).flatMap((n) => calls(n, "image"));
const iconNode = (item: Node) => walk(item).find((n) => n.calls.some(([c]) => c === "image")) as Node;
const colorOf = (item: Node) => walk(item).flatMap((n) => calls(n, "text_color"));

describe("the tree", () => {
  test("it shows the focused pane's repository, folders first", async () => {
    const { shown } = await open();
    const list = shown();
    expect(list).toContain("Files");
    expect(list).toContain("~/w/app");
    expect(list.indexOf("src")).toBeLessThan(list.indexOf("README.md"));
  });

  test("its header is the pane header: the Files icon and title, the folder and the pane's branch, and close hides the panel", async () => {
    herdr.panes = () => [{ pane: "p1", tab: "t1", terminal: "t7", cwd, branch: "main" }];
    const { view, cx, shown } = await open();
    expect(shown()).toContain("~/w/app · main");
    expect(svgs(node(view, cx, "files-head"))).toContain("mods/kit/icons/file-text.svg");
    fire(view, cx, "files-close");
    expect(ran).toContainEqual(["layout.hide", { id: "panel" }]);
  });

  test("a folder opens on a click and closes on another", async () => {
    const { view, cx, shown } = await open();
    fire(view, cx, "file-src");
    await flush();
    expect(shown()).toContain("a.ts");
    fire(view, cx, "file-src");
    expect(shown()).not.toContain("a.ts");
  });

  test("a changed file shows its letter in the change's color, its folder the same color, an ignored folder is dim", async () => {
    const { view, cx } = await open();
    fire(view, cx, "file-src");
    await flush();
    const changed = node(view, cx, "file-src/a.ts");
    expect(texts(changed)).toContain("M");
    expect(colorOf(changed)).toContain("t.ansi3");
    expect(colorOf(node(view, cx, "file-src"))).toContain("t.ansi3");
    expect(texts(node(view, cx, "file-notes.txt"))).toContain("A");
    expect(colorOf(node(view, cx, "file-node_modules"))).toContain("t.dim");
  });

  test("each row shows its type's icon in its own colors, and an open folder its open icon", async () => {
    const { view, cx } = await open();
    expect(icons(node(view, cx, "file-README.md"))).toEqual(["mods/kit/file-icons/readme.svg"]);
    expect(icons(node(view, cx, "file-src"))).toEqual(["mods/kit/file-icons/folder-src.svg"]);
    fire(view, cx, "file-src");
    await flush();
    expect(icons(node(view, cx, "file-src"))).toEqual(["mods/kit/file-icons/folder-src-open.svg"]);
    expect(icons(node(view, cx, "file-src/a.ts"))).toEqual(["mods/kit/file-icons/typescript.svg"]);
    expect(iconNode(node(view, cx, "file-src/a.ts")).calls.map(([name]) => name)).not.toContain("text_color");
  });

  test("a workflow under .github/workflows shows the GitHub Actions icon, in the tree and in the filter", async () => {
    folders[ROOT].push([".github", true]);
    folders[`${ROOT}/.github`] = [["workflows", true]];
    folders[`${ROOT}/.github/workflows`] = [["ci.yml", false]];
    allFiles.push(".github/workflows/ci.yml");
    const { view, cx } = await open();
    fire(view, cx, "file-.github");
    await flush();
    fire(view, cx, "file-.github/workflows");
    await flush();
    expect(icons(node(view, cx, "file-.github/workflows/ci.yml"))).toEqual(["mods/kit/file-icons/github-actions-workflow.svg"]);
    view.input.set_value("ci.yml");
    view.input.emit("change", cx);
    await flush();
    expect(icons(node(view, cx, "match-.github/workflows/ci.yml"))).toEqual(["mods/kit/file-icons/github-actions-workflow.svg"]);
  });

  test("an ignored row's icon is faded", async () => {
    const { view, cx } = await open();
    expect(iconNode(node(view, cx, "file-node_modules")).calls).toContainEqual(["opacity", [0.5]]);
    expect(iconNode(node(view, cx, "file-README.md")).calls).not.toContainEqual(["opacity", [0.5]]);
  });

  test("a light appearance uses the light icons", async () => {
    herdr.settings = () => ({ font_family: "Mono", dark: false });
    folders[ROOT].push(["bun.lock", false]);
    const { view, cx } = await open();
    expect(icons(node(view, cx, "file-bun.lock"))).toEqual(["mods/kit/file-icons/bun_light.svg"]);
    herdr.settings = () => ({ font_family: "Mono", dark: true });
    expect(icons(node(view, cx, "file-bun.lock"))).toEqual(["mods/kit/file-icons/bun.svg"]);
  });

  test("each row can be dragged into a terminal as its full path", async () => {
    const { view, cx } = await open();
    expect(node(view, cx, "file-README.md").calls).toContainEqual(["drag_paths", [[`${ROOT}/README.md`]]]);
  });

  test("a change in the repository lists it again", async () => {
    const { view, cx, shown } = await open();
    expect(watches.map((watch) => watch.dir)).toEqual([ROOT]);
    folders[ROOT].push(["new.txt", false]);
    watches[0].resolve([`${ROOT}/new.txt`]);
    await flush();
    expect(shown()).toContain("new.txt");
    expect(node(view, cx, "file-new.txt")).toBeDefined();
  });

  test("collapse all closes every folder", async () => {
    const { view, cx, shown } = await open();
    fire(view, cx, "file-src");
    await flush();
    fire(view, cx, "files-collapse");
    expect(shown()).not.toContain("a.ts");
  });

  test("moving to another repository shows it, and coming back opens the same folders", async () => {
    const { view, cx, shown } = await open();
    fire(view, cx, "file-src");
    await flush();
    cwd = OTHER;
    view.render(cx);
    await flush();
    expect(shown()).toContain("other.md");
    cwd = `${ROOT}/src`;
    view.render(cx);
    await flush();
    expect(shown()).toContain("a.ts");
  });

});

describe("opening a file", () => {
  test("a Markdown file opens in the viewer beside the focused pane", async () => {
    const { view, cx } = await open();
    fire(view, cx, "file-README.md");
    expect(ran).toEqual([["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: `${ROOT}/README.md` } }]]);
  });

  test("a .canvas file opens in the Canvas view, not the viewer or the editor", async () => {
    folders[ROOT].push(["flow.canvas", false]);
    const { view, cx } = await open();
    fire(view, cx, "file-flow.canvas");
    expect(ran).toEqual([["layout.select", { stack: "views", child: "canvas" }]]);
    expect(shared["canvas.request"]).toMatchObject({ file: `${ROOT}/flow.canvas` });
  });

  test("a picture opens in its own app", async () => {
    const { view, cx } = await open();
    fire(view, cx, "file-logo.png");
    expect(execs.at(-1)?.slice(0, 2)).toEqual(["open", [`${ROOT}/logo.png`]]);
  });

  test("a text file shows in the panel, and Back returns to the tree", async () => {
    const { view, cx, shown } = await open();
    fire(view, cx, "file-notes.txt");
    await flush();
    expect(shown()).toContain("hello");
    expect(view.preview.state.options).toMatchObject({ language: "txt", readonly: true, font_family: "Mono" });
    expect(icons(node(view, cx, "files-head"))).toEqual(["mods/kit/file-icons/document.svg"]);
    fire(view, cx, "files-back");
    expect(shown()).toContain("README.md");
    expect(shown()).not.toContain("hello");
  });

  test("a file that is gone says so and offers its app", async () => {
    const { view, cx, shown } = await open();
    delete files[`${ROOT}/notes.txt`];
    fire(view, cx, "file-notes.txt");
    await flush();
    expect(shown()).toContain("This file is gone");
    expect(shown()).toContain("Open with default app");
  });
});

describe("the keyboard", () => {
  const NONE = { shift: false, alt: false, control: false, platform: false };
  const keys = (view: { render(cx: unknown): Node }, cx: ReturnType<typeof makeCx>) => (key: string, modifiers = NONE) => {
    const press = view.render(cx).calls.find(([name]) => name === "on_key_down")?.[1][0] as (event: { key: string; modifiers: typeof NONE }, cx: unknown) => void;
    press({ key, modifiers }, cx);
  };

  test("the panel tracks its own focus, and pane.go's focus takes the keyboard and selects the first row", async () => {
    let give: (command: string) => void = () => {};
    herdr.nextCommand = (() => new Promise((resolve) => (give = resolve))) as never;
    const { view, cx } = await open();
    give("focus");
    await flush();
    expect(calls(view.render(cx), "track_focus")).toHaveLength(1);
    expect(cx.focused).toBe(1);
    expect(view.selected).toBe("node_modules");
    expect(view.treeScroll.shown).toEqual([0]);
  });

  test("↑ and ↓ move the selection and keep it in view, Home, End and the page keys jump", async () => {
    const { view, cx } = await open();
    const press = keys(view, cx);
    press("down");
    expect(view.selected).toBe("node_modules");
    press("down");
    press("down");
    expect(view.selected).toBe("logo.png");
    press("up");
    expect(view.selected).toBe("src");
    press("end");
    expect(view.selected).toBe("README.md");
    press("home");
    expect(view.selected).toBe("node_modules");
    press("pagedown");
    expect(view.selected).toBe("README.md");
    press("pageup");
    expect(view.selected).toBe("node_modules");
    expect(view.treeScroll.shown).toEqual([0, 1, 2, 1, 4, 0, 4, 0]);
    expect(byKey(view.render(cx), "file-node_modules").calls).toContainEqual(["bg", ["t.selected"]]);
    expect(cx.stopped).toBe(8);
  });

  test("→ opens a folder, then steps into it; ← goes back to the folder, then closes it", async () => {
    const { view, cx, shown } = await open();
    const press = keys(view, cx);
    press("down");
    press("down");
    press("right");
    await flush();
    expect(shown()).toContain("a.ts");
    expect(view.selected).toBe("src");
    press("right");
    expect(view.selected).toBe("src/a.ts");
    press("right");
    expect(view.selected).toBe("src/a.ts");
    press("left");
    expect(view.selected).toBe("src");
    press("left");
    expect(shown()).not.toContain("a.ts");
  });

  test("Enter does what a click does", async () => {
    const { view, cx } = await open();
    const press = keys(view, cx);
    press("end");
    press("enter");
    expect(ran).toEqual([["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: `${ROOT}/README.md` } }]]);
  });

  test("a click selects the row, folders too, so the arrows go on from there", async () => {
    const { view, cx } = await open();
    fire(view, cx, "file-src");
    await flush();
    expect(view.selected).toBe("src");
    keys(view, cx)("down");
    expect(view.selected).toBe("src/a.ts");
  });

  test("/ goes to the filter, and Escape there gives the keyboard back to the tree", async () => {
    const { view, cx } = await open();
    const press = keys(view, cx);
    press("/");
    expect(view.input.focused).toBe(1);
    view.input.emit("focus", cx);
    press("down");
    expect(view.selected).toBeNull();
    press("escape");
    expect(cx.focused).toBe(1);
  });

  test("keys with Cmd, Ctrl or Alt, and keys the tree doesn't use, go on to Herdr", async () => {
    const { view, cx } = await open();
    const press = keys(view, cx);
    press("down", { ...NONE, platform: true });
    press("down", { ...NONE, control: true });
    press("down", { ...NONE, alt: true });
    press("a");
    press("escape");
    expect(view.selected).toBeNull();
    expect(cx.stopped).toBe(0);
  });

  test("with a file shown as code, the tree takes no keys", async () => {
    const { view, cx } = await open();
    fire(view, cx, "file-notes.txt");
    await flush();
    keys(view, cx)("down");
    expect(view.selected).toBe("notes.txt");
    expect(cx.stopped).toBe(0);
  });
});

describe("the filter", () => {
  test("typing lists the repository's files by name, and Enter opens the first", async () => {
    const { view, cx, shown } = await open();
    view.input.set_value("plan");
    view.input.emit("change", cx);
    await flush();
    expect(shown()).toContain("plan.md");
    expect(shown()).toContain("docs");
    view.input.emit("submit", cx);
    expect(ran.at(-1)).toEqual(["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: `${ROOT}/docs/plan.md` } }]);
  });

  test("arrows move through the results and Escape clears the filter", async () => {
    const { view, cx, shown } = await open();
    view.input.set_value("ts");
    view.input.emit("change", cx);
    await flush();
    const press = view.render(cx).calls.find(([name]) => name === "on_key_down")?.[1][0] as (event: { key: string }, cx: unknown) => void;
    press({ key: "down" }, cx);
    expect(view.at).toBe(1);
    expect(view.scroll.shown).toEqual([1]);
    press({ key: "escape" }, cx);
    expect(view.query).toBe("");
    expect(shown()).toContain("README.md");
  });

  test("each result shows its type's icon", async () => {
    const { view, cx } = await open();
    view.input.set_value("plan");
    view.input.emit("change", cx);
    await flush();
    expect(icons(node(view, cx, "match-docs/plan.md"))).toEqual(["mods/kit/file-icons/markdown.svg"]);
  });

  test("nothing matching says so", async () => {
    const { view, cx, shown } = await open();
    view.input.set_value("zzz");
    view.input.emit("change", cx);
    await flush();
    expect(shown()).toContain("No file names match");
  });
});

describe("changed only", () => {
  test("the header's button lists only the changed files, and again shows them all", async () => {
    const { view, cx, shown } = await open();
    fire(view, cx, "files-changed");
    expect(shown()).toEqual(expect.arrayContaining(["src", "a.ts", "notes.txt"]));
    expect(shown()).not.toContain("README.md");
    fire(view, cx, "files-changed");
    expect(shown()).toContain("README.md");
  });
});

describe("the row menu", () => {
  test("a right-click opens the menu as a popup sized to its items", async () => {
    const { view, cx } = await open();
    fire(view, cx, "file-README.md", "down:right");
    expect(overlays).toEqual([
      { mod: "files", kind: "popup", width: 240, height: 5 * 2 + 26 + 10 * 30, props: { role: "menu", path: `${ROOT}/README.md`, relative: "README.md", dir: false, open: false, pane: "p1", root: ROOT } },
    ]);
  });

  test("the click that ends a right-click opens nothing, and a later click opens the file", async () => {
    const { view, cx } = await open();
    fire(view, cx, "file-README.md", "down:right");
    fire(view, cx, "file-README.md");
    expect(overlays).toHaveLength(1);
    expect(ran).toEqual([]);
    expect(view.selected).toBeNull();
    fire(view, cx, "file-README.md");
    expect(ran).toEqual([["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: `${ROOT}/README.md` } }]]);
  });

  test("a right-click on a filter result opens its menu without opening it", async () => {
    const { view, cx } = await open();
    view.input.set_value("plan");
    view.input.emit("change", cx);
    await flush();
    fire(view, cx, "match-docs/plan.md", "down:right");
    fire(view, cx, "match-docs/plan.md");
    expect(overlays[0]?.props).toMatchObject({ role: "menu", relative: "docs/plan.md" });
    expect(ran).toEqual([]);
  });

  async function menu(props: Record<string, unknown>) {
    const cx = makeCx();
    const view = new Files();
    view.init({ overlay: "o9", role: "menu", pane: "p1", ...props }, cx);
    return { view, cx };
  }

  test("the menu reads its role from props() when init gets only the overlay", async () => {
    herdr.props = () => ({ overlay: "o9", role: "menu", path: `${ROOT}/README.md`, relative: "README.md", dir: false, pane: "p1" });
    const cx = makeCx();
    const view = new Files();
    view.init({ overlay: "o9" }, cx);
    const shown = texts(view.render(cx));
    expect(shown).toEqual(expect.arrayContaining(["README.md", "Open beside", "Copy path", "Copy relative path"]));
    expect(shown).not.toContain("feat-files-and-markdown");
    fire(view, cx, "files-menu-copy");
    expect(cx.clipboard).toEqual([`${ROOT}/README.md`]);
  });

  test("the menu's title shows the row's icon, open for an open folder", async () => {
    const file = await menu({ path: `${ROOT}/src/a.ts`, relative: "src/a.ts", dir: false });
    expect(icons(file.view.render(file.cx))).toEqual(["mods/kit/file-icons/typescript.svg"]);
    const folder = await menu({ path: `${ROOT}/src`, relative: "src", dir: true, open: true });
    expect(icons(folder.view.render(folder.cx))).toEqual(["mods/kit/file-icons/folder-src-open.svg"]);
  });

  test("Copy path and Copy relative path write the clipboard and close", async () => {
    const { view, cx } = await menu({ path: `${ROOT}/src/a.ts`, relative: "src/a.ts", dir: false });
    fire(view, cx, "files-menu-copy");
    fire(view, cx, "files-menu-copy-relative");
    expect(cx.clipboard).toEqual([`${ROOT}/src/a.ts`, "src/a.ts"]);
    expect(closed).toEqual(["o9", "o9"]);
  });

  test("Reveal in Finder and the default app run open", async () => {
    const { view, cx } = await menu({ path: `${ROOT}/src/a.ts`, relative: "src/a.ts", dir: false });
    fire(view, cx, "files-menu-reveal");
    fire(view, cx, "files-menu-editor");
    expect(execs.map(([command, args]) => [command, args])).toEqual([
      ["open", ["-R", `${ROOT}/src/a.ts`]],
      ["open", [`${ROOT}/src/a.ts`]],
    ]);
  });

  test("a .canvas file's menu opens it in the Canvas view", async () => {
    const board = await menu({ path: `${ROOT}/flow.canvas`, relative: "flow.canvas", dir: false });
    expect(texts(board.view.render(board.cx))).toContain("Open in Canvas");
    fire(board.view, board.cx, "files-menu-canvas");
    expect(ran).toEqual([["layout.select", { stack: "views", child: "canvas" }]]);
    expect(shared["canvas.request"]).toMatchObject({ file: `${ROOT}/flow.canvas` });
  });

  test("a folder starts a terminal there, and a Markdown file opens beside", async () => {
    const folder = await menu({ path: `${ROOT}/src`, relative: "src", dir: true });
    fire(folder.view, folder.cx, "files-menu-terminal");
    const markdown = await menu({ path: `${ROOT}/README.md`, relative: "README.md", dir: false });
    fire(markdown.view, markdown.cx, "files-menu-open");
    expect(ran).toEqual([
      ["terminal.open", { folder: `${ROOT}/src`, place: "tab" }],
      ["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: `${ROOT}/README.md` } }],
    ]);
  });

  test("arrows and Enter pick an item, Escape closes", async () => {
    const { view, cx } = await menu({ path: `${ROOT}/src/a.ts`, relative: "src/a.ts", dir: false });
    const press = view.render(cx).calls.find(([name]) => name === "on_key_down")?.[1][0] as (event: { key: string }, cx: unknown) => void;
    press({ key: "down" }, cx);
    press({ key: "down" }, cx);
    press({ key: "enter" }, cx);
    expect(cx.clipboard).toEqual([`${ROOT}/src/a.ts`]);
    press({ key: "escape" }, cx);
    expect(closed).toEqual(["o9", "o9"]);
  });
});

const ran_sh = (script: string) => execs.filter(([command, args]) => command === "sh" && args[1] === script).map(([, args]) => args.slice(3));

describe("changing files from the menu", () => {
  async function menu(props: Record<string, unknown>) {
    const cx = makeCx();
    const view = new Files();
    view.init({ overlay: "o9", role: "menu", pane: "p1", root: ROOT, ...props }, cx);
    return { view, cx };
  }

  async function dialog(props: Record<string, unknown>) {
    const cx = makeCx();
    const view = new Files();
    view.init({ overlay: "o5", ...props }, cx);
    return { view, cx };
  }

  test("a right-click on the tree's empty space opens the repository's own menu", async () => {
    const { view, cx } = await open();
    fire(view, cx, "files-tree", "down:right");
    expect(overlays).toEqual([
      { mod: "files", kind: "popup", width: 240, height: 5 * 2 + 26 + 6 * 30, props: { role: "menu", path: ROOT, relative: "", dir: true, open: true, pane: "p1", root: ROOT, isRoot: true } },
    ]);
  });

  test("New file… closes the menu and asks for the name in the folder's dialog", async () => {
    const { view, cx } = await menu({ path: `${ROOT}/src`, relative: "src", dir: true });
    fire(view, cx, "files-menu-new-file");
    expect(closed).toEqual(["o9"]);
    expect(overlays).toEqual([{ mod: "files", kind: "dialog", width: 340, height: 184, props: { role: "name", action: "file", root: ROOT, folder: `${ROOT}/src`, path: `${ROOT}/src`, dir: true } }]);
  });

  test("a file's New folder… goes beside the file, and Rename… keeps its folder", async () => {
    const { view, cx } = await menu({ path: `${ROOT}/src/a.ts`, relative: "src/a.ts", dir: false });
    fire(view, cx, "files-menu-new-folder");
    fire(view, cx, "files-menu-rename");
    expect(overlays.map((spec) => spec.props)).toEqual([
      { role: "name", action: "folder", root: ROOT, folder: `${ROOT}/src`, path: `${ROOT}/src/a.ts`, dir: false },
      { role: "name", action: "rename", root: ROOT, folder: `${ROOT}/src`, path: `${ROOT}/src/a.ts`, dir: false },
    ]);
  });

  test("the dialog makes the new file with its folders, tells the panel and closes", async () => {
    const { view, cx } = await dialog({ role: "name", action: "file", root: ROOT, folder: `${ROOT}/src`, path: `${ROOT}/src`, dir: true });
    expect(texts(view.render(cx))).toEqual(expect.arrayContaining(["New file", "in app/src", "Create"]));
    view.menu.input.set_value("docs/notes.md");
    view.menu.input.emit("submit", cx);
    await flush();
    expect(ran_sh(MAKE_ROOM)).toEqual([[`${ROOT}/src/docs/notes.md`]]);
    expect(written).toEqual([[`${ROOT}/src/docs/notes.md`, "", null]]);
    expect(shared["files.change"]).toMatchObject({ root: ROOT, from: null, to: `${ROOT}/src/docs/notes.md` });
    expect(closed).toEqual(["o5"]);
  });

  test("a name already there is refused in the dialog, which stays open", async () => {
    changes.folder = "taken";
    const { view, cx } = await dialog({ role: "name", action: "folder", root: ROOT, folder: ROOT, path: ROOT, dir: true });
    view.menu.input.set_value("src");
    view.menu.input.emit("submit", cx);
    await flush();
    expect(ran_sh(MAKE_FOLDER)).toEqual([[`${ROOT}/src`]]);
    expect(texts(view.render(cx))).toContain('"src" is already in app');
    expect(closed).toEqual([]);
    expect(shared["files.change"]).toBeUndefined();
  });

  test("Rename starts on the name with its stem selected, refuses a slash, and moves without replacing", async () => {
    const { view, cx } = await dialog({ role: "name", action: "rename", root: ROOT, folder: `${ROOT}/src`, path: `${ROOT}/src/a.ts`, dir: false });
    expect(view.menu.input.value()).toBe("a.ts");
    expect(view.menu.input.selection).toEqual({ start: 0, end: 1 });
    view.menu.input.set_value("lib/b.ts");
    view.menu.input.emit("submit", cx);
    expect(texts(view.render(cx))).toContain(`A name can't hold "/"`);
    view.menu.input.set_value("b.ts");
    view.menu.input.emit("submit", cx);
    await flush();
    expect(ran_sh(MOVE)).toEqual([[`${ROOT}/src/a.ts`, `${ROOT}/src/b.ts`]]);
    expect(shared["files.change"]).toMatchObject({ root: ROOT, from: `${ROOT}/src/a.ts`, to: `${ROOT}/src/b.ts` });
    expect(closed).toEqual(["o5"]);
  });

  test("an empty name can't be saved, and the same name just closes", async () => {
    const { view, cx } = await dialog({ role: "name", action: "rename", root: ROOT, folder: ROOT, path: `${ROOT}/README.md`, dir: false });
    view.menu.input.emit("submit", cx);
    expect(closed).toEqual(["o5"]);
    view.menu.input.set_value(" ");
    expect(byKey(view.render(cx), "files-name-done").calls).toContainEqual(["opacity", [0.4]]);
    expect(execs).toEqual([]);
  });

  test("Duplicate copies beside it under the next free name, then the panel shows the copy", async () => {
    changes.duplicate = `ok\0${ROOT}/src/a copy.ts`;
    const { view, cx } = await menu({ path: `${ROOT}/src/a.ts`, relative: "src/a.ts", dir: false });
    fire(view, cx, "files-menu-duplicate");
    await flush();
    expect(ran_sh(DUPLICATE)).toEqual([[`${ROOT}/src/a.ts`, `${ROOT}/src`, "a", ".ts"]]);
    expect(shared["files.change"]).toMatchObject({ root: ROOT, from: null, to: `${ROOT}/src/a copy.ts` });
    expect(closed).toEqual(["o9"]);
  });

  test("Move to Trash asks for a second click, then trashes and closes", async () => {
    const { view, cx } = await menu({ path: `${ROOT}/notes.txt`, relative: "notes.txt", dir: false });
    fire(view, cx, "files-menu-trash");
    expect(texts(view.render(cx))).toContain("Click again to move to Trash");
    expect(ran_sh(TRASH)).toEqual([]);
    expect(closed).toEqual([]);
    fire(view, cx, "files-menu-trash");
    await flush();
    expect(ran_sh(TRASH)).toEqual([[`${ROOT}/notes.txt`]]);
    expect(shared["files.change"]).toMatchObject({ root: ROOT, from: `${ROOT}/notes.txt`, to: null });
    expect(closed).toEqual(["o9"]);
  });

  test("the armed Trash goes back to asking after a while", async () => {
    const { view, cx } = await menu({ path: `${ROOT}/notes.txt`, relative: "notes.txt", dir: false });
    fire(view, cx, "files-menu-trash");
    cx.afters.at(-1)?.(cx);
    expect(texts(view.render(cx))).toContain("Move to Trash");
    expect(texts(view.render(cx))).not.toContain("Click again to move to Trash");
  });

  test("a Trash that leaves the file says so", async () => {
    changes.trash = "failed";
    const { view, cx } = await menu({ path: `${ROOT}/notes.txt`, relative: "notes.txt", dir: false });
    fire(view, cx, "files-menu-trash");
    fire(view, cx, "files-menu-trash");
    await flush();
    expect(notices).toEqual([{ title: "Couldn't move to the Trash", body: "notes.txt", level: "error" }]);
    expect(shared["files.change"]).toBeUndefined();
  });
});

describe("the panel after a change", () => {
  test("a new file opens its folders, is selected and scrolled to", async () => {
    folders[`${ROOT}/src/docs`] = [["notes.md", false]];
    folders[`${ROOT}/src`].unshift(["docs", true]);
    const { view, cx } = await open();
    shared["files.change"] = { at: 1, root: ROOT, from: null, to: `${ROOT}/src/docs/notes.md` };
    view.render(cx);
    await flush();
    expect([...view.open].sort()).toEqual(["src", "src/docs"]);
    expect(view.selected).toBe("src/docs/notes.md");
    expect(node(view, cx, "file-src/docs/notes.md").calls).toContainEqual(["bg", ["t.selected"]]);
    expect(view.treeScroll.shown.at(-1)).toBe(3);
  });

  test("a renamed folder stays open under its new name, and a change elsewhere is left alone", async () => {
    const { view, cx } = await open();
    fire(view, cx, "file-src");
    await flush();
    shared["files.change"] = { at: 2, root: OTHER, from: `${OTHER}/x`, to: null };
    view.render(cx);
    expect(view.open.has("src")).toBe(true);
    folders[`${ROOT}/lib`] = folders[`${ROOT}/src`];
    shared["files.change"] = { at: 3, root: ROOT, from: `${ROOT}/src`, to: `${ROOT}/lib` };
    view.render(cx);
    expect([...view.open]).toEqual(["lib"]);
    expect(view.selected).toBe("lib");
  });

  test("a file shown as code closes when it goes to the Trash", async () => {
    const { view, cx, shown } = await open();
    fire(view, cx, "file-notes.txt");
    await flush();
    shared["files.change"] = { at: 4, root: ROOT, from: `${ROOT}/notes.txt`, to: null };
    view.render(cx);
    expect(view.preview).toBeNull();
    expect(shown()).toContain("README.md");
  });

  test("a change made before the panel opened isn't taken again", async () => {
    shared["files.change"] = { at: 9, root: ROOT, from: null, to: `${ROOT}/src/a.ts` };
    const { view } = await open();
    expect(view.selected).toBeNull();
  });
});

describe("dragging a row onto a folder", () => {
  const held = { pressed_button: "left" };
  const send = (view: { render(cx: unknown): Node }, cx: unknown, key: string, kind: string, event: unknown = {}) => {
    for (const handler of node(view, cx, key).handlers[kind] ?? []) handler(event, cx);
  };

  async function tree() {
    folders[`${ROOT}/src/deep`] = [];
    folders[`${ROOT}/src`].unshift(["deep", true]);
    const opened = await open();
    fire(opened.view, opened.cx, "file-src");
    await flush();
    return opened;
  }

  test("the folder under the pointer lights up, and the release moves the row into it", async () => {
    const { view, cx } = await tree();
    send(view, cx, "file-notes.txt", "down:left");
    send(view, cx, "file-src", "move", held);
    expect(node(view, cx, "file-src").calls).toContainEqual(["bg", ["t.accent2E"]]);
    send(view, cx, "file-src", "up:left");
    await flush();
    expect(ran_sh(MOVE)).toEqual([[`${ROOT}/notes.txt`, `${ROOT}/src/notes.txt`]]);
    expect(view.selected).toBe("src/notes.txt");
    expect(node(view, cx, "file-src").calls).not.toContainEqual(["bg", ["t.accent2E"]]);
  });

  test("a row keeps its drag into a terminal as its path", async () => {
    const { view, cx } = await tree();
    expect(node(view, cx, "file-notes.txt").calls).toContainEqual(["drag_paths", [[`${ROOT}/notes.txt`]]]);
    expect(node(view, cx, "file-src").calls).toContainEqual(["drag_paths", [[`${ROOT}/src`]]]);
  });

  test("the header takes a row out to the repository's top", async () => {
    const { view, cx } = await tree();
    send(view, cx, "file-src/a.ts", "down:left");
    send(view, cx, "files-head", "move", held);
    expect(node(view, cx, "files-head").calls).toContainEqual(["bg", ["t.accent2E"]]);
    send(view, cx, "files-head", "up:left");
    await flush();
    expect(ran_sh(MOVE)).toEqual([[`${ROOT}/src/a.ts`, `${ROOT}/a.ts`]]);
  });

  test("a file row, the row's own folder, a folder inside it and a click move nothing", async () => {
    const { view, cx } = await tree();
    send(view, cx, "file-src/a.ts", "down:left");
    send(view, cx, "file-README.md", "move", held);
    send(view, cx, "file-README.md", "up:left");
    send(view, cx, "file-src/a.ts", "down:left");
    send(view, cx, "file-src", "move", held);
    send(view, cx, "file-src", "up:left");
    send(view, cx, "file-src", "down:left");
    send(view, cx, "file-src/deep", "move", held);
    send(view, cx, "file-src/deep", "up:left");
    send(view, cx, "file-notes.txt", "down:left");
    send(view, cx, "file-notes.txt", "up:left");
    await flush();
    expect(ran_sh(MOVE)).toEqual([]);
  });

  test("a release that misses every folder, or a move with no button held, forgets the drag", async () => {
    const { view, cx } = await tree();
    send(view, cx, "file-notes.txt", "down:left");
    send(view, cx, "file-src", "move", held);
    send(view, cx, "files", "up:left");
    expect(view.drag).toBeNull();
    send(view, cx, "file-src", "up:left");
    send(view, cx, "file-notes.txt", "down:left");
    send(view, cx, "file-src", "move", {});
    expect(view.drag).toBeNull();
    send(view, cx, "file-src", "up:left");
    send(view, cx, "file-notes.txt", "down:left");
    send(view, cx, "files", "down_out");
    send(view, cx, "file-src", "up:left");
    await flush();
    expect(ran_sh(MOVE)).toEqual([]);
  });

  test("a name taken in the folder is refused with a notice", async () => {
    changes.move = "taken";
    const { view, cx } = await tree();
    send(view, cx, "file-notes.txt", "down:left");
    send(view, cx, "file-src", "move", held);
    send(view, cx, "file-src", "up:left");
    await flush();
    expect(notices).toEqual([{ title: `Can't move "notes.txt"`, body: '"notes.txt" is already in src', level: "warning" }]);
    expect(view.selected).toBe("src");
  });
});

describe("searching inside files", () => {
  const record = (path: string, line: number, text: string) => `${path}\0${line}\0${text}\n`;

  beforeEach(() => {
    files[`${ROOT}/src/a.ts`] = "const a = 1;\nconst foo = a;\nexport { foo };";
    searchOut = (query) => (query === "foo" ? `${ROOT}\0${record("README.md", 3, "Use foo here")}${record("src/a.ts", 2, "\tconst foo = a;")}${record("src/a.ts", 3, "export { foo };")}` : `${ROOT}\0`);
  });

  async function searching(query = "foo") {
    const opened = await open();
    fire(opened.view, opened.cx, "files-mode-text");
    opened.view.input.set_value(query);
    opened.view.input.emit("change", opened.cx);
    opened.cx.afters.at(-1)?.(opened.cx);
    await flush();
    return opened;
  }

  const searches = () => execs.filter(([command, args]) => command === "sh" && args[1] === SEARCH).map(([, args, options]) => [args[3], options?.cwd]);

  test("the filter has Names and Text, and Text searches the repository after a pause in typing", async () => {
    const { view, cx } = await open();
    expect(texts(node(view, cx, "files-mode"))).toEqual(["Names", "Text"]);
    fire(view, cx, "files-mode-text");
    expect(node(view, cx, "files-mode-text").calls).toContainEqual(["bg", ["t.foreground14"]]);
    view.input.set_value("foo");
    view.input.emit("change", cx);
    expect(searches()).toEqual([]);
    expect(texts(view.render(cx))).toContain("Searching…");
    cx.afters.at(-1)?.(cx);
    await flush();
    expect(searches()).toEqual([["foo", ROOT]]);
  });

  test("the lines are listed under their file, with the line number and the text found", async () => {
    const { view, cx } = await searching();
    const file = node(view, cx, "hit-file-src/a.ts");
    expect(texts(file)).toEqual(["a.ts", "src", "2"]);
    expect(icons(file)).toEqual(["mods/kit/file-icons/typescript.svg"]);
    const line = node(view, cx, "hit-src/a.ts:2");
    expect(texts(line)).toEqual(["2", "const ", "foo", " = a;"]);
    expect(colorOf(line)).toContain("t.accent");
    expect(node(view, cx, "hit-README.md:3").calls).toContainEqual(["bg", ["t.selected"]]);
  });

  test("a click on a line opens a code file at that line, selected", async () => {
    const { view, cx } = await searching();
    fire(view, cx, "hit-src/a.ts:3");
    await flush();
    expect(view.preview.path).toBe("src/a.ts");
    expect(view.preview.state.selection).toEqual({ start: 28, end: 43 });
    expect(view.preview.state.focused).toBe(1);
    cx.afters.at(-1)?.(cx);
    expect(view.preview.state.focused).toBe(2);
  });

  test("a Markdown line opens in the viewer at that line", async () => {
    const { view, cx } = await searching();
    fire(view, cx, "hit-README.md:3");
    expect(ran).toEqual([["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: `${ROOT}/README.md`, line: 3 } }]]);
  });

  test("↓ steps over the file rows to the next line and keeps it in view, Enter opens it", async () => {
    const { view, cx } = await searching();
    const press = view.render(cx).calls.find(([name]) => name === "on_key_down")?.[1][0] as (event: { key: string }, cx: unknown) => void;
    press({ key: "down" }, cx);
    expect(view.at).toBe(1);
    expect(view.scroll.shown).toEqual([3]);
    view.input.emit("submit", cx);
    await flush();
    expect(view.preview.path).toBe("src/a.ts");
    expect(view.preview.state.selection).toEqual({ start: 13, end: 27 });
  });

  test("nothing found says so, and a file cut at its limit shows a plus", async () => {
    const many = Array.from({ length: 20 }, (_, at) => record("src/b.ts", at + 1, "foo")).join("");
    searchOut = (query) => (query === "foo" ? `${ROOT}\0${many}` : `${ROOT}\0`);
    const found = await searching();
    expect(texts(node(found.view, found.cx, "hit-file-src/b.ts"))).toContain("20+");
    const none = await searching("zzz");
    expect(texts(none.view.render(none.cx))).toContain("No lines match");
  });

  test("a search waits for the one running, then runs for the newest text only", async () => {
    let finish: (value: unknown) => void = () => {};
    const plain = herdr.exec;
    herdr.exec = ((command: string, args: string[], options?: Record<string, unknown>) => {
      if (command === "sh" && args[1] === SEARCH && args[3] === "fo") {
        execs.push([command, args, options]);
        return new Promise((resolve) => (finish = resolve));
      }
      return (plain as (...given: unknown[]) => unknown)(command, args, options);
    }) as never;
    const { view, cx } = await searching("fo");
    for (const text of ["foo", "foo"]) {
      view.input.set_value(text);
      view.input.emit("change", cx);
      cx.afters.at(-1)?.(cx);
    }
    expect(searches()).toEqual([["fo", ROOT]]);
    finish({ code: 0, stdout: `${ROOT}\0${record("old.ts", 1, "fo")}`, stderr: "" });
    await flush();
    expect(searches()).toEqual([["fo", ROOT], ["foo", ROOT]]);
    expect(texts(view.render(cx))).not.toContain("old.ts");
    expect(texts(view.render(cx))).toContain("a.ts");
  });

  test("the Text mode is remembered, and Names lists names again", async () => {
    const kept: Record<string, string> = {};
    (globalThis as Record<string, unknown>).localStorage = { getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => (kept[key] = value) };
    try {
      const { view, cx } = await searching();
      expect(kept["files.mode"]).toBe("text");
      fire(view, cx, "files-mode-names");
      expect(kept["files.mode"]).toBe("names");
      await flush();
      expect(texts(view.render(cx))).toContain("No file names match");
      kept["files.mode"] = "text";
      const again = await open();
      expect(again.view.mode).toBe("text");
    } finally {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  });

  test("another repository searches again", async () => {
    const { view, cx } = await searching();
    cwd = OTHER;
    view.render(cx);
    await flush();
    expect(searches()).toEqual([["foo", ROOT], ["foo", OTHER]]);
  });
});

describe("a space on another machine", () => {
  const sent = (script: string) => execs.filter(([command, args]) => command === "sh" && args[1] === script).map(([, , options]) => options?.on);
  let asked: [string, unknown][];

  beforeEach(() => {
    machine = "vps";
    asked = [];
    herdr.readTextFile = (async (path: string, options?: unknown) => {
      asked.push([path, options]);
      return path in files ? files[path] : null;
    }) as never;
  });

  afterEach(() => {
    delete herdr.window;
  });

  test("its repository is found, listed and read for git there, with the machine before its folder", async () => {
    const { view, cx, shown } = await open();
    expect(execs.find(([command]) => command === "git")?.[2]).toEqual({ cwd: `${ROOT}/src`, on: "vps" });
    expect(shown()).toEqual(expect.arrayContaining(["Files", "vps:/Users/me/w/app", "src", "README.md"]));
    expect(sent(LIST_SCRIPT)).toEqual(["vps"]);
    expect(sent(GIT_SCRIPT)).toEqual(["vps"]);
    expect(colorOf(node(view, cx, "file-notes.txt"))).toContain("t.ansi2");
  });

  test("nothing there is watched, and the tree is read again every 10 seconds while the window is active", async () => {
    const { cx } = await open();
    expect(watches).toEqual([]);
    herdr.window = (() => ({ active: false })) as never;
    cx.ticks[0](cx);
    await flush();
    expect(sent(LIST_SCRIPT)).toHaveLength(1);
    herdr.window = (() => ({ active: true })) as never;
    cx.ticks[0](cx);
    await flush();
    expect(sent(LIST_SCRIPT)).toHaveLength(2);
  });

  test("a slow machine is read less often, and the window coming back reads it at once", async () => {
    const { view, cx } = await open();
    view.pollAt = Date.now() + 60000;
    cx.ticks[0](cx);
    await flush();
    expect(sent(LIST_SCRIPT)).toHaveLength(1);
    herdr.window = (() => ({ active: false })) as never;
    view.render(cx);
    herdr.window = (() => ({ active: true })) as never;
    view.render(cx);
    await flush();
    expect(sent(LIST_SCRIPT)).toHaveLength(2);
  });

  test("a file opens as code read on that machine, with no app to open it here", async () => {
    const { view, cx, shown } = await open();
    fire(view, cx, "file-notes.txt");
    await flush();
    expect(asked).toEqual([[`${ROOT}/notes.txt`, { on: "vps" }]]);
    expect(shown()).toContain("hello");
    expect(find(view.render(cx), (item) => item.key === "files-editor")).toBeNull();
  });

  test("a picture shows as code there too, and says it is binary without the app's button", async () => {
    files[`${ROOT}/logo.png`] = "\0PNG";
    const { view, cx, shown } = await open();
    fire(view, cx, "file-logo.png");
    await flush();
    expect(execs.some(([command]) => command === "open")).toBe(false);
    expect(shown()).toContain("Binary file · no text preview");
    expect(shown()).not.toContain("Open with default app");
  });

  test("a Markdown file opens in the viewer, which reads it on that machine", async () => {
    const { view, cx } = await open();
    fire(view, cx, "file-README.md");
    expect(ran).toEqual([["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: `${ROOT}/README.md`, on: "vps" } }]]);
  });

  test("its rows drag their path with the machine, and never move", async () => {
    const { view, cx } = await open();
    expect(node(view, cx, "file-README.md").calls).toContainEqual(["drag_paths", [[`${ROOT}/README.md`], { on: "vps" }]]);
    for (const handler of node(view, cx, "file-notes.txt").handlers["down:left"] ?? []) handler({}, cx);
    for (const handler of node(view, cx, "file-src").handlers.move ?? []) handler({ pressed_button: "left" }, cx);
    for (const handler of node(view, cx, "file-src").handlers["up:left"] ?? []) handler({}, cx);
    await flush();
    expect(execs.filter(([, args]) => args?.[1] === MOVE)).toEqual([]);
  });

  test("the row menu has only what works there, and passes the machine on", async () => {
    const { view, cx } = await open();
    fire(view, cx, "file-README.md", "down:right");
    expect(overlays.at(-1)).toMatchObject({ height: 5 * 2 + 26 + 3 * 30, props: { role: "menu", path: `${ROOT}/README.md`, on: "vps" } });
    const menu = new Files();
    const mcx = makeCx();
    menu.init({ overlay: "o9", ...overlays.at(-1)?.props }, mcx);
    expect(texts(menu.render(mcx))).toEqual(["README.md", "Open beside", "Copy path", "Copy relative path"]);
    fire(menu, mcx, "files-menu-open");
    expect(ran.at(-1)).toEqual(["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: `${ROOT}/README.md`, on: "vps" } }]);
  });

  test("the filter and the text search run there", async () => {
    const { view, cx } = await open();
    view.input.set_value("plan");
    view.input.emit("change", cx);
    await flush();
    expect(execs.filter(([, args]) => args?.[1]?.includes("ls-files --cached")).map(([, , options]) => options?.on)).toEqual(["vps"]);
    fire(view, cx, "files-mode-text");
    cx.afters.at(-1)?.(cx);
    await flush();
    expect(sent(SEARCH)).toEqual(["vps"]);
  });

  test("a machine that doesn't answer, or a listing cut short, says the folder can't be read", async () => {
    const plain = herdr.exec;
    herdr.exec = (async (command: string, args: string[], options?: Record<string, unknown>) => {
      if (command === "sh" && args[1] === LIST_SCRIPT) {
        execs.push([command, args, options]);
        return { code: 0, stdout: "f\0README.md\0", stderr: "" };
      }
      return (plain as (...given: unknown[]) => unknown)(command, args, options);
    }) as never;
    const { shown } = await open();
    expect(shown()).toContain("Can't read this folder on vps");
  });

  test("a terminal block on another machine is followed by its address and folder", () => {
    expect(locate({ tab: "t1", pane: null, terminal: "vps/t3", cwd: "/srv/app" }, [{ pane: "p1", tab: "t1", cwd: "/Users/me" }], { machine: null, folder: "/Users/me" })).toEqual({ cwd: "/srv/app", machine: "vps", pane: null });
    expect(locate({ tab: "t1", pane: null, terminal: "t3", cwd: "/Users/me/x" }, [], { machine: "vps" })).toEqual({ cwd: "/Users/me/x", machine: null, pane: null });
    expect(locate({ tab: "t1", pane: "p1", terminal: "t7", cwd: "/home/me" }, [{ pane: "p1", tab: "t1", cwd: "/home/me/app" }], { machine: "vps" })).toEqual({ cwd: "/home/me/app", machine: "vps", pane: "p1" });
  });

  test("going back to this computer lists its folder here again", async () => {
    const { view, cx } = await open();
    machine = null;
    cwd = OTHER;
    view.render(cx);
    await flush();
    expect(sent(LIST_SCRIPT).at(-1)).toBeNull();
    expect(watches.map((watch) => watch.dir)).toEqual([OTHER]);
  });
});

describe("a repository on Windows", () => {
  const WIN = "C:/dev/app";
  let commands: string[];

  beforeEach(() => {
    commands = [];
    cwd = "C:\\dev\\app\\src";
    herdr.exec = (async (command: string, args: string[], options?: Record<string, unknown>) => {
      execs.push([command, args, options]);
      if (command === "git") return { code: 0, stdout: `${WIN}\n`, stderr: "" };
      if (command !== "powershell") throw new Error(`${command} isn't on Windows`);
      const script = args.at(-1) as string;
      commands.push(script);
      if (script.endsWith(LIST_PS(WIN))) return { code: 0, stdout: entries([["src", true], ["a.ts", false]]), stderr: "" };
      if (script.endsWith(LIST_PS(`${WIN}/src`))) return { code: 0, stdout: entries([["b.ts", false]]), stderr: "" };
      if (script.endsWith(GIT_STATE_PS)) return { code: 0, stdout: [WIN, " M a.ts", ":ignored:", ":done:", ""].join("\0"), stderr: "" };
      if (script.endsWith(ALL_FILES_PS)) return { code: 0, stdout: [WIN, "a.ts", "src/b.ts", ""].join("\0"), stderr: "" };
      if (script.endsWith(SEARCH_PS("needle"))) return { code: 0, stdout: `${WIN}\0src/b.ts\u00003\0a needle`, stderr: "" };
      return { code: 0, stdout: "ok", stderr: "" };
    }) as never;
  });

  async function menu(props: Record<string, unknown>) {
    const cx = makeCx();
    const view = new Files();
    view.init({ overlay: "o9", root: WIN, ...props }, cx);
    return { view, cx };
  }

  test("the tree, its marks, an open folder, the name filter and Text all go through PowerShell", async () => {
    const { view, cx, shown } = await open();
    expect(shown()).toEqual(expect.arrayContaining(["src", "a.ts", "M"]));
    fire(view, cx, "file-src");
    await flush();
    expect(shown()).toContain("b.ts");
    view.input.set_value("b.ts");
    view.input.emit("change", cx);
    await flush();
    expect(byKey(view.render(cx), "match-src/b.ts")).toBeDefined();
    view.query = "needle";
    view.mode = "text";
    view.search(cx);
    await flush();
    expect(view.hits.lines).toEqual([{ path: "src/b.ts", line: 3, text: "a needle" }]);
  });

  test("the menu opens, reveals and trashes with PowerShell, and copies the path as Windows writes it", async () => {
    const { view, cx } = await menu({ role: "menu", path: `${WIN}/a.ts`, relative: "a.ts", dir: false });
    expect(texts(view.render(cx))).toContain("Reveal in Explorer");
    fire(view, cx, "files-menu-copy");
    fire(view, cx, "files-menu-reveal");
    fire(view, cx, "files-menu-editor");
    fire(view, cx, "files-menu-trash");
    fire(view, cx, "files-menu-trash");
    await flush();
    expect(cx.clipboard).toEqual(["C:\\dev\\app\\a.ts"]);
    expect(commands.map((script, at) => script.endsWith([REVEAL_PS, OPEN_PS, TRASH_PS][at]?.(`${WIN}/a.ts`) as string))).toEqual([true, true, true]);
    expect(shared["files.change"]).toMatchObject({ root: WIN, from: `${WIN}/a.ts`, to: null });
  });

  test("a backslash in a new file's name goes into a folder, and a rename refuses it", async () => {
    const made = await menu({ role: "name", action: "file", folder: WIN, path: WIN, dir: true });
    made.view.menu.input.set_value("docs\\a.md");
    made.view.menu.input.emit("submit", made.cx);
    await flush();
    expect(written).toEqual([[`${WIN}/docs/a.md`, "", null]]);
    const renamed = await menu({ role: "name", action: "rename", folder: WIN, path: `${WIN}/a.ts`, dir: false });
    renamed.view.menu.input.set_value("src\\a.ts");
    renamed.view.menu.input.emit("submit", renamed.cx);
    await flush();
    expect(texts(renamed.view.render(renamed.cx))).toContain('A name can\'t hold "/"');
    expect(commands).toHaveLength(1);
  });

  test("another machine's Windows-looking folder still asks its sh", async () => {
    machine = "vps";
    await open();
    expect(commands).toEqual([]);
    expect(execs.some(([command]) => command === "sh")).toBe(true);
  });
});
