import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { byKey, click, find, herdr, makeCx, type Node, own, texts } from "./app-mocks";
import { removeTempDirs, tempDir } from "./helpers";

const { default: Changes } = await import("../mods/changes/main.js");
const { rowAt } = await import("../mods/changes/diff-view.js");

const numbered = (change: Record<number, string> = {}) => `${Array.from({ length: 40 }, (_, i) => change[i + 1] ?? `line ${i + 1}`).join("\n")}\n`;

let dir: string;
let shared: Record<string, any>;
let ran: [string, unknown][];
let notices: Record<string, string>[];
let cwd: string | null;

const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
const write = (path: string, text: string) => writeFileSync(join(dir, path), text);

beforeEach(() => {
  dir = realpathSync(tempDir());
  git("init", "-q", "-b", "main");
  git("config", "user.name", "t");
  git("config", "user.email", "t@t");
  write("a.ts", numbered());
  write("b.ts", "one\n");
  git("add", "-A");
  git("commit", "-qm", "one");
  write("a.ts", numbered({ 5: "five", 30: "thirty" }));
  write("b.ts", "two\n");
  shared = {};
  ran = [];
  notices = [];
  cwd = dir;
  (globalThis as any).localStorage = { items: {} as Record<string, string>, getItem(key: string) { return this.items[key] ?? null; }, setItem(key: string, value: string) { this.items[key] = value; } };
  Object.assign(herdr, {
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? `t.${prop}` : undefined) }),
    settings: () => ({ zoom: 1, font_size: 10, font_family: "Mono" }),
    checking: () => false,
    props: () => null,
    home: () => "/Users/me",
    window: () => ({ active: true }),
    focused: () => ({ tab: "t1", pane: "p1", cwd }),
    panes: () => [{ pane: "p1", tab: "t1", terminal: "t7", cwd }],
    spaces: () => [{ id: "s1", active: true, machine: null, folder: cwd }],
    exec: async (command: string, args: string[], options: { cwd?: string } = {}) => {
      const result = spawnSync(command, args, { cwd: options.cwd ?? dir, encoding: "utf8" });
      return { code: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
    },
    readTextFile: async (path: string) => readFileSync(path, "utf8"),
    watchFolder: () => Object.assign(new Promise(() => {}), { cancel() {} }),
    run: (name: string, args?: unknown) => ran.push([name, args]),
    notify: (notice: Record<string, string>) => notices.push(notice),
    shared: (key: string) => shared[key],
    setShared: (key: string, value: unknown) => {
      shared[key] = value;
    },
  });
});

afterEach(removeTempDirs);

async function open() {
  const cx = makeCx();
  const view = new Changes() as Record<string, any>;
  view.init({}, cx);
  const draw = () => view.render(cx) as Node;
  const settle = async () => {
    for (let quiet = 0, tries = 0; quiet < 3 && tries < 400; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      quiet = view.loading || view.busy || view.again || (view.repo && !view.loaded) || (view.current && !view.shownDiff) ? 0 : quiet + 1;
    }
  };
  draw();
  await settle();
  draw();
  const area = () => {
    const node = byKey(draw(), "changes-diff-area");
    (node.handlers.size ?? (own(node, "on_size_change")[0] as any)).at(-1)({ width: 500, height: 400 }, cx);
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
  return { view, cx, draw, settle, rows, press, heads, tap: press_ };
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

test("a point finds its row among rows of different heights", () => {
  const tops = [0, 20, 60, 80];
  expect([-1, 0, 19, 20, 59, 60, 79, 80].map((y) => rowAt(tops, y))).toEqual([-1, 0, 0, 1, 1, 2, 2, -1]);
  expect(rowAt([0], 0)).toBe(-1);
});
