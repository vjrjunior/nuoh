import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { byKey, click, find, flush, herdr, makeCx, type Node, own, texts } from "./app-mocks";
import { READ_LOG } from "../lib/check-log.js";
import { removeTempDirs, tempDir } from "./helpers";

const { default: Changes } = await import("../mods/changes/main.js");
const { rowAt } = await import("../mods/changes/diff-view.js");

const numbered = (change: Record<number, string> = {}) => `${Array.from({ length: 40 }, (_, i) => change[i + 1] ?? `line ${i + 1}`).join("\n")}\n`;

let dir: string;
let shared: Record<string, any>;
let ran: [string, unknown][];
let notices: Record<string, string>[];
let cwd: string | null;
let commands: ((name: string) => void)[];
let did: [string, any][];
let listed: Record<string, unknown>[];
let fails: string | null;
let working: Record<string, any>[];
let sent: string[][];
let overlays: Record<string, any>[];
let app: string;
let opened: string[];
let logsRead: string[];

const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
const write = (path: string, text: string) => writeFileSync(join(dir, path), text);

let start: string;

beforeAll(() => {
  start = dir = mkdtempSync(join(tmpdir(), "nuoh-changes-start-"));
  git("init", "-q", "-b", "main");
  git("config", "user.name", "t");
  git("config", "user.email", "t@t");
  write("a.ts", numbered());
  write("b.ts", "one\n");
  git("add", "-A");
  git("commit", "-qm", "one");
});

afterAll(() => rmSync(start, { recursive: true, force: true }));

beforeEach(() => {
  dir = realpathSync(tempDir());
  cpSync(start, dir, { recursive: true });
  write("a.ts", numbered({ 5: "five", 30: "thirty" }));
  write("b.ts", "two\n");
  shared = {};
  ran = [];
  notices = [];
  cwd = dir;
  commands = [];
  did = [];
  fails = null;
  working = [{ address: "t7", pane: "p1", tab: "t1", seq: 1, status: "idle", title: "Fix the list", program: { name: "Claude" } }];
  sent = [];
  overlays = [];
  opened = [];
  logsRead = [];
  app = tempDir();
  listed = [{ pane: "p1", tab: "t1", terminal: "t7", cwd }];
  (globalThis as any).localStorage = { items: {} as Record<string, string>, getItem(key: string) { return this.items[key] ?? null; }, setItem(key: string, value: string) { this.items[key] = value; } };
  Object.assign(herdr, {
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? `t.${prop}` : undefined) }),
    settings: () => ({ zoom: 1, font_size: 10, font_family: "Mono" }),
    checking: () => false,
    props: () => null,
    home: () => "/Users/me",
    window: () => ({ active: true }),
    focused: () => ({ tab: "t1", pane: "p1", cwd }),
    panes: () => listed.map((pane) => (pane.pane === "p1" ? { ...pane, cwd } : pane)),
    spaces: () => [{ id: "s1", active: true, machine: null, folder: cwd, tabs: listed.map((pane) => ({ id: pane.tab })) }],
    nextCommand: () => new Promise((resolve) => commands.push(resolve)),
    exec: async (command: string, args: string[], options: { cwd?: string } = {}) => {
      if (command === "hc") {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      }
      if (command === "open") {
        opened.push(args[0] as string);
        return { code: 0, stdout: "", stderr: "" };
      }
      if (command === "sh" && args[1] === READ_LOG) {
        logsRead.push(args[3] as string);
        return { code: 0, stdout: "step Run bun test\n----- log -----\n2026-12-28T03:35:24.01Z boom\n2026-12-28T03:35:24.02Z ##[error]Process completed with exit code 1.\n", stderr: "" };
      }
      if (command === "herdr-app") {
        did.push([args[1], JSON.parse(args[2])]);
        if (fails) return { code: 1, stdout: JSON.stringify({ error: fails }), stderr: "" };
        listed.push({ pane: "p9", tab: "t9", mod: "changes", terminal: null });
        return { code: 0, stdout: '{"space":"s1","tab":"t9","pane":"p9"}', stderr: "" };
      }
      const result = spawnSync(command, args, { cwd: options.cwd ?? dir, encoding: "utf8" });
      return { code: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
    },
    readTextFile: async (path: string) => readFileSync(path, "utf8"),
    watchFolder: () => Object.assign(new Promise(() => {}), { cancel() {} }),
    agents: () => working,
    appHome: () => app,
    openOverlay: (overlay: Record<string, any>) => overlays.push(overlay),
    closeOverlay: () => undefined,
    writeTextFile: async (path: string, text: string) => writeFileSync(path, text),
    run: (name: string, args?: unknown) => ran.push([name, args]),
    notify: (notice: Record<string, string>) => notices.push(notice),
    shared: (key: string) => shared[key],
    setShared: (key: string, value: unknown) => {
      shared[key] = value;
    },
  });
});

afterEach(removeTempDirs);

async function open(given: Record<string, unknown> = {}, width = 1000) {
  const cx = makeCx();
  const view = new Changes() as Record<string, any>;
  view.init(given, cx);
  const draw = () => view.render(cx) as Node;
  const sized = (node: Node, size: { width: number; height: number }) => (own(node, "on_size_change")[0] as any)[0](size, cx);
  const settle = async () => {
    for (let quiet = 0, tries = 0; quiet < 3 && tries < 400; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      quiet = view.loading || view.busy || view.sending || view.again || (view.repo && !view.loaded) || (view.current && !view.shownDiff) ? 0 : quiet + 1;
    }
  };
  sized(draw(), { width, height: 800 });
  await settle();
  draw();
  const area = () => {
    const node = byKey(draw(), "changes-diff-area");
    sized(node, { width: 500, height: 400 });
    return byKey(draw(), "changes-diff-area");
  };
  const rows = () => {
    area();
    return byKey(draw(), "changes-diff").rowsIn?.() ?? [];
  };
  const press = async (index: number, x = 60, to = index) => {
    const node = area();
    const at = (row: number) => ({ local_position: { x, y: view.diff.tops[row] + 2 - view.diff.scroll.y } });
    node.handlers["down:left"][0](at(index), cx);
    node.handlers["up:left"][0](at(to), cx);
    await settle();
  };
  const heads = () => view.diff.rows.flatMap((row: any, index: number) => (row.kind === "hunk" ? [index] : []));
  const press_ = async (key: string) => {
    click(byKey(draw(), key), cx);
    await settle();
  };
  const key = async (name: string, modifiers = {}) => {
    (own(byKey(draw(), "changes"), "on_key_down")[0] as any)[0]({ key: name, modifiers }, cx);
    await settle();
  };
  return { view, cx, draw, settle, rows, press, heads, tap: press_, key, sized };
}

const names = (view: any) => view.files.map((file: any) => `${file.group}:${file.path}`);

describe("the Changes panel", () => {
  test("follows the focused pane's repository and shows the first file's diff", async () => {
    const { view, draw, rows } = await open();
    expect(names(view)).toEqual(["work:a.ts", "work:b.ts"]);
    const text = texts(draw());
    expect(text).toEqual(expect.arrayContaining(["Changes", "2 files", "CHANGES", "+3", "−3", "0 of 2 viewed", "Commit all"]));
    const drawn = rows().map((row) => texts(row).join(" "));
    expect(drawn[0]).toBe("1 unchanged line");
    expect(drawn[1]).toContain("Line 2");
    expect(drawn[1]).toContain("Stage hunk");
    expect(drawn).toEqual(expect.arrayContaining(["5  − line  5", " 5 + five", "18 unchanged lines"]));
  });

  test("stages one hunk by its button, and only that one", async () => {
    const { view, press, heads, draw } = await open();
    await press(heads()[1], 60);
    expect(git("diff", "--cached")).toBe("");
    expect(view.diff.hunk).toBe(1);
    await press(heads()[1], 450);
    expect(git("diff", "--cached")).toContain("+thirty");
    expect(git("diff", "--cached")).not.toContain("+five");
    expect(names(view)).toEqual(["staged:a.ts", "work:a.ts", "work:b.ts"]);
    expect(texts(draw())).toContain("Commit staged");
  });

  test("a press that ends on another row does nothing", async () => {
    const { press, heads } = await open();
    await press(heads()[0], 450, heads()[1]);
    expect(git("diff", "--cached")).toBe("");
  });

  test("a hunk that changed since it was read is refused, says so and is read again", async () => {
    const { view, press, heads, rows } = await open();
    rows();
    write("a.ts", numbered({ 5: "five", 30: "thirty" }));
    git("add", "a.ts");
    await press(heads()[0], 450);
    expect(notices[0]?.title).toBe("Couldn't stage the hunk");
    expect(names(view)).toEqual(["staged:a.ts", "work:b.ts"]);
    expect(view.busy).toBe(false);
  });

  test("a file goes in and out of the staged ones by its button", async () => {
    const { view, tap } = await open();
    await tap("changes-stage-work:b.ts");
    expect(names(view)).toEqual(["staged:b.ts", "work:a.ts"]);
    await tap("changes-stage-staged:b.ts");
    expect(names(view)).toEqual(["work:a.ts", "work:b.ts"]);
  });

  test("marking a file viewed goes to the next, and the mark leaves when the file changes", async () => {
    const { view, cx, tap, draw, settle } = await open();
    await tap("changes-viewed");
    expect(view.current).toBe("work:b.ts");
    expect(texts(draw())).toContain("1 of 2 viewed");
    write("a.ts", numbered({ 5: "other" }));
    view.load(cx);
    await settle();
    expect(texts(draw())).toContain("0 of 2 viewed");
  });

  test("a gap opens with the lines git left out", async () => {
    const { view, press, rows } = await open();
    rows();
    const gap = view.diff.rows.findIndex((row: any) => row.kind === "gap" && row.count === 18);
    await press(gap);
    const drawn = rows().map((row) => texts(row).join(" "));
    expect(drawn).toEqual(expect.arrayContaining(["9 9   line  9", "26 26   line  26"]));
    expect(drawn).not.toContain("18 unchanged lines");
  });

  test("commits what is staged, then everything, and empties the message", async () => {
    const { view, cx, tap, settle } = await open();
    await tap("changes-stage-work:b.ts");
    view.message.set_value("Only b");
    view.message.emit("submit", cx);
    await settle();
    expect(git("show", "--name-only", "--format=%s", "HEAD").trim().split("\n")).toEqual(["Only b", "", "b.ts"]);
    expect(view.message.value()).toBe("");
    view.message.set_value("The rest");
    await tap("changes-commit-button");
    expect(git("status", "--porcelain")).toBe("");
    expect(texts(view.render(cx))).toContain("No uncommitted changes");
  });

  test("a commit that fails keeps the message and says why", async () => {
    const { view, cx, settle, draw } = await open();
    write(".git/hooks/pre-commit", "#!/bin/sh\necho 'tests failed' >&2\nexit 1\n");
    execFileSync("chmod", ["+x", join(dir, ".git/hooks/pre-commit")]);
    view.message.set_value("Try");
    view.message.emit("submit", cx);
    await settle();
    expect(view.message.value()).toBe("Try");
    expect(texts(byKey(draw(), "changes-problem"))).toContain("tests failed");
  });

  test("Branch is off with nothing ahead, and shows commits and uncommitted work without staging", async () => {
    const first = await open();
    await first.tap("changes-branch");
    expect(first.view.mode).toBe("uncommitted");
    git("switch", "-qc", "feat");
    git("commit", "-qam", "two");
    write("late.ts", "x\n");
    const { view, tap, draw, rows } = await open();
    expect(names(view)).toEqual(["work:late.ts"]);
    await tap("changes-branch");
    expect(names(view)).toEqual(["branch:a.ts", "branch:b.ts", "branch:late.ts"]);
    expect(texts(draw())).toContain("CHANGES SINCE MAIN");
    expect(rows().flatMap(texts)).not.toContain("Stage hunk");
    expect(find(draw(), (node) => node.key === "changes-commit")).toBeNull();
    expect(find(draw(), (node) => String(node.key).startsWith("changes-stage"))).toBeNull();
  });

  test("a reload that finds the same diff leaves it where it is", async () => {
    const { view, cx, settle } = await open();
    const { patch } = view.diff;
    write("b.ts", "three\n");
    view.load(cx);
    await settle();
    expect(view.diff.patch).toBe(patch);
  });

  test("a file that goes away gives its place to the next, and a folder outside a repository says so", async () => {
    const { view, cx, settle, draw } = await open();
    git("checkout", "a.ts");
    view.load(cx);
    await settle();
    expect(view.current).toBe("work:b.ts");
    rmSync(join(dir, ".git"), { recursive: true });
    view.load(cx);
    await settle();
    expect(texts(draw())).toContain("Not a git repository");
    cwd = null;
    draw();
    expect(texts(draw())).toContain("No folder to look in");
  });

  test("rows past a frame's time for colors show plain, then get their colors", async () => {
    const { view, cx, rows } = await open();
    rows();
    const real = Date.now;
    let clock = 0;
    Date.now = () => (clock += 5);
    try {
      view.diff.looks.clear();
      const drawn = view.diff.drawRows({ start: 0, end: view.diff.rows.length }, null, herdr.theme(), cx);
      expect(drawn).toHaveLength(view.diff.rows.length);
      expect(view.diff.looks.size).toBeLessThan(5);
      for (let i = 0; i < 80; i++) await Promise.resolve();
    } finally {
      Date.now = real;
    }
    expect(view.diff.looks.size).toBe(view.diff.rows.filter((row: any) => row.kind === "line").length);
  });

  test("a check draws it without reading anything", () => {
    Object.assign(herdr, { checking: () => true, props: () => null, focused: () => null, panes: () => [], spaces: () => [], settings: () => ({}) });
    const cx = makeCx();
    const view = new Changes() as Record<string, any>;
    view.init(null, cx);
    expect(find(view.render(cx), (node) => node.key === "changes")).not.toBeNull();
    expect([cx.spawned, cx.ticks.length]).toEqual([0, 0]);
  });
});

describe("the Review tab", () => {
  const review = () => ({ role: "review", root: dir, on: null });

  test("the panel's button opens it once for a repository, then goes to it", async () => {
    const { tap } = await open();
    await tap("changes-review");
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(did).toEqual([["tab.new", { name: "Review", mod: "changes", props: { role: "review", root: dir, on: null }, space: "s1" }]]);
    expect(ran).toEqual([["pane.rename", { pane: "p9", name: "Review" }]]);
    expect(Object.values(shared["changes.tabs"])).toEqual([{ tab: "t9", from: "t1" }]);
    await tap("changes-review");
    expect(did).toHaveLength(1);
    expect(ran.at(-1)).toEqual(["tab.select", { id: "t9" }]);
    listed.pop();
    await tap("changes-review");
    expect(did).toHaveLength(2);
  });

  test("the worker draws nothing and opens the focused repository's on its command", async () => {
    const cx = makeCx();
    const worker = new Changes() as Record<string, any>;
    worker.init({ role: "worker" }, cx);
    expect(texts(worker.render(cx))).toEqual([]);
    const ask = async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      commands.shift()?.("review");
      await new Promise((resolve) => setTimeout(resolve, 150));
    };
    await ask();
    expect(did.map(([name]) => name)).toEqual(["tab.new"]);
    fails = "no window";
    listed = [listed[0]];
    await ask();
    expect(notices.at(-1)).toMatchObject({ title: "Couldn't open the review", body: "no window" });
    cwd = tempDir();
    await ask();
    expect(notices.at(-1)?.title).toBe("Nothing to review here");
    await worker.close();
  });

  test("stays on its repository, with the files at the left and the lines side by side", async () => {
    cwd = "/elsewhere";
    const { view, draw, tap } = await open(review());
    expect(view.root).toBe(dir);
    expect(view.diff.split).toBe(true);
    expect(view.diff.rows.find((row: any) => row.kind === "pair" && row.left?.mark === "-")).toMatchObject({ left: { text: "line 5" }, right: { text: "five" } });
    expect(find(draw(), (node) => node.key === "changes-head")).toBeNull();
    await tap("changes-list-toggle");
    expect(find(draw(), (node) => node.key === "changes-list")).toBeNull();
  });

  test("shows one column when it is narrow, without forgetting the choice", async () => {
    const { view, cx, draw, sized, tap } = await open(review(), 700);
    expect(view.diff.split).toBe(false);
    sized(draw(), { width: 1000, height: 800 });
    expect(view.diff.split).toBe(true);
    await tap("changes-unified");
    expect(view.diff.split).toBe(false);
    expect((await open(review())).view.diff.split).toBe(false);
    expect(cx.notified).toBeGreaterThan(0);
  });

  test("the keys change file and hunk, mark, stage and switch the look", async () => {
    const { view, key } = await open(review());
    await key("n");
    expect([view.diff.hunk, view.diff.scroll.shown.at(-1)]).toEqual([1, [view.diff.rows.findIndex((row: any) => row.kind === "hunk" && row.hunk === 1), "top"]]);
    await key("p");
    expect(view.diff.hunk).toBe(0);
    await key("n");
    await key("s");
    expect(git("diff", "--cached")).toContain("+thirty");
    expect(git("diff", "--cached")).not.toContain("+five");
    await key("j");
    expect(view.current).toBe("work:b.ts");
    await key("k", { platform: true });
    expect(view.current).toBe("work:b.ts");
    await key("k");
    expect(view.current).toBe("work:a.ts");
    await key("v");
    expect(view.current).toBe("work:b.ts");
    await key("u");
    expect(view.diff.split).toBe(false);
  });

  test("while typing the letters go to the message, and Escape gives the keys back", async () => {
    const { view, cx, key } = await open(review());
    view.message.emit("focus", cx);
    await key("j");
    expect(view.current).toBe("work:a.ts");
    const before = cx.focused;
    await key("escape");
    expect(cx.focused).toBe(before + 1);
  });
});

describe("notes", () => {
  const store = () => (Object.values(shared["changes.review"] ?? {})[0] as any)?.notes ?? [];
  const rowOf = (view: any, text: string) => view.diff.rows.findIndex((row: any) => [row.line, row.right, row.left].some((line) => line?.text === text));
  const noteOn = async (panel: any, text: string, line: string) => {
    panel.rows();
    await panel.press(rowOf(panel.view, line));
    panel.view.area.set_value(text);
    panel.view.area.emit("submit", panel.cx);
    panel.view.area.handlers.submit({ secondary: true }, panel.cx);
    await panel.settle();
  };

  test("a click on a line opens the box, Cmd-Enter saves, and the card sits under the line", async () => {
    const panel = await open();
    panel.rows();
    await panel.press(rowOf(panel.view, "thirty"));
    expect(texts(byKey(panel.draw(), "changes-composer"))).toContain("Line 30");
    panel.view.area.set_value("Why thirty?");
    panel.view.area.emit("submit", panel.cx);
    expect(store()).toEqual([]);
    panel.view.area.handlers.submit({ secondary: true }, panel.cx);
    await panel.settle();
    expect(store()).toMatchObject([{ path: "a.ts", side: "new", from: 30, code: ["thirty"], text: "Why thirty?", sent: false }]);
    expect(find(panel.draw(), (node) => node.key === "changes-composer")).toBeNull();
    const at = panel.view.diff.rows.findIndex((row: any) => row.kind === "note");
    expect(panel.view.diff.rows[at - 1].line.text).toBe("thirty");
    expect(texts(panel.rows()[at])).toEqual(["Line 30", "Why thirty?"]);
  });

  test("dragging takes several lines, of the side it started on", async () => {
    const { view, cx, rows, draw } = await open();
    rows();
    const area = byKey(draw(), "changes-diff-area");
    const at = (index: number) => ({ local_position: { x: 60, y: view.diff.tops[index] + 2 }, pressed_button: "left" });
    const [from, to] = [rowOf(view, "line 31"), rowOf(view, "line 33")];
    area.handlers["down:left"][0](at(to), cx);
    area.handlers.move[0](at(from), cx);
    expect(texts(rows()[from]).join("")).toContain("31");
    area.handlers["up:left"][0](at(from), cx);
    expect(view.composing).toMatchObject({ side: "new", line: 31, code: ["line 31", "line 32", "line 33"] });
    area.handlers["down:left"][0](at(rowOf(view, "line 30")), cx);
    area.handlers["up:left"][0](at(rowOf(view, "line 30")), cx);
    expect(view.composing).toMatchObject({ side: "old", line: 30, code: ["line 30"] });
  });

  test("Escape keeps the draft for the same line, and an empty note isn't saved", async () => {
    const panel = await open();
    panel.rows();
    await panel.press(rowOf(panel.view, "five"));
    panel.view.area.emit("focus", panel.cx);
    panel.view.area.set_value("Half a thou");
    await panel.key("escape");
    expect(panel.view.composing).toBeNull();
    await panel.press(rowOf(panel.view, "thirty"));
    expect(panel.view.area.value()).toBe("");
    panel.view.saveNote(panel.cx);
    expect(store()).toEqual([]);
    await panel.press(rowOf(panel.view, "five"));
    expect(panel.view.area.value()).toBe("Half a thou");
  });

  test("only the field being typed in is lit, whichever event comes first", async () => {
    const { view, cx } = await open();
    view.message.emit("focus", cx);
    expect(view.typing).toBe("message");
    view.area.emit("focus", cx);
    view.message.emit("blur", cx);
    expect(view.typing).toBe("note");
    view.area.emit("blur", cx);
    expect(view.typing).toBeNull();
  });

  test("a card opens its note to edit, and its bin deletes it", async () => {
    const panel = await open();
    await noteOn(panel, "First", "five");
    const card = () => panel.view.diff.rows.findIndex((row: any) => row.kind === "note");
    panel.rows();
    await panel.press(card());
    expect(panel.view.area.value()).toBe("First");
    panel.view.area.set_value("Second");
    panel.view.saveNote(panel.cx);
    expect(store().map((note: any) => note.text)).toEqual(["Second"]);
    panel.rows();
    await panel.press(card(), 490);
    expect(store()).toEqual([]);
    expect(card()).toBe(-1);
  });

  test("a note follows its line, and one whose line is gone goes to the top as outdated", async () => {
    const { view, cx, settle, rows, ...panel } = await open();
    await noteOn({ view, cx, settle, rows, ...panel }, "Hm", "thirty");
    write("a.ts", `new\n${numbered({ 5: "five", 30: "thirty" })}`);
    view.load(cx);
    await settle();
    expect(view.diff.rows.find((row: any) => row.kind === "note")).toMatchObject({ line: 31, state: "open" });
    write("a.ts", numbered({ 5: "five" }));
    view.load(cx);
    await settle();
    expect(view.diff.rows[0]).toMatchObject({ kind: "note", line: null, state: "outdated" });
    expect(texts(rows()[0])).toContain("Outdated");
  });

  test("sends them all in one message, keeps them as sent, and drops each when its line changes", async () => {
    const panel = await open();
    await noteOn(panel, "Why five?", "five");
    await noteOn(panel, "Why thirty?", "thirty");
    expect(texts(byKey(panel.draw(), "changes-send"))).toEqual(expect.arrayContaining(["Fix the list", "Send 2 notes"]));
    await panel.tap("changes-send-button");
    expect(sent).toHaveLength(1);
    expect(sent[0].slice(0, 3)).toEqual(["send", "--", "t7"]);
    expect(sent[0][3]).toContain("Review notes on main: 2 notes.");
    expect(sent[0][3]).toContain("1. a.ts:5\n```\nfive\n```\nWhy five?");
    expect(store().map((note: any) => note.sent)).toEqual([true, true]);
    expect(find(panel.draw(), (node) => node.key === "changes-send-button")).toBeNull();
    write("a.ts", numbered({ 30: "thirty" }));
    panel.view.load(panel.cx);
    await panel.settle();
    expect(store().map((note: any) => note.text)).toEqual(["Why thirty?"]);
    await panel.tap("changes-clear");
    expect(store()).toEqual([]);
  });

  test("a blocked agent isn't written to, and with no agent there is nowhere to send", async () => {
    working[0].status = "blocked";
    const panel = await open();
    await noteOn(panel, "Why?", "five");
    await panel.tap("changes-send-button");
    expect(sent).toEqual([]);
    expect(notices.at(-1)?.title).toBe("Couldn't send the notes to Fix the list");
    expect(store()[0].sent).toBe(false);
    working = [];
    expect(texts(panel.draw())).toContain("No agent works in this repository");
    await panel.tap("changes-send-button");
    expect(sent).toEqual([]);
  });

  test("the agent's chip lists the ones here, and a pick stays for the repository", async () => {
    listed.push({ pane: "p2", tab: "t2", terminal: "t8", cwd: dir });
    working.push({ address: "t8", pane: "p2", tab: "t2", seq: 0, status: "idle", title: "Other work", program: { name: "Codex" } });
    const panel = await open();
    await noteOn(panel, "Why?", "five");
    click(byKey(panel.draw(), "changes-agent"), panel.cx);
    const { props } = overlays[0];
    expect(props.choices.map((one: any) => one.title)).toEqual(["Fix the list", "Other work"]);
    const cx = makeCx();
    const menu = new Changes() as Record<string, any>;
    menu.init(props, cx);
    click(byKey(menu.render(cx), "changes-agent-t8"), cx);
    await panel.tap("changes-send-button");
    expect(sent[0][2]).toBe("t8");
  });

  const mark = (id: string, more = {}) => {
    const folder = join(app, "data/changes/reviews");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, `${id}.json`), JSON.stringify({ file: dir, pid: process.pid, at: 1, ...more }));
    return folder;
  };

  test("while a script waits the button is Done, and it hands the notes to the script", async () => {
    const folder = mark("41");
    const panel = await open({ role: "review", root: dir, on: null });
    expect(texts(byKey(panel.draw(), "changes-send"))).toEqual(expect.arrayContaining(["An agent is waiting for your review", "Done"]));
    await noteOn(panel, "Why?", "five");
    expect(texts(byKey(panel.draw(), "changes-send"))).toContain("Done · 1 note");
    await panel.tap("changes-send-button");
    expect(JSON.parse(readFileSync(join(folder, "41.done"), "utf8")).notes).toContain("Why?");
    expect(sent).toEqual([]);
    expect(store()[0].sent).toBe(true);
    expect(texts(panel.draw())).not.toContain("An agent is waiting for your review");
    await panel.view.close();
  });

  test("the worker opens the review a script asks for, and from another tab only says so", async () => {
    mark("42", { tab: "t1" });
    mark("43", { pid: 999999 });
    const ask = async () => {
      const worker = new Changes() as Record<string, any>;
      worker.init({ role: "worker" }, makeCx());
      await new Promise((resolve) => setTimeout(resolve, 60));
      await worker.close();
    };
    await ask();
    expect(did.map(([, args]) => [args.props.root, args.focus])).toEqual([[dir, undefined]]);
    listed = [listed[0]];
    mark("42", { tab: "t5" });
    await ask();
    expect(did.at(-1)?.[1].focus).toBe(false);
    expect(notices.at(-1)).toMatchObject({ title: "An agent asks for your review", action: { name: "tab.select", args: { id: "t9" } } });
  });
});

test("a point finds its row among rows of different heights", () => {
  const tops = [0, 20, 60, 80];
  expect([-1, 0, 19, 20, 59, 60, 79, 80].map((y) => rowAt(tops, y))).toEqual([-1, 0, 0, 1, 1, 2, 2, -1]);
  expect(rowAt([0], 0)).toBe(-1);
});

describe("the pull request's checks", () => {
  const shown = (root: Node, key: string) => find(root, (node: Node) => node.key === key);
  const failed = [{ name: "test", url: "https://github.com/me/app/actions/runs/1/job/7", job: "7" }, { name: "deploy", url: "https://deploys.example/1", job: null }];
  const checks = (more: Record<string, unknown> = {}) => (shared["checks.state"] = { [JSON.stringify([null, dir])]: { repo: "me/app", number: 12, url: "https://github.com/me/app/pull/12", sha: "abcdef0", branch: "main", state: "failing", total: 3, running: 0, failed, ...more } });

  test("nothing shows without a pull request, or for another branch's", async () => {
    const { draw } = await open();
    expect(shown(draw(), "changes-checks")).toBeNull();
    checks({ branch: "other" });
    expect(shown(draw(), "changes-checks")).toBeNull();
  });

  test("each state has its line", async () => {
    const { draw } = await open();
    const line = (more: Record<string, unknown>) => {
      checks(more);
      return texts(byKey(draw(), "changes-checks-strip"));
    };
    expect(line({ state: "passed", failed: [] })).toEqual(["Checks passed", "#12"]);
    expect(line({ state: "running", running: 2, failed: [] })).toEqual(["2 of 3 checks running", "#12"]);
    expect(line({ state: "none", total: 0, failed: [] })).toEqual(["No checks", "#12"]);
    expect(line({ state: "cancelled", failed: [] })).toEqual(["Checks cancelled", "#12"]);
    expect(line({ running: 1 })).toEqual(["2 checks failing, 1 running", "#12"]);
    shared["checks.state"] = { [JSON.stringify([null, dir])]: { problem: "signin" } };
    expect(texts(byKey(draw(), "changes-checks-strip"))).toEqual(["Sign in with gh auth login to see the checks"]);
  });

  test("a row reads its log on the first click only, and a service's check just opens", async () => {
    checks();
    const { cx, draw } = await open();
    expect(logsRead).toEqual([]);
    click(byKey(draw(), "changes-check-0-head"), cx);
    expect(texts(byKey(draw(), "changes-check-0"))).toContain("Reading the log…");
    await flush(20);
    expect(texts(byKey(draw(), "changes-check-0"))).toEqual(["test", "Run bun test", "boom", "Error: Process completed with exit code 1."]);
    click(byKey(draw(), "changes-check-0-head"), cx);
    click(byKey(draw(), "changes-check-0-head"), cx);
    await flush(20);
    expect(logsRead).toEqual(["repos/me/app/actions/jobs/7"]);
    click(byKey(draw(), "changes-check-1-page"), cx);
    expect(opened).toEqual(["https://deploys.example/1"]);
  });

  test("Send to agent sends the error once per commit", async () => {
    checks();
    const { cx, draw } = await open();
    click(byKey(draw(), "changes-checks-send"), cx);
    await flush(30);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.slice(0, 3)).toEqual(["send", "--", "t7"]);
    expect(sent[0]?.[3]).toContain('test, step "Run bun test"');
    expect(sent[0]?.[3]).toContain("boom");
    expect(texts(byKey(draw(), "changes-checks-send"))).toContain("Sent");
    click(byKey(draw(), "changes-checks-send"), cx);
    await flush(30);
    expect(sent).toHaveLength(1);
    checks({ sha: "1234567" });
    expect(texts(byKey(draw(), "changes-checks-send"))).toContain("Send to agent");
  });

  test("an agent waiting for an answer isn't written to, and its log isn't read", async () => {
    checks();
    working = [{ ...working[0], status: "blocked" }];
    const { cx, draw } = await open();
    click(byKey(draw(), "changes-checks-send"), cx);
    await flush(30);
    expect(sent).toEqual([]);
    expect(logsRead).toEqual([]);
    expect(notices[0]?.body).toMatch(/the error would answer it/);
    expect(texts(byKey(draw(), "changes-checks-send"))).toContain("Send to agent");
  });

  test("when only another service's checks failed, Open takes the place of Send", async () => {
    checks({ failed: [failed[1]] });
    const { cx, draw } = await open();
    expect(shown(draw(), "changes-checks-send")).toBeNull();
    click(byKey(draw(), "changes-checks-open"), cx);
    expect(opened).toEqual(["https://deploys.example/1"]);
  });

  test("a folded strip stays folded until the next commit", async () => {
    checks();
    const { cx, draw } = await open();
    const rows = () => shown(draw(), "changes-checks-rows");
    click(byKey(draw(), "changes-checks-strip"), cx);
    expect(rows()).toBeNull();
    checks({ sha: "1234567" });
    expect(rows()).not.toBeNull();
  });
});
