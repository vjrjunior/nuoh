import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { byKey, calls, click, type FakeEditor, find, flush, herdr, makeCx, type Node, own, svgs, texts, walk } from "./app-mocks";
import { removeTempDirs, tempDir } from "./helpers";

const { default: Markdown } = await import("../mods/markdown/main.js");
const { handleLink } = await import("../mods/markdown/link.js");

const HOME = "/Users/me";
const DIR = "/Users/me/w/app/abc-1234";
const FILE = `${DIR}/NOTES.md`;

let files: Record<string, string>;
let reads: string[];
let execs: [string, string[]][];
let watches: { dir: string; resolve: (paths: string[]) => void }[];
let given: Record<string, unknown>;
let slow: ((value: string | null) => void)[] | null;
let commands: ((command: string) => void)[];
let sharedState: Record<string, unknown>;

const originalTheme = herdr.theme;

const leftBefore = { ...herdr };

afterEach(() => {
  herdr.theme = originalTheme;
});

afterAll(() => {
  for (const key of Object.keys(herdr)) delete herdr[key];
  Object.assign(herdr, leftBefore);
});

beforeEach(() => {
  files = { [FILE]: "# Draft autosave\n\nBody text" };
  reads = [];
  execs = [];
  watches = [];
  given = { file: FILE };
  slow = null;
  commands = [];
  sharedState = {};
  Object.assign(herdr, {
    nextCommand: () => new Promise((resolve) => commands.push(resolve)),
    shared: (key: string) => sharedState[key],
    props: () => given,
    home: () => HOME,
    settings: () => ({ dark: true }),
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? "#505050" : undefined) }),
    readTextFile: (path: string) => {
      reads.push(path);
      if (slow) return new Promise((resolve) => slow?.push(resolve));
      return Promise.resolve(path in files ? files[path] : null);
    },
    watchFolder: (dir: string) => Object.assign(new Promise((resolve) => watches.push({ dir, resolve })), { cancel() {} }),
    exec: async (command: string, args: string[]) => {
      execs.push([command, args]);
      return { code: 0, stdout: "", stderr: "" };
    },
    appHome: () => null,
    checking: () => false,
    writeTextFile: async (path: string) => {
      throw new Error(`no write expected to ${path}`);
    },
    notify: () => {},
    panes: () => [],
    focused: () => null,
    run: () => null,
    setShared: (key: string, value: unknown) => {
      sharedState[key] = value;
    },
    hc: async () => ({ code: 1, stdout: "", stderr: "" }),
    closeOverlay: () => {},
  });
});

async function open(props: Record<string, unknown> = given, full: Record<string, unknown> = props) {
  given = full;
  const cx = makeCx();
  const view = new Markdown();
  view.init(props, cx);
  await flush();
  return { view, cx };
}

function linkHandler(view: { render(): Node }) {
  const node = find(view.render(), (item) => item.calls.some(([name]) => name === "on_link_click"));
  return node?.calls.find(([name]) => name === "on_link_click")?.[1][0] as (url: string, cx: unknown) => void;
}

describe("reading", () => {
  test("the pane shows the file, its name and its folder from home", async () => {
    const { view } = await open();
    const shown = texts(view.render());
    expect(shown).toContain("# Draft autosave\n\nBody text");
    expect(shown).toContain("NOTES.md");
    expect(shown).toContain("~/w/app/abc-1234");
  });

  test("the header shows the file's type icon in its own colors", async () => {
    const { view } = await open();
    const head = byKey(view.render(), "md-head");
    expect(walk(head).flatMap((node) => calls(node, "image"))).toEqual(["mods/kit/file-icons/markdown.svg"]);
    expect(svgs(head)).not.toContain("mods/kit/icons/file-text.svg");
  });

  test("the blocks scroll together and each one's text can be selected", async () => {
    const { view } = await open();
    const blocks = byKey(view.render(), "md-blocks");
    expect(blocks.calls.map(([name]) => name)).toEqual(expect.arrayContaining(["overflow_y_scrollbar", "track_scroll"]));
    const node = find(blocks, (item) => item.texts.includes("# Draft autosave\n\nBody text")) as Node;
    expect(node.calls).toContainEqual(["selectable", [true]]);
  });

  test("front matter is hidden", async () => {
    files[FILE] = "---\ntitle: x\n---\n# Plan";
    const { view } = await open();
    expect(texts(view.render())).toContain("# Plan");
    expect(texts(view.render()).join("\n")).not.toContain("title: x");
  });

  test("a missing file says so and comes back when it appears", async () => {
    delete files[FILE];
    const { view } = await open();
    expect(texts(view.render())).toContain("NOTES.md is gone");
    files[FILE] = "# Back";
    watches.at(-1)?.resolve([DIR]);
    await flush();
    expect(texts(view.render())).toContain("# Back");
  });

  test("without a file the pane says there is nothing to show", async () => {
    const { view } = await open({});
    expect(texts(view.render())).toContain("No file to show");
    expect(reads).toEqual([]);
  });
});

describe("watching", () => {
  test("the folder of the file is watched", async () => {
    await open();
    expect(watches.map((watch) => watch.dir)).toEqual([DIR]);
  });

  test("a change to the file reads it again", async () => {
    const { view } = await open();
    files[FILE] = "# Changed";
    watches.at(-1)?.resolve([FILE]);
    await flush();
    expect(texts(view.render())).toContain("# Changed");
    expect(watches).toHaveLength(2);
  });

  test("a change to another file does not read it again", async () => {
    await open();
    watches.at(-1)?.resolve([`${DIR}/other.ts`]);
    await flush();
    expect(reads).toEqual([FILE]);
  });

  test("only the newest read is shown", async () => {
    slow = [];
    const { view, cx } = await open();
    click(byKey(view.render(), "md-reload"), cx);
    await flush();
    const [first, second] = slow;
    second?.("# Second");
    first?.("# First");
    await flush();
    expect(texts(view.render())).toContain("# Second");
    expect(texts(view.render())).not.toContain("# First");
  });
});

describe("watching, after review", () => {
  test("a failed watch starts again on reload", async () => {
    let fail = true;
    herdr.watchFolder = ((dir: string) => {
      if (fail) {
        fail = false;
        return Object.assign(Promise.reject(new Error("too many folders")), { cancel() {} });
      }
      return Object.assign(new Promise((resolve) => watches.push({ dir, resolve })), { cancel() {} });
    }) as never;
    const { view, cx } = await open();
    expect(watches).toEqual([]);
    click(byKey(view.render(), "md-reload"), cx);
    await flush();
    expect(watches.map((watch) => watch.dir)).toEqual([DIR]);
  });

  test("going back to a folder keeps a single watcher on it", async () => {
    files["/Users/me/w/app/docs/plan.md"] = "# The plan";
    const { view, cx } = await open();
    linkHandler(view)("../docs/plan.md", cx);
    await flush();
    click(byKey(view.render(), "md-back"), cx);
    await flush();
    const before = reads.length;
    files[FILE] = "# Changed";
    for (const watch of watches.filter((item) => item.dir === DIR)) watch.resolve([FILE]);
    await flush();
    expect(reads.length - before).toBe(1);
  });

  test("a change that leaves the text the same does not redraw", async () => {
    const { cx } = await open();
    const before = cx.notified;
    watches.at(-1)?.resolve([DIR]);
    await flush();
    expect(reads).toEqual([FILE, FILE]);
    expect(cx.notified).toBe(before);
  });
});

describe("links and buttons", () => {
  test("a web link opens in the browser", async () => {
    const { view, cx } = await open();
    linkHandler(view)("https://example.com/a", cx);
    expect(execs).toContainEqual(["open", ["https://example.com/a"]]);
  });

  test("a link to another file opens in its own app", async () => {
    const { view, cx } = await open();
    linkHandler(view)("shots/01.png", cx);
    expect(execs).toContainEqual(["open", [`${DIR}/shots/01.png`]]);
  });

  test("a markdown link opens in the pane and Back returns", async () => {
    files["/Users/me/w/app/docs/plan.md"] = "# The plan";
    const { view, cx } = await open();
    linkHandler(view)("../docs/plan.md", cx);
    await flush();
    expect(texts(view.render())).toContain("# The plan");
    expect(texts(view.render())).toContain("plan.md");
    expect(watches.at(-1)?.dir).toBe("/Users/me/w/app/docs");
    click(byKey(view.render(), "md-back"), cx);
    await flush();
    expect(texts(view.render())).toContain("# Draft autosave\n\nBody text");
    expect(find(view.render(), (item) => item.key === "md-back")).toBeNull();
  });

  test("the old folder's watch stops after moving to another folder", async () => {
    files["/Users/me/w/app/docs/plan.md"] = "# The plan";
    const { view, cx } = await open();
    const old = watches[0];
    linkHandler(view)("../docs/plan.md", cx);
    await flush();
    const before = reads.length;
    old?.resolve([FILE]);
    await flush();
    expect(reads.length).toBe(before);
    expect(texts(view.render())).toContain("# The plan");
  });

  test("an anchor on the same page reads nothing again and opens nothing", async () => {
    const { view, cx } = await open();
    linkHandler(view)("#plan", cx);
    await flush();
    expect(execs).toEqual([]);
    expect(reads).toEqual([FILE]);
  });

  test("Open opens the shown file in its own app", async () => {
    const { view, cx } = await open();
    click(byKey(view.render(), "md-editor"), cx);
    expect(execs).toContainEqual(["open", [FILE]]);
  });

  test("the header's Open is a named button with a gray icon and Reload an icon with a tooltip", async () => {
    herdr.theme = () => new Proxy({}, { get: (_x, p) => (typeof p === "string" ? `t.${p}` : undefined) });
    files["/Users/me/w/app/docs/plan.md"] = "# The plan";
    const { view, cx } = await open();
    linkHandler(view)("../docs/plan.md", cx);
    await flush();
    const root = view.render();
    const zed = byKey(root, "md-editor");
    expect(texts(zed)).toContain("Open");
    expect(svgs(zed)).toEqual(["mods/kit/icons/external-link.svg"]);
    const zedIcon = find(zed, (item) => item.calls.some(([n, a]) => n === "svg" && a[0] === "mods/kit/icons/external-link.svg")) as Node;
    expect(zedIcon.calls).toContainEqual(["text_color", ["t.muted"]]);
    const reload = byKey(root, "md-reload");
    expect(reload.calls).toContainEqual(["tooltip", ["Reload"]]);
    expect(svgs(reload)).toEqual(["mods/kit/icons/rotate-cw.svg"]);
    const back = byKey(root, "md-back");
    expect(svgs(back)).toEqual(["mods/kit/icons/arrow-left.svg"]);
    expect(texts(back)).toEqual(["Back"]);
    for (const node of [zed, reload, back]) {
      for (const glyph of ["\u2197", "\u21bb", "\u2190"]) expect(texts(node).join("")).not.toContain(glyph);
    }
  });

  test("reload reads the file again", async () => {
    const { view, cx } = await open();
    click(byKey(view.render(), "md-reload"), cx);
    await flush();
    expect(reads).toEqual([FILE, FILE]);
  });
});

describe("leaving a folder", () => {
  test("cancels the watch on it", async () => {
    const cancelled: string[] = [];
    herdr.watchFolder = ((dir: string) => Object.assign(new Promise((resolve) => watches.push({ dir, resolve })), { cancel: () => cancelled.push(dir) })) as never;
    files["/Users/me/w/app/docs/plan.md"] = "# The plan";
    const { view, cx } = await open();
    linkHandler(view)("../docs/plan.md", cx);
    await flush();
    expect(cancelled).toEqual([DIR]);
    expect(watches.map((watch) => watch.dir)).toEqual([DIR, "/Users/me/w/app/docs"]);
  });
});

describe("taking a file from another mod", () => {
  async function send(file: string, at: string) {
    sharedState["markdown.request"] = { file, tab: "t1", at };
    commands.shift()?.("show");
    await flush();
  }

  test("show switches to the requested file and Back returns", async () => {
    files[`${DIR}/PLAN.md`] = "# Plan";
    const { view, cx } = await open();
    await send(`${DIR}/PLAN.md`, "1");
    expect(texts(view.render())).toContain("# Plan");
    click(byKey(view.render(), "md-back"), cx);
    await flush();
    expect(texts(view.render())).toContain("# Draft autosave\n\nBody text");
  });

  test("a request is taken once", async () => {
    files[`${DIR}/PLAN.md`] = "# Plan";
    const { view } = await open();
    await send(`${DIR}/PLAN.md`, "1");
    await send(`${DIR}/PLAN.md`, "1");
    expect(view.history).toEqual([FILE]);
  });

  test("the file already shown keeps its history", async () => {
    const { view } = await open();
    await send(FILE, "2");
    expect(view.history).toEqual([]);
  });

  test("a viewer opened empty takes the file without a Back", async () => {
    const { view } = await open({});
    await send(FILE, "3");
    expect(texts(view.render())).toContain("NOTES.md");
    expect(view.history).toEqual([]);
  });

  test("other commands are ignored", async () => {
    const { view } = await open();
    sharedState["markdown.request"] = { file: `${DIR}/PLAN.md`, tab: "t1", at: "4" };
    commands.shift()?.("other");
    await flush();
    expect(view.file).toBe(FILE);
  });
});

describe("reading in a column", () => {
  test("the text sits in a centered column at most 760 px wide, at 14 px", async () => {
    const { view } = await open();
    const blocks = byKey(view.render(), "md-blocks");
    expect(blocks.calls).toContainEqual(["text_size", [14]]);
    expect(blocks.calls).toContainEqual(["items_center", []]);
    expect(blocks.kids.every((child) => child.calls.some(([name, args]) => name === "max_w" && args[0] === 760))).toBe(true);
  });
});

describe("opening at a line", () => {
  const PLAN = ["# Plan", "", "Intro", "", "## Steps", "", "One", "", "Two", "still two", "", "## Later", "", "Three"].join("\n");
  const marks = (view: { render(): Node }) => walk(view.render()).flatMap((node) => node.calls.filter(([name]) => name === "highlight_range").map(([, args]) => args));
  const shownBlocks = (view: { render(): Node }) => byKey(view.render(), "md-blocks").kids.map((child) => texts(child)[0]?.split("\n")[0]);

  beforeEach(() => {
    files[FILE] = PLAN;
  });

  test("a line in the props scrolls its paragraph to the top and marks it with the selection color", async () => {
    const { view, cx } = await open({ file: FILE, line: 10 });
    expect(shownBlocks(view)).toEqual(["# Plan", "## Steps", "Two", "## Later"]);
    expect(view.scroll.shown).toEqual([3]);
    for (const after of cx.afters) after(cx);
    expect(view.scroll.shown).toEqual([3, 2]);
    expect(marks(view)).toEqual([[0, "Two\nstill two".length, "#505050"]]);
  });

  test("without a line it opens at the top, split only at its headings, with no mark", async () => {
    const { view, cx } = await open({ file: FILE });
    expect(shownBlocks(view)).toEqual(["# Plan", "## Steps", "## Later"]);
    expect(view.scroll.shown).toEqual([]);
    expect(cx.afters).toEqual([]);
    expect(marks(view)).toEqual([]);
  });

  test("a click in the text takes the mark away, and the next file has none", async () => {
    files[`${DIR}/PLAN.md`] = "# Other";
    const { view, cx } = await open({ file: FILE, line: 7 });
    expect(marks(view)).toHaveLength(1);
    for (const press of byKey(view.render(), "md-blocks").handlers["down:left"] ?? []) press({}, cx);
    expect(marks(view)).toEqual([]);
    view.goTo(7, cx);
    expect(marks(view)).toHaveLength(1);
    view.follow("PLAN.md", cx);
    await flush();
    expect(marks(view)).toEqual([]);
  });

  test("a viewer already showing the file scrolls to a requested line, without a Back", async () => {
    const { view, cx } = await open();
    sharedState["markdown.request"] = { file: FILE, line: 14, tab: "t1", at: "9" };
    commands.shift()?.("show");
    await flush();
    expect(view.history).toEqual([]);
    expect(shownBlocks(view)).toEqual(["# Plan", "## Steps", "## Later"]);
    for (const after of cx.afters) after(cx);
    expect(view.scroll.shown.at(-1)).toBe(2);
    expect(marks(view)).toEqual([["## Later\n\n".length, "## Later\n\nThree".length, "#505050"]]);
  });

  test("a Cmd-click on ./NOTES.md:14 beside a viewer showing NOTES.md scrolls it, without a Back", async () => {
    const { view, cx } = await open();
    herdr.panes = (() => [
      { pane: "p1", tab: "t1" },
      { pane: "p2", tab: "t1", mod: "markdown" },
    ]) as never;
    herdr.focused = (() => ({ tab: "t1", pane: "p1" })) as never;
    herdr.setShared = ((key: string, value: unknown) => {
      sharedState[key] = value;
    }) as never;
    herdr.run = (() => commands.shift()?.("show")) as never;
    handleLink({ link: { kind: "file", raw: "./NOTES.md:14", path: `${DIR}/./NOTES.md`, line: 14 }, source: { pane: "p1" } });
    await flush();
    expect(view.file).toBe(FILE);
    expect(view.history).toEqual([]);
    for (const after of cx.afters) after(cx);
    expect(view.scroll.shown.at(-1)).toBe(2);
  });

  test("each block after the first gets the space above it that one text view gave: a heading by its level, a cut paragraph a paragraph's", async () => {
    files[FILE] = ["# Plan", "", "Intro", "", "### Steps", "", "One", "", "Two", "", "## Later", "", "Three"].join("\n");
    const { view } = await open({ file: FILE, line: 9 });
    const gaps = byKey(view.render(), "md-blocks").kids.map((child) => own(child, "pt"));
    expect(shownBlocks(view)).toEqual(["# Plan", "### Steps", "Two", "## Later"]);
    expect(gaps).toEqual([[], [[23]], [[10]], [[30]]]);
  });

  test("a request for another file at a line opens it there", async () => {
    files[`${DIR}/PLAN.md`] = PLAN;
    const { view } = await open({ file: `${DIR}/README.md` });
    sharedState["markdown.request"] = { file: `${DIR}/PLAN.md`, line: 3, tab: "t1", at: "10" };
    commands.shift()?.("show");
    await flush();
    expect(view.file).toBe(`${DIR}/PLAN.md`);
    expect(marks(view)).toEqual([["# Plan\n\n".length, "# Plan\n\nIntro".length, "#505050"]]);
  });
});

describe("following an anchor", () => {
  const PLAN = ["# Plan", "", "Intro", "", "## Decisões", "", "One", "", "## Later", "", "Three", "", "## Later"].join("\n");
  const marks = (view: { render(): Node }) => walk(view.render()).flatMap((node) => node.calls.filter(([name]) => name === "highlight_range").map(([, args]) => args));
  let notes: Record<string, unknown>[];

  beforeEach(() => {
    files[FILE] = PLAN;
    notes = [];
    herdr.notify = ((note: Record<string, unknown>) => notes.push(note)) as never;
  });

  const settle = (cx: ReturnType<typeof makeCx>) => {
    for (const after of cx.afters) after(cx);
  };

  test("#heading scrolls the same page to it and marks it, without a Back", async () => {
    const { view, cx } = await open();
    linkHandler(view)("#later", cx);
    settle(cx);
    expect(view.scroll.shown).toEqual([3, 2]);
    expect(marks(view)).toEqual([[0, "## Later".length, "#505050"]]);
    expect(view.history).toEqual([]);
    expect(reads).toEqual([FILE]);
  });

  test("the anchor is found as written, by its slug, and a repeat by its -1", async () => {
    const { view, cx } = await open();
    linkHandler(view)("#Decis%C3%B5es", cx);
    settle(cx);
    expect(view.scroll.shown.at(-1)).toBe(1);
    linkHandler(view)("#later-1", cx);
    settle(cx);
    expect(view.scroll.shown.at(-1)).toBe(3);
    expect(notes).toEqual([]);
  });

  test("#L11 goes to line 11", async () => {
    const { view, cx } = await open();
    linkHandler(view)("#L11", cx);
    settle(cx);
    expect(marks(view)).toEqual([["## Later\n\n".length, "## Later\n\nThree".length, "#505050"]]);
  });

  test("a heading that isn't there says so and the page stays where it was", async () => {
    const { view, cx } = await open();
    linkHandler(view)("#nope", cx);
    expect(notes).toEqual([{ title: 'No heading "#nope" in NOTES.md', level: "warning", timeout: 3000 }]);
    expect(view.scroll.shown).toEqual([]);
    expect(cx.afters).toEqual([]);
    expect(marks(view)).toEqual([]);
  });

  test("another file's anchor opens that file at its heading once it is read, and Back returns", async () => {
    files[`${DIR}/PLAN.md`] = PLAN;
    files[FILE] = "# Notes";
    const { view, cx } = await open();
    linkHandler(view)("PLAN.md#decis%C3%B5es", cx);
    await flush();
    settle(cx);
    expect(view.file).toBe(`${DIR}/PLAN.md`);
    expect(view.scroll.shown.at(-1)).toBe(1);
    expect(marks(view)).toEqual([[0, "## Decisões".length, "#505050"]]);
    expect(view.history).toEqual([FILE]);
  });

  test("another file without the heading opens at the top and says so", async () => {
    files[`${DIR}/PLAN.md`] = PLAN;
    const { view } = await open();
    linkHandler(view)("PLAN.md#nope", makeCx());
    await flush();
    expect(view.file).toBe(`${DIR}/PLAN.md`);
    expect(view.scroll.shown).toEqual([]);
    expect(notes).toEqual([{ title: 'No heading "#nope" in PLAN.md', level: "warning", timeout: 3000 }]);
  });

  test("a link to the same file with an anchor stays on the page", async () => {
    const { view, cx } = await open();
    linkHandler(view)("NOTES.md#later", cx);
    settle(cx);
    expect(view.history).toEqual([]);
    expect(reads).toEqual([FILE]);
    expect(view.scroll.shown.at(-1)).toBe(2);
  });

  test("an anchor in the props or in a request opens the file there", async () => {
    files[`${DIR}/PLAN.md`] = PLAN;
    const first = await open({ file: FILE, anchor: "later" });
    expect(first.view.scroll.shown).toEqual([3]);
    const { view, cx } = await open({ file: `${DIR}/README.md` });
    sharedState["markdown.request"] = { file: `${DIR}/PLAN.md`, anchor: "decisões", tab: "t1", at: "20" };
    commands.at(-1)?.("show");
    await flush();
    settle(cx);
    expect(view.file).toBe(`${DIR}/PLAN.md`);
    expect(view.scroll.shown.at(-1)).toBe(1);
    sharedState["markdown.request"] = { file: `${DIR}/PLAN.md`, anchor: "later", tab: "t1", at: "21" };
    commands.at(-1)?.("show");
    await flush();
    settle(cx);
    expect(view.history).toEqual([`${DIR}/README.md`]);
    expect(view.scroll.shown.at(-1)).toBe(2);
  });
});

describe("the picker", () => {
  const TOP = "/Users/me/w/app";
  let read: string;
  let opened: [string, unknown][];
  let closed: string[];
  let readFrom: string[];

  beforeEach(() => {
    readFrom = [];
    read = ["● Wrote docs/plan.md", "  and NOTES.md"].join("\n");
    opened = [];
    closed = [];
    Object.assign(herdr, {
      panes: () => [
        { pane: "p1", tab: "t1", terminal: "t7", cwd: TOP },
        { pane: "p2", tab: "t1", terminal: null, mod: "files" },
      ],
      focused: () => ({ tab: "t1", pane: "p1", terminal: "t7", cwd: TOP }),
      hc: async (args: string[]) => (readFrom.push(args[1]), { code: 0, stdout: JSON.stringify({ text: args[1] === "t7" ? read : "" }), stderr: "" }),
      exec: async (command: string, args: string[]) => {
        const script = args[1];
        if (script.includes("xargs -0 ls -t")) return { code: 0, stdout: `${TOP}\nREADME.md\ndocs/plan.md\n`, stderr: "" };
        if (script.includes("ls-files --cached --others --exclude-standard -z")) return { code: 0, stdout: `${TOP}\0README.md\0docs/plan.md\0sub/NOTES.md\0`, stderr: "" };
        const found = args.slice(4).filter((path) => path === "docs/plan.md");
        return { code: 0, stdout: found.map((path) => `${path}\0${TOP}/${path}\0`).join(""), stderr: "" };
      },
      run: (name: string, args: unknown) => opened.push([name, args]),
      closeOverlay: (id: string) => closed.push(id),
    });
  });

  async function picker(props: Record<string, unknown> = { overlay: "o1" }) {
    const { view, cx } = await open(props);
    return { view, cx, rows: () => texts(view.render()) };
  }

  test("the screen's Markdown files come first, newest first, then the repository's", async () => {
    const { rows } = await picker();
    const shown = rows();
    expect(shown).toContain("ON THIS SCREEN");
    expect(shown).toContain("IN THIS REPOSITORY");
    expect(shown.indexOf("NOTES.md")).toBeLessThan(shown.indexOf("plan.md"));
    expect(shown.indexOf("plan.md")).toBeLessThan(shown.indexOf("README.md"));
    expect(shown.filter((text) => text === "plan.md")).toHaveLength(1);
  });

  test("each row shows its file's type icon, not the kit's grey file", async () => {
    const { view } = await picker();
    const root = view.render();
    const pictures = walk(root).flatMap((node) => calls(node, "image"));
    expect(pictures).toContain("mods/kit/file-icons/readme.svg");
    expect(pictures).toContain("mods/kit/file-icons/markdown.svg");
    expect(svgs(root)).not.toContain("mods/kit/icons/file-text.svg");
  });

  test("Enter opens the chosen file beside the terminal it read and closes", async () => {
    const { view, cx } = await picker();
    view.picker.input.emit("submit", cx);
    expect(opened).toEqual([["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: `${TOP}/sub/NOTES.md` } }]]);
    expect(closed).toEqual(["o1"]);
  });

  test("arrows move the choice and wrap", async () => {
    const { view, cx } = await picker();
    const root = view.render();
    const keys = root.calls.find(([name]) => name === "on_key_down")?.[1][0] as (event: { key: string }, cx: unknown) => void;
    keys({ key: "up" }, cx);
    expect(view.picker.at).toBe(2);
    keys({ key: "down" }, cx);
    expect(view.picker.at).toBe(0);
    keys({ key: "escape" }, cx);
    expect(closed).toEqual(["o1"]);
  });

  test("typing filters the rows", async () => {
    const { view, cx, rows } = await picker();
    view.picker.input.set_value("readme");
    view.picker.input.emit("change", cx);
    expect(rows()).toContain("README.md");
    expect(rows()).not.toContain("plan.md");
  });

  test("a typed path that exists opens when nothing matches", async () => {
    const { view, cx } = await picker();
    view.picker.input.set_value("docs/plan.md");
    view.picker.input.emit("change", cx);
    view.picker.at = 99;
    view.picker.filter = "docs/plan.md";
    view.picker.choose(null, cx);
    await flush();
    expect(opened[0]?.[1]).toMatchObject({ props: { file: `${TOP}/docs/plan.md` } });
  });

  test("a typed path that doesn't exist says so", async () => {
    const { view, cx, rows } = await picker();
    view.picker.input.set_value("gone.md");
    view.picker.input.emit("change", cx);
    view.picker.choose(null, cx);
    await flush();
    expect(rows()).toContain("No file at gone.md");
    expect(closed).toEqual([]);
  });

  test("a right-click's terminal comes from props() when init gets only the overlay", async () => {
    await open({ overlay: "o3" }, { overlay: "o3", terminal: "t9", pane: "p9" });
    expect(readFrom).toEqual(["t9"]);
  });

  test("a right-click reads the terminal it was opened on", async () => {
    await picker({ overlay: "o2", terminal: "t9", pane: "p9" });
    expect(readFrom).toEqual(["t9"]);
  });

  test("with the viewer focused, it reads the tab's terminal", async () => {
    herdr.focused = () => ({ tab: "t1", pane: "p2", terminal: null, cwd: null });
    const { rows } = await picker();
    expect(rows()).toContain("NOTES.md");
    expect(readFrom).toEqual(["t7"]);
  });

  test("nothing on screen says so and still lists the repository", async () => {
    read = "no paths here";
    const { rows } = await picker();
    expect(rows()).toContain("No Markdown on this terminal's screen. Type a path.");
    expect(rows()).toContain("README.md");
  });
});

describe("Cmd-click on a Markdown path", () => {
  let ran: [string, unknown][];
  const source = { terminal: "t7", machine: null, cwd: DIR, pane: "p1", tab: "t1", space: "s1" };

  beforeEach(() => {
    ran = [];
    Object.assign(herdr, {
      panes: () => [{ pane: "p1", tab: "t1" }],
      focused: () => ({ tab: "t1", pane: "p1" }),
      run: (name: string, args?: unknown) => ran.push([name, args]),
      setShared: (key: string, value: unknown) => {
        sharedState[key] = value;
      },
    });
  });

  test("opens the file beside the clicked terminal", () => {
    expect(handleLink({ link: { kind: "file", raw: "NOTES.md", path: FILE }, source })).toBe("handled");
    expect(ran).toEqual([["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: FILE } }]]);
  });

  test("a path with a line opens the viewer at that line", () => {
    expect(handleLink({ link: { kind: "file", raw: "NOTES.md:40", path: FILE, line: 40 }, source })).toBe("handled");
    expect(ran).toEqual([["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: FILE, line: 40 } }]]);
  });

  test("a viewer already in the tab shows the file", () => {
    herdr.panes = () => [
      { pane: "p1", tab: "t1" },
      { pane: "p2", tab: "t1", mod: "markdown" },
    ];
    expect(handleLink({ link: { kind: "file", raw: "NOTES.md", path: FILE }, source })).toBe("handled");
    expect(ran).toEqual([["markdown.show", undefined]]);
    expect(sharedState["markdown.request"]).toMatchObject({ file: FILE, tab: "t1" });
  });

  test("a path Herdr couldn't resolve goes to the next handler", () => {
    expect(handleLink({ link: { kind: "file", raw: "vps:/w/NOTES.md", path: null }, source: { ...source, machine: "vps" } })).toBe("pass");
    expect(ran).toEqual([]);
  });

  test("a web address goes to the next handler", () => {
    expect(handleLink({ link: { kind: "url", raw: "https://x.dev/a.md", url: "https://x.dev/a.md" }, source })).toBe("pass");
    expect(ran).toEqual([]);
  });
});

describe("code blocks", () => {
  const PLAN = ["# Plan", "", "Run it:", "", "```ts", "const a = 1;", "const b = 2;", "```", "", "Then this."].join("\n");
  const states = (view: { blocks: { code?: unknown; state?: FakeEditor }[] }) => view.blocks.filter((block) => block.code).map((block) => block.state as FakeEditor);

  beforeEach(() => {
    files[FILE] = PLAN;
  });

  test("a fenced block is a read-only code view with its language, no line numbers and the theme's colors; the prose around stays text", async () => {
    const { view } = await open();
    const root = view.render();
    const [state] = states(view);
    expect(state.options).toMatchObject({ language: "js", value: "const a = 1;\nconst b = 2;", readonly: true, line_numbers: false, folding: false, soft_wrap: false, font_size: 13 });
    expect(Object.keys(state.options.syntax as object)).toEqual(expect.arrayContaining(["keyword", "string", "comment", "function", "type", "number", "constant"]));
    const card = byKey(root, "md-code-5");
    expect(texts(byKey(card, "md-code-5-head"))).toEqual(expect.arrayContaining(["ts", "Copy"]));
    expect(texts(byKey(card, "md-code-5-body"))).toEqual(["const a = 1;\nconst b = 2;"]);
    expect(texts(byKey(root, "md-blocks"))).toEqual(expect.arrayContaining(["# Plan\n\nRun it:\n", "\nThen this."]));
  });

  test("its height comes from its line count, since an editor doesn't size itself", async () => {
    const { view } = await open();
    expect(own(byKey(view.render(), "md-code-5-body"), "h")).toEqual([[2 * 21 + 16]]);
  });

  test("a code block gets its own space above it", async () => {
    const { view } = await open();
    const gaps = byKey(view.render(), "md-blocks").kids.map((child) => own(child, "pt"));
    expect(gaps).toEqual([[], [[12]], [[10]]]);
  });

  test("a code block in a list sits one level in for each level of its item, and copies without the item's indent", async () => {
    files[FILE] = ["- Install:", "", "  ```sh", "  bun install", "  ```", "  - Then:", "", "    ```sh", "    bun test", "    ```", "- Done"].join("\n");
    const { view, cx } = await open();
    const pads = byKey(view.render(), "md-blocks").kids.map((child) => own(child, "pl"));
    expect(pads).toEqual([[], [[44]], [[44]], [[64]], []]);
    click(byKey(view.render(), "md-code-8-copy"), cx);
    expect(cx.clipboard).toEqual(["bun test"]);
  });

  test("Copy puts the code without its fences on the clipboard and says Copied for a moment", async () => {
    const { view, cx } = await open();
    click(byKey(view.render(), "md-code-5-copy"), cx);
    expect(cx.clipboard).toEqual(["const a = 1;\nconst b = 2;"]);
    expect(texts(byKey(view.render(), "md-code-5-head"))).toContain("Copied");
    cx.afters.at(-1)?.(cx);
    expect(texts(byKey(view.render(), "md-code-5-head"))).toContain("Copy");
  });

  test("a second Copy keeps Copied until its own moment ends", async () => {
    const { view, cx } = await open();
    click(byKey(view.render(), "md-code-5-copy"), cx);
    click(byKey(view.render(), "md-code-5-copy"), cx);
    cx.afters[0]?.(cx);
    expect(texts(byKey(view.render(), "md-code-5-head"))).toContain("Copied");
  });

  test("an editor is made when the text arrives, kept while its code stays, and released when the code changes", async () => {
    const { view } = await open();
    const [first] = states(view);
    files[FILE] = PLAN.replace("Then this.", "Then that.");
    watches.at(-1)?.resolve([FILE]);
    await flush();
    expect(states(view)).toEqual([first]);
    expect(first.released).toBe(false);
    files[FILE] = PLAN.replace("const b = 2;", "const b = 3;");
    watches.at(-1)?.resolve([FILE]);
    await flush();
    expect(first.released).toBe(true);
    expect(states(view)[0].value()).toBe("const a = 1;\nconst b = 3;");
  });

  test("two blocks with the same code get an editor each", async () => {
    files[FILE] = "```sh\nls\n```\n\n```sh\nls\n```";
    const { view } = await open();
    const [one, two] = states(view);
    expect(one).not.toBe(two);
  });

  test("another file and closing the pane release the editors", async () => {
    files[`${DIR}/PLAN.md`] = "```sh\nls\n```";
    const { view, cx } = await open();
    const [first] = states(view);
    view.follow("PLAN.md", cx);
    await flush();
    expect(first.released).toBe(true);
    const [second] = states(view);
    view.close();
    expect(second.released).toBe(true);
  });

  test("a line inside a code block marks its card", async () => {
    const { view } = await open({ file: FILE, line: 6 });
    const card = byKey(view.render(), "md-code-5");
    expect(card.calls).toContainEqual(["border_color", ["#505050"]]);
    expect(calls(byKey(card, "md-code-5-head"), "bg")).toEqual(["#505050"]);
  });
});

describe("Formatted and Source", () => {
  const TEXT = "---\ntitle: Plan\n---\n# Plan\n\n```sh\nls\n```";
  const source = (view: { source: FakeEditor | null }) => view.source as FakeEditor;

  beforeEach(() => {
    files[FILE] = TEXT;
  });

  test("the header switches between Formatted, chosen at first, and Source", async () => {
    const { view } = await open();
    const head = byKey(view.render(), "md-head");
    expect(texts(byKey(head, "md-mode"))).toEqual(["Formatted", "Source"]);
    expect(byKey(head, "md-mode-formatted").calls).toContainEqual(["font_medium", []]);
    expect(byKey(head, "md-mode-source").calls).not.toContainEqual(["font_medium", []]);
  });

  test("Source shows the whole file, front matter too, in a Markdown editor you can type in", async () => {
    const { view, cx } = await open();
    click(byKey(view.render(), "md-mode-source"), cx);
    const root = view.render();
    expect(source(view).options).toMatchObject({ language: "markdown", value: TEXT, soft_wrap: true });
    expect(source(view).options.readonly).toBeUndefined();
    expect(Object.keys(source(view).options.syntax as object)).toEqual(expect.arrayContaining(["heading", "strong", "code", "quote", "list", "link"]));
    expect(texts(byKey(root, "md-source"))).toEqual([TEXT]);
    expect(() => byKey(root, "md-blocks")).toThrow();
  });

  test("Formatted again releases the source editor and draws the blocks", async () => {
    const { view, cx } = await open();
    click(byKey(view.render(), "md-mode-source"), cx);
    const editor = source(view);
    click(byKey(view.render(), "md-mode-formatted"), cx);
    expect(editor.released).toBe(true);
    expect(view.source).toBeNull();
    expect(byKey(view.render(), "md-blocks")).toBeDefined();
  });

  test("a change on disk shows in Source", async () => {
    const { view, cx } = await open();
    click(byKey(view.render(), "md-mode-source"), cx);
    const editor = source(view);
    files[FILE] = "# Changed";
    watches.at(-1)?.resolve([FILE]);
    await flush();
    expect(source(view)).toBe(editor);
    expect(editor.value()).toBe("# Changed");
  });

  test("Source stays on for the next file, with an editor of its own", async () => {
    files[`${DIR}/PLAN.md`] = "# Other";
    const { view, cx } = await open();
    click(byKey(view.render(), "md-mode-source"), cx);
    const editor = source(view);
    sharedState["markdown.request"] = { file: `${DIR}/PLAN.md`, tab: "t1", at: "20" };
    commands.shift()?.("show");
    await flush();
    expect(editor.released).toBe(true);
    expect(view.mode).toBe("source");
    expect(source(view).value()).toBe("# Other");
  });

  test("a request for a line goes back to Formatted to show it", async () => {
    const { view, cx } = await open();
    click(byKey(view.render(), "md-mode-source"), cx);
    sharedState["markdown.request"] = { file: FILE, line: 4, tab: "t1", at: "21" };
    commands.shift()?.("show");
    await flush();
    expect(view.mode).toBe("formatted");
    expect(view.source).toBeNull();
  });

  test("a gone file shows its note in Source too", async () => {
    const { view, cx } = await open();
    click(byKey(view.render(), "md-mode-source"), cx);
    delete files[FILE];
    watches.at(-1)?.resolve([FILE]);
    await flush();
    expect(texts(view.render())).toContain("NOTES.md is gone");
    expect(view.source).toBeNull();
  });
});

const BODY = "# Plan\n\nBody";
const DRAFT = "# Plan\n\nEdited";

let writes: [string, string, string | null][];
let failWrite: string | null;

function fakeWrites() {
  writes = [];
  failWrite = null;
  herdr.writeTextFile = (async (path: string, text: string, expected: string | null) => {
    writes.push([path, text, expected]);
    if (failWrite) throw new Error(failWrite);
    const now = path in files ? files[path] : null;
    if (now !== expected) throw new Error("The file changed since it was read");
    files[path] = text;
    return null;
  }) as never;
}

type Viewer = Awaited<ReturnType<typeof open>>["view"];
const sourceOf = (view: Viewer) => view.source as FakeEditor;
const toSource = (view: Viewer, cx: unknown) => click(byKey(view.render(), "md-mode-source"), cx);
const toFormatted = (view: Viewer, cx: unknown) => click(byKey(view.render(), "md-mode-formatted"), cx);
const type = (view: Viewer, text: string, cx: unknown) => {
  sourceOf(view).set_value(text);
  sourceOf(view).emit("change", cx);
};
const disabled = (node: Node) => own(node, "opacity").length > 0;
async function onDisk(text: string | null) {
  if (text == null) delete files[FILE];
  else files[FILE] = text;
  watches.filter((watch) => watch.dir === DIR).at(-1)?.resolve([FILE]);
  await flush();
}

describe("editing the source", () => {
  beforeEach(() => {
    files[FILE] = BODY;
    fakeWrites();
  });

  test("Save shows in Source, turns on once you type, and writes over the text it read", async () => {
    const { view, cx } = await open();
    expect(() => byKey(view.render(), "md-save")).toThrow();
    toSource(view, cx);
    expect(disabled(byKey(view.render(), "md-save"))).toBe(true);
    type(view, DRAFT, cx);
    expect(disabled(byKey(view.render(), "md-save"))).toBe(false);
    click(byKey(view.render(), "md-save"), cx);
    await flush();
    expect(writes).toEqual([[FILE, DRAFT, BODY]]);
    expect(files[FILE]).toBe(DRAFT);
    expect(disabled(byKey(view.render(), "md-save"))).toBe(true);
  });

  test("cmd-s saves", async () => {
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    commands.shift()?.("save");
    await flush();
    expect(writes).toEqual([[FILE, DRAFT, BODY]]);
  });

  test("a second save while one is writing writes nothing more", async () => {
    let finish = () => {};
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    herdr.writeTextFile = ((path: string, text: string, expected: string | null) => {
      writes.push([path, text, expected]);
      return new Promise((resolve) => (finish = () => resolve(null)));
    }) as never;
    view.saveNow(cx);
    view.saveNow(cx);
    await flush();
    finish();
    await flush();
    expect(writes).toHaveLength(1);
  });

  test("a file with Windows line endings keeps them", async () => {
    files[FILE] = "# Plan\r\n\r\nBody";
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, "# Plan\n\nBody", cx);
    expect(disabled(byKey(view.render(), "md-save"))).toBe(true);
    type(view, DRAFT, cx);
    click(byKey(view.render(), "md-save"), cx);
    await flush();
    expect(writes).toEqual([[FILE, "# Plan\r\n\r\nEdited", "# Plan\r\n\r\nBody"]]);
  });

  test("a change on disk while you edit keeps your text and asks, writing nothing", async () => {
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    await onDisk("# Plan\n\nAgent wrote");
    const bar = byKey(view.render(), "md-conflict");
    expect(texts(bar)).toEqual(expect.arrayContaining(["The file changed on disk while you edited it.", "Keep mine", "Take the file's"]));
    expect(sourceOf(view).value()).toBe(DRAFT);
    expect(disabled(byKey(view.render(), "md-save"))).toBe(true);
    expect(writes).toEqual([]);
  });

  test("Keep mine writes your text over the one on disk", async () => {
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    await onDisk("# Plan\n\nAgent wrote");
    click(byKey(view.render(), "md-keep-mine"), cx);
    await flush();
    expect(writes).toEqual([[FILE, DRAFT, "# Plan\n\nAgent wrote"]]);
    expect(files[FILE]).toBe(DRAFT);
    expect(() => byKey(view.render(), "md-conflict")).toThrow();
  });

  test("Take the file's drops your text for the one on disk", async () => {
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    await onDisk("# Plan\n\nAgent wrote");
    click(byKey(view.render(), "md-take-file"), cx);
    expect(sourceOf(view).value()).toBe("# Plan\n\nAgent wrote");
    expect(writes).toEqual([]);
    expect(() => byKey(view.render(), "md-conflict")).toThrow();
    expect(disabled(byKey(view.render(), "md-save"))).toBe(true);
  });

  test("a file deleted while you edit says so, and Keep mine writes it again", async () => {
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    await onDisk(null);
    expect(texts(byKey(view.render(), "md-conflict"))).toContain("The file was deleted while you edited it.");
    click(byKey(view.render(), "md-keep-mine"), cx);
    await flush();
    expect(writes).toEqual([[FILE, DRAFT, null]]);
    expect(files[FILE]).toBe(DRAFT);
  });

  test("the file reaching your text on disk is no conflict", async () => {
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    await onDisk(DRAFT);
    expect(() => byKey(view.render(), "md-conflict")).toThrow();
    expect(disabled(byKey(view.render(), "md-save"))).toBe(true);
  });

  test("a save that finds the file changed asks, and one that fails says why", async () => {
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    files[FILE] = "# Plan\n\nAgent wrote";
    click(byKey(view.render(), "md-save"), cx);
    await flush();
    expect(byKey(view.render(), "md-conflict")).toBeDefined();
    click(byKey(view.render(), "md-take-file"), cx);
    type(view, DRAFT, cx);
    failWrite = "Permission denied";
    click(byKey(view.render(), "md-save"), cx);
    await flush();
    expect(texts(byKey(view.render(), "md-save-error"))).toContain("Could not save NOTES.md: Permission denied");
  });

  test("Formatted shows your unsaved text, and Source gets it back", async () => {
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    const editor = sourceOf(view);
    toFormatted(view, cx);
    expect(editor.released).toBe(false);
    expect(texts(byKey(view.render(), "md-blocks"))).toContain(DRAFT);
    expect(disabled(byKey(view.render(), "md-save"))).toBe(false);
    toSource(view, cx);
    expect(sourceOf(view)).toBe(editor);
  });

  test("going to another file saves first, and a conflict keeps the pane on yours", async () => {
    files[`${DIR}/PLAN.md`] = "# Other";
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    files[FILE] = "# Plan\n\nAgent wrote";
    view.follow("PLAN.md", cx);
    await flush();
    expect(view.file).toBe(FILE);
    expect(byKey(view.render(), "md-conflict")).toBeDefined();
    click(byKey(view.render(), "md-keep-mine"), cx);
    await flush();
    view.follow("PLAN.md", cx);
    await flush();
    expect(view.file).toBe(`${DIR}/PLAN.md`);
    expect(files[FILE]).toBe(DRAFT);
  });

  test("a request for another file saves your text before showing it", async () => {
    files[`${DIR}/PLAN.md`] = "# Other";
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    sharedState["markdown.request"] = { file: `${DIR}/PLAN.md`, tab: "t1", at: "30" };
    commands.shift()?.("show");
    await flush();
    expect(writes).toEqual([[FILE, DRAFT, BODY]]);
    expect(view.file).toBe(`${DIR}/PLAN.md`);
  });

  test("closing the pane saves your text", async () => {
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    await view.close();
    expect(writes).toEqual([[FILE, DRAFT, BODY]]);
  });
});

describe("a review waiting on the file", () => {
  let appDir: string;
  let reviews: string;
  const marker = (id: string, file = FILE) => {
    mkdirSync(reviews, { recursive: true });
    writeFileSync(join(reviews, `${id}.json`), JSON.stringify({ file, pid: Number(id), at: 1 }));
  };
  const reviewWatch = () => watches.filter((watch) => watch.dir === reviews).at(-1);

  beforeEach(() => {
    appDir = tempDir();
    reviews = join(appDir, "data/markdown/reviews");
    files[FILE] = BODY;
    fakeWrites();
    const inFiles = herdr.writeTextFile;
    herdr.appHome = (() => appDir) as never;
    herdr.readTextFile = (async (path: string) => {
      reads.push(path);
      if (path.startsWith(appDir)) return existsSync(path) ? readFileSync(path, "utf8") : null;
      return path in files ? files[path] : null;
    }) as never;
    herdr.writeTextFile = (async (path: string, text: string, expected: string | null) => {
      if (!path.startsWith(appDir)) return inFiles(path as never, text as never, expected as never);
      writes.push([path, text, expected]);
      if (expected === null && existsSync(path)) throw new Error("The file exists");
      writeFileSync(path, text);
      return null;
    }) as never;
  });

  afterEach(removeTempDirs);

  test("Done shows while a review waits on the shown file, and not for another one", async () => {
    marker("4242", `${DIR}/OTHER.md`);
    const { view } = await open();
    expect(() => byKey(view.render(), "md-done")).toThrow();
    marker("4343");
    reviewWatch()?.resolve([join(reviews, "4343.json")]);
    await flush();
    expect(texts(byKey(view.render(), "md-done"))).toContain("Done");
  });

  test("Done tells the waiting script, once, and goes when the script is through", async () => {
    marker("4242");
    const { view, cx } = await open();
    click(byKey(view.render(), "md-done"), cx);
    await flush();
    expect(JSON.parse(readFileSync(join(reviews, "4242.done"), "utf8"))).toHaveProperty("at");
    expect(() => byKey(view.render(), "md-done")).toThrow();
    rmSync(join(reviews, "4242.json"));
    rmSync(join(reviews, "4242.done"));
    reviewWatch()?.resolve([reviews]);
    await flush();
    expect(view.reviews).toEqual([]);
    expect(view.sent.size).toBe(0);
  });

  test("Done saves your text first", async () => {
    marker("4242");
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    click(byKey(view.render(), "md-done"), cx);
    await flush();
    expect(writes.map(([path]) => path)).toEqual([FILE, join(reviews, "4242.done")]);
    expect(files[FILE]).toBe(DRAFT);
  });

  test("Done with a text that can't be saved tells nobody", async () => {
    marker("4242");
    const { view, cx } = await open();
    toSource(view, cx);
    type(view, DRAFT, cx);
    files[FILE] = "# Plan\n\nAgent wrote";
    click(byKey(view.render(), "md-done"), cx);
    await flush();
    expect(existsSync(join(reviews, "4242.done"))).toBe(false);
    expect(byKey(view.render(), "md-conflict")).toBeDefined();
    expect(byKey(view.render(), "md-done")).toBeDefined();
  });

  test("a check starts no review watch", async () => {
    herdr.checking = (() => true) as never;
    await open();
    expect(existsSync(reviews)).toBe(false);
    expect(watches.map((watch) => watch.dir)).toEqual([DIR]);
  });
});

describe("a file on another machine", () => {
  const REMOTE = "/home/me/app/NOTES.md";
  let asked: [string, unknown][];

  beforeEach(() => {
    asked = [];
    files[REMOTE] = "# Remote notes\n\nThere";
    files["/home/me/app/PLAN.md"] = "# Remote plan";
    herdr.readTextFile = ((path: string, options?: unknown) => {
      asked.push([path, options]);
      return Promise.resolve(path in files ? files[path] : null);
    }) as never;
  });

  afterEach(() => {
    delete herdr.window;
  });

  test("it is read on that machine, with the machine before its folder, and nothing is watched here", async () => {
    const { view } = await open({ file: REMOTE, on: "vps" });
    expect(asked).toEqual([[REMOTE, { on: "vps" }]]);
    const shown = texts(view.render());
    expect(shown).toContain("# Remote notes\n\nThere");
    expect(shown).toContain("vps:/home/me/app");
    expect(watches.map((watch) => watch.dir)).toEqual([]);
  });

  test("it is read again every 10 seconds while the window is active", async () => {
    const { view, cx } = await open({ file: REMOTE, on: "vps" });
    files[REMOTE] = "# Changed there";
    herdr.window = (() => ({ active: false })) as never;
    for (const tick of cx.ticks) tick(cx);
    await flush();
    expect(asked).toHaveLength(1);
    herdr.window = (() => ({ active: true })) as never;
    for (const tick of cx.ticks) tick(cx);
    await flush();
    expect(texts(view.render())).toContain("# Changed there");
  });

  test("a local file is never polled, and is read without a machine", async () => {
    const { cx } = await open();
    for (const tick of cx.ticks) tick(cx);
    await flush();
    expect(asked).toEqual([[FILE, undefined]]);
  });

  test("it can't be edited, saved or opened in an app here", async () => {
    const { view, cx } = await open({ file: REMOTE, on: "vps" });
    expect(find(view.render(), (item) => item.key === "md-editor")).toBeNull();
    click(byKey(view.render(), "md-mode-source"), cx);
    expect((view.source as FakeEditor).options).toMatchObject({ readonly: true, value: "# Remote notes\n\nThere" });
    expect(find(view.render(), (item) => item.key === "md-save")).toBeNull();
  });

  test("a link to another Markdown file reads it on the same machine, and Back returns there", async () => {
    files[REMOTE] = "# Remote notes\n\n[plan](PLAN.md)";
    const { view, cx } = await open({ file: REMOTE, on: "vps" });
    linkHandler(view)("PLAN.md", cx);
    await flush();
    expect(asked.at(-1)).toEqual(["/home/me/app/PLAN.md", { on: "vps" }]);
    expect(view.history).toEqual([{ file: REMOTE, on: "vps" }]);
    click(byKey(view.render(), "md-back"), cx);
    await flush();
    expect(asked.at(-1)).toEqual([REMOTE, { on: "vps" }]);
    expect(view.on).toBe("vps");
  });

  test("the same path asked on another machine opens there, and Back comes home", async () => {
    const { view, cx } = await open();
    sharedState["markdown.request"] = { file: FILE, on: "vps", tab: "t1", at: "r1" };
    commands.shift()?.("show");
    await flush();
    expect(asked.at(-1)).toEqual([FILE, { on: "vps" }]);
    expect(view.history).toEqual([FILE]);
    click(byKey(view.render(), "md-back"), cx);
    await flush();
    expect(asked.at(-1)).toEqual([FILE, undefined]);
    expect(view.on).toBeNull();
  });
});
