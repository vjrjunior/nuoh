import { beforeEach, describe, expect, test } from "bun:test";
import { byKey, calls, click, find, flush, herdr, makeCx, type Node, texts } from "./app-mocks";
import { EXISTING, EXISTING_PS, INDEX, KEEP_MS, LIST, LIST_PS, REPOS, REPOS_PS } from "../mods/places/logic.js";

const { default: Places } = await import("../mods/places/main.js");

type Call = { args: string[]; on?: string };

let app: {
  shared: Record<string, unknown>;
  sets: [string, unknown][];
  runs: [string, unknown][];
  closed: unknown[];
  execs: Call[];
  commands: string[];
  existing: Set<string>;
  listed: Record<string, string[]>;
  repos: Record<string, string>;
  index: string[];
  picked: string | null;
};
let given: Record<string, unknown> | null;
let focusedSpace: string;

const SPACES = () => [
  { id: "s1", name: "Breez", folder: "/gone", machine: null, tabs: [{ id: "a" }, { id: "a2" }] },
  { id: "s2", name: "nuoh", folder: "/Users/me/code/nuoh", machine: null, tabs: [{ id: "b" }] },
  { id: "s3", name: "vps", folder: "/srv", machine: "vps", tabs: [{ id: "c" }] },
];

beforeEach(() => {
  app = {
    shared: {},
    sets: [],
    runs: [],
    closed: [],
    execs: [],
    commands: [],
    existing: new Set(["/Users/me/breez-brain-worktrees/x", "/Users/me/breez-brain", "/Users/me/code/nuoh", "/Users/me/code", "/Users/me/old", "/Users/me/picked", "/srv/app"]),
    listed: { "/Users/me/code": ["/Users/me/code/nuoh", "/Users/me/code/other"] },
    repos: { "/Users/me/breez-brain-worktrees/x": "/Users/me/breez-brain/.git" },
    index: ["/Users/me/code/nuoh", "/Users/me/clients/acme-site"],
    picked: "/Users/me/picked",
  };
  given = { overlay: "o1" };
  focusedSpace = "s2";
  Object.assign(herdr, {
    props: () => given,
    checking: () => false,
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? `t.${prop}` : undefined) }),
    spaces: SPACES,
    panes: () => [
      { pane: "p1", tab: "a", cwd: "/Users/me/breez-brain-worktrees/x" },
      { pane: "p2", tab: "a2", cwd: "/Users/me/elsewhere" },
      { pane: "p3", tab: "b", cwd: "/Users/me/code/nuoh" },
      { pane: "p4", tab: "c", cwd: "/srv/app" },
    ],
    focused: () => ({ space: focusedSpace }),
    home: () => "/Users/me",
    appHome: () => "/Users/me/.config/herdr-app",
    readTextFile: async (path: string) => (path.endsWith("view.json") ? JSON.stringify({ recent: [{ folder: "/Users/me/old" }, { folder: "/Users/me/deleted" }, { folder: "/tmp/x" }] }) : null),
    shared: (key: string) => app.shared[key],
    setShared: (key: string, value: unknown) => {
      app.shared[key] = value;
      app.sets.push([key, value]);
      return null;
    },
    run: (name: string, args: unknown) => {
      app.runs.push([name, args]);
      return null;
    },
    closeOverlay: (id: unknown) => {
      app.closed.push(id);
      return null;
    },
    pickFolder: async () => app.picked,
    nextCommand: () => (app.commands.length > 0 ? Promise.resolve(app.commands.shift()) : new Promise(() => {})),
    exec: async (_command: string, args: string[], options?: { on?: string }) => {
      app.execs.push({ args, on: options?.on });
      const [, script, , ...rest] = args;
      const out = (lines: string[]) => ({ code: 0, stdout: lines.map((line) => `${line}\n`).join(""), stderr: "" });
      if (script === EXISTING) return out(rest.filter((path) => app.existing.has(path)));
      if (script === LIST) return out(app.listed[rest[0] as string] ?? []);
      if (script === REPOS) return out(rest.filter((path) => app.repos[path]).map((path) => `${path}\t${app.repos[path]}`));
      if (script === INDEX) return out(app.index);
      if (script === 'printf %s "$HOME"') return { code: 0, stdout: "/home/v", stderr: "" };
      return { code: 1, stdout: "", stderr: "" };
    },
  });
});

async function open(props: Record<string, unknown> | null = { overlay: "o1" }) {
  given = props;
  const cx = makeCx();
  const view = new Places();
  view.init(props ?? {}, cx);
  await flush();
  return { view, cx, draw: () => view.render(cx) as Node };
}

const rowTexts = (root: Node) =>
  (find(root, (node) => node.key === "places-list") as Node).kids.filter((kid) => kid.key?.startsWith("places-")).map((kid) => texts(kid).join(" · "));

const press = (root: Node, cx: unknown, key: string, shift = false) => (calls(byKey(root, "places"), "on_key_down")[0] as (event: unknown, cx: unknown) => void)({ key, modifiers: { shift } }, cx);

const type = (view: any, cx: unknown, text: string) => {
  view.chooser.input.set_value(text);
  view.chooser.input.emit("change", cx);
};

describe("the worker", () => {
  test("keeps each space's folder the first time a terminal of it says one, and a later cd changes nothing", async () => {
    const { cx } = await open({ role: "worker" });
    expect(app.shared["space.places"]).toEqual({ s1: "/Users/me/breez-brain-worktrees/x", s2: "/Users/me/code/nuoh", s3: "/srv/app" });
    expect(cx.tasks[0].ms).toBe(KEEP_MS);
    herdr.panes = () => [{ pane: "p1", tab: "a", cwd: "/Users/me" }] as never;
    cx.ticks[0](cx);
    expect(app.sets).toHaveLength(1);
  });

  test("starts a tab the + menu asked for in the space's kept folder, with its agent", async () => {
    app.shared["space.places"] = { s1: "/Users/me/breez-brain" };
    app.shared["places.tab"] = { space: "s1", name: "Claude", argv: ["claude"], at: Date.now() };
    app.commands = ["tab"];
    await open({ role: "worker" });
    expect(app.runs).toEqual([["tab.new", { space: "s1", folder: "/Users/me/breez-brain", name: "Claude", argv: ["claude"] }]]);
  });

  test("a key starts a tab in the focused space, and without its folder when the folder is gone", async () => {
    app.shared["space.places"] = { s2: "/Users/me/gone" };
    app.shared["places.tab"] = { space: "s1", at: Date.now() - 10000 };
    app.commands = ["tab"];
    await open({ role: "worker" });
    expect(app.runs).toEqual([["tab.new", { space: "s2" }]]);
  });

  test("checks the folder on the space's own machine", async () => {
    focusedSpace = "s3";
    app.commands = ["tab"];
    await open({ role: "worker" });
    expect(app.execs.at(-1)).toEqual({ args: ["-c", EXISTING, "sh", "/srv/app"], on: "vps" });
    expect(app.runs).toEqual([["tab.new", { space: "s3", folder: "/srv/app" }]]);
  });

  test("the palette's New space opens the popup", async () => {
    app.commands = ["new"];
    await open({ role: "worker" });
    expect(app.runs).toEqual([["mod.open", { name: "places" }]]);
  });

  test("does nothing during a check", async () => {
    herdr.checking = () => true;
    app.commands = ["tab"];
    const { cx } = await open({ role: "worker" });
    expect(app.sets).toEqual([]);
    expect(cx.tasks).toEqual([]);
    expect(app.runs).toEqual([]);
  });
});

describe("New space", () => {
  test("suggests the spaces' folders, the focused one first, their main checkouts, the recent folders that exist, and Choose…", async () => {
    app.shared["space.places"] = { s1: "/Users/me/breez-brain-worktrees/x" };
    const { draw } = await open();
    const root = draw();
    expect(texts(find(root, (node) => texts(node).includes("NEW SPACE")) as Node)).toContain("NEW SPACE");
    expect(rowTexts(root)).toEqual([
      "nuoh · ~/code/nuoh",
      "x · ~/breez-brain-worktrees/x · Breez",
      "breez-brain · ~/breez-brain · main checkout",
      "old · ~/old · recent",
      "Choose… · The system's folder picker",
    ]);
    expect(texts(root)).toContain("Starts in ~/code/nuoh");
  });

  test("Enter makes the space in the selected folder on this computer and closes", async () => {
    const { view, cx, draw } = await open();
    press(draw(), cx, "down");
    expect(texts(draw())).toContain("Starts in ~/breez-brain-worktrees/x");
    view.chooser.input.emit("submit", cx);
    await flush();
    expect(app.runs).toEqual([["space.new", { folder: "/Users/me/breez-brain-worktrees/x", machine: "" }]]);
    expect(app.closed).toEqual(["o1"]);
  });

  test("a typed path lists that folder, Tab goes into a row and Shift-Tab back up", async () => {
    const { view, cx, draw } = await open();
    type(view, cx, "~/code/");
    await flush();
    expect(rowTexts(draw())).toEqual(["code · ~/code · this folder", "nuoh · ~/code/nuoh", "other · ~/code/other", "Choose… · The system's folder picker"]);
    press(draw(), cx, "down");
    press(draw(), cx, "tab");
    expect(view.chooser.input.value()).toBe("~/code/nuoh/");
    press(draw(), cx, "tab", true);
    expect(view.chooser.input.value()).toBe("~/code/");
    type(view, cx, "~/code/ot");
    expect(rowTexts(draw())[0]).toBe("other · ~/code/other");
  });

  test("words filter the suggestions and search the folders under home", async () => {
    const { view, cx, draw } = await open();
    type(view, cx, "acme");
    const root = draw();
    expect(texts(root)).toContain("FOLDERS");
    expect(rowTexts(root)).toEqual(["acme-site · ~/clients/acme-site", "Choose… · The system's folder picker"]);
  });

  test("a typed folder that doesn't exist says so and makes nothing", async () => {
    const { view, cx, draw } = await open();
    type(view, cx, "~/nope");
    await flush();
    view.chooser.input.emit("submit", cx);
    await flush();
    expect(texts(draw())).toContain("No folder at ~/nope");
    expect(rowTexts(draw())).toEqual([]);
    expect(app.runs).toEqual([]);
  });

  test("Choose… opens the system's picker and makes the space where it points", async () => {
    const { cx, draw } = await open();
    click(byKey(draw(), "places-choose"), cx);
    await flush();
    expect(app.runs).toEqual([["space.new", { folder: "/Users/me/picked", machine: "" }]]);
  });

  test("on another machine, it reads that machine's folders, offers no picker and makes the space there", async () => {
    focusedSpace = "s3";
    const { view, cx, draw } = await open();
    expect(rowTexts(draw())).toEqual(["app · /srv/app · vps"]);
    expect(app.execs.every((call) => call.on === "vps")).toBe(true);
    view.chooser.input.emit("submit", cx);
    await flush();
    expect(app.runs).toEqual([["space.new", { folder: "/srv/app", machine: "vps" }]]);
  });

  test("a check draws the popup without reading anything", async () => {
    herdr.checking = () => true;
    const { draw } = await open(null);
    expect(app.execs).toEqual([]);
    expect(texts(draw())).toContain("NEW SPACE");
  });
});

describe("Change directory", () => {
  test("shows where the space is now, its terminals' folders and its main checkout, and keeps the one picked", async () => {
    app.shared["space.places"] = { s1: "/Users/me/old" };
    const { cx, draw } = await open({ space: "s1", overlay: "o2" });
    const root = draw();
    expect(texts(root)).toContain("DIRECTORY · BREEZ");
    expect(rowTexts(root)).toEqual([
      "old · ~/old",
      "x · ~/breez-brain-worktrees/x",
      "elsewhere · ~/elsewhere",
      "breez-brain · ~/breez-brain · main checkout",
      "Choose… · The system's folder picker",
    ]);
    click(byKey(root, "places-row-3"), cx);
    await flush();
    expect(app.shared["space.places"]).toEqual({ s1: "/Users/me/breez-brain" });
    expect(app.runs).toEqual([]);
    expect(app.closed).toEqual(["o2"]);
  });
});

describe("on Windows", () => {
  const API = "C:\\dev\\api";
  let scripts: string[];

  beforeEach(() => {
    scripts = [];
    herdr.home = (() => "C:\\Users\\me") as never;
    herdr.spaces = (() => [{ id: "s2", name: "api", folder: API, machine: null, tabs: [{ id: "b" }] }]) as never;
    herdr.panes = (() => [{ pane: "p3", tab: "b", cwd: API }]) as never;
    herdr.readTextFile = (async () => null) as never;
    herdr.exec = (async (command: string, args: string[]) => {
      if (command !== "powershell") throw new Error(`${command} isn't on Windows`);
      const script = args.at(-1) as string;
      scripts.push(script);
      const out = (lines: string[]) => ({ code: 0, stdout: lines.map((line) => `${line}\r\n`).join(""), stderr: "" });
      if (script.endsWith(REPOS_PS([API]))) return out([`${API}\tC:/dev/api/.git`]);
      if (script.endsWith(LIST_PS("C:\\dev"))) return out([API, "C:\\dev\\web"]);
      for (const path of [API, "C:\\dev\\web", "D:\\"]) if (script.endsWith(EXISTING_PS([path]))) return out([path]);
      return out([]);
    }) as never;
  });

  test("New space shows each folder once, lists a typed one and starts there", async () => {
    const { view, cx, draw } = await open();
    expect(rowTexts(draw())).toEqual([`api · ${API}`, "Choose… · The system's folder picker"]);
    type(view, cx, "C:\\dev\\w");
    await flush();
    view.chooser.input.emit("submit", cx);
    await flush();
    expect(app.runs).toEqual([["space.new", { folder: "C:\\dev\\web", machine: "" }]]);
  });

  test("a drive alone can be typed", async () => {
    const { view, cx } = await open();
    type(view, cx, "D:\\");
    await flush();
    view.chooser.input.emit("submit", cx);
    await flush();
    expect(app.runs).toEqual([["space.new", { folder: "D:\\", machine: "" }]]);
  });

  test("a new tab starts in the space's kept folder", async () => {
    app.shared["space.places"] = { s2: API };
    app.commands = ["tab"];
    await open({ role: "worker" });
    expect(app.runs).toEqual([["tab.new", { space: "s2", folder: API }]]);
  });
});
