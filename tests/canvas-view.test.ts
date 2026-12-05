import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { byKey, calls, click, flush, fsRules, herdr, makeCx, type Node, own, painted, texts, walk } from "./app-mocks";
import { removeTempDirs, tempDir } from "./helpers";

const { default: Canvas } = await import("../mods/canvas/main.js");
const { handleLink } = await import("../mods/canvas/link.js");

const BOARD = {
  nodes: [
    { id: "g1", type: "group", label: "Login", x: -40, y: -60, width: 760, height: 360 },
    { id: "n1", type: "text", text: "Auth", x: 0, y: 0, width: 260, height: 140, color: "4" },
    { id: "n2", type: "text", text: "Sessions", x: 420, y: 20, width: 200, height: 100, styleAttributes: { shape: "circle" } },
    { id: "n3", type: "file", file: "README.md", x: 0, y: 400, width: 300, height: 70 },
    { id: "n4", type: "link", url: "https://jsoncanvas.org/spec/1.0/", x: 0, y: 520, width: 300, height: 70 },
  ],
  edges: [{ id: "e1", fromNode: "n1", fromSide: "right", toNode: "n2", toSide: "left", label: "calls" }],
};

let root = "";
let sharedState: Record<string, any> = {};
let overlays: Record<string, any>[] = [];
let closed: string[] = [];
let notices: Record<string, unknown>[] = [];
let gitCalls: string[][] = [];
let watches: { folder: string; resolve: (paths: string[]) => void }[] = [];

function boardFile(name = "flow") {
  return join(root, ".nuoh/canvas", `${name}.canvas`);
}

function writeBoard(value: unknown, name = "flow") {
  mkdirSync(join(root, ".nuoh/canvas"), { recursive: true });
  writeFileSync(boardFile(name), typeof value === "string" ? value : JSON.stringify(value, null, 2));
}

beforeEach(() => {
  fsRules.writes = false;
  root = tempDir();
  fsRules.reads = dirname(root);
  sharedState = {};
  overlays = [];
  closed = [];
  notices = [];
  gitCalls = [];
  watches = [];
  painted.length = 0;
  herdr.theme = () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? `t.${prop}` : undefined) });
  herdr.checking = () => false;
  herdr.props = () => null;
  herdr.settings = () => ({ zoom: 1 }) as never;
  herdr.window = () => ({ visible: true });
  herdr.shared = ((key: string) => sharedState[key]) as never;
  herdr.setShared = ((key: string, value: unknown) => {
    sharedState[key] = JSON.parse(JSON.stringify(value));
  }) as never;
  herdr.spaces = () => [{ id: "s1", name: "app", machine: null, folder: root, tabs: [{ id: "tb1" }] }, { id: "s2", name: "vps", machine: "vps", folder: "/srv", tabs: [] }] as never;
  herdr.panes = () => [] as never;
  herdr.focused = () => ({ space: "s1" }) as never;
  herdr.nextCommand = () => new Promise(() => {});
  herdr.watchFolder = ((folder: string) => {
    let resolve: (paths: string[]) => void = () => {};
    const watch = new Promise<string[]>((done) => (resolve = done));
    watches.push({ folder, resolve });
    return Object.assign(watch, { cancel() {} });
  }) as never;
  herdr.readTextFile = (async (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : null)) as never;
  herdr.writeTextFile = (async (path: string, text: string, expected: string | null) => {
    const now = existsSync(path) ? readFileSync(path, "utf8") : null;
    if (now !== expected) throw new Error("the file changed");
    writeFileSync(path, text);
    return null;
  }) as never;
  herdr.openOverlay = ((spec: Record<string, any>) => overlays.push(spec)) as never;
  herdr.closeOverlay = ((id: string) => closed.push(id)) as never;
  herdr.notify = ((notice: Record<string, unknown>) => notices.push(notice)) as never;
  herdr.exec = (async (command: string, args: string[], options: { cwd: string }) => {
    if (command === "mkdir") {
      mkdirSync(args[1], { recursive: true });
      return { code: 0, stdout: "", stderr: "" };
    }
    if (command === "mv") {
      renameSync(args[1], args[2]);
      return { code: 0, stdout: "", stderr: "" };
    }
    expect(command).toBe("git");
    gitCalls.push(args);
    if (args[0] === "rev-parse") return options.cwd === root ? { code: 0, stdout: `${root}\n${root}/.git\n`, stderr: "" } : { code: 128, stdout: "", stderr: "not a repo" };
    if (args[0] === "ls-files" && args.includes(".nuoh/canvas/*.canvas")) {
      const folder = join(options.cwd, ".nuoh/canvas");
      return { code: 0, stdout: existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith(".canvas")).map((name) => `.nuoh/canvas/${name}\0`).join("") : "", stderr: "" };
    }
    if (args[0] === "ls-files") return { code: 0, stdout: existsSync(join(root, "top.canvas")) ? "top.canvas\0" : "", stderr: "" };
    return { code: 1, stdout: "", stderr: "" };
  }) as never;
});

afterEach(() => {
  fsRules.writes = true;
  fsRules.reads = null;
  removeTempDirs();
});

async function open(role = "body", extra: Record<string, unknown> = {}) {
  const view = new Canvas();
  const cx = makeCx();
  view.init({ role, ...extra }, cx);
  await flush();
  const draw = () => view.render(cx);
  if (role === "body") {
    draw();
    await flush();
    view.resized({ width: 1200, height: 800 }, cx);
    if (view.doc) view.camera = { x: 0, y: 0, z: 1 };
  }
  return { view, cx, draw };
}

const ids = (node: Node) => {
  const out: string[] = [];
  const walk = (one: Node) => {
    if (one.key) out.push(one.key);
    one.kids.forEach(walk);
  };
  walk(node);
  return out;
};

describe("the board", () => {
  test("without a canvas in the spaces' repositories it offers New canvas", async () => {
    const { draw, cx } = await open();
    expect(texts(draw())).toContain("No canvases yet");
    click(byKey(draw(), "canvas-empty-new"), cx);
    expect(overlays.at(-1)).toMatchObject({ mod: "canvas", kind: "popup", props: { role: "new", repos: [{ root, label: expect.stringContaining("repository") }] } });
  });

  test("it draws the first canvas: the frame, the note, the ellipse, the file and link cards, the arrow and its label", async () => {
    writeBoard(BOARD);
    const { draw } = await open();
    const shown = draw();
    expect(texts(shown)).toEqual(expect.arrayContaining(["Login", "Auth", "Sessions", "README.md", "jsoncanvas.org", "/spec/1.0/", "calls"]));
    expect(ids(shown)).toEqual(expect.arrayContaining(["canvas-node-g1", "canvas-node-n1", "canvas-node-n2", "canvas-node-n3", "canvas-node-n4", "canvas-edge-label-e1"]));
    const fills = painted.filter((one) => one.path.ops[0]?.[0] === "fill");
    expect(fills.some((one) => one.path.ops.filter(([op]) => op === "add_polygon").length === 1 && (one.path.ops[1]?.[1][0] as unknown[]).length === 48)).toBe(true);
    expect(fills.some((one) => (one.path.ops[1]?.[1][0] as unknown[]).length === 3)).toBe(true);
    expect(painted.some((one) => one.path.ops.some(([op]) => op === "cubic_bezier_to"))).toBe(true);
    expect(gitCalls.some((args) => args[0] === "ls-files" && args.includes("*.canvas"))).toBe(true);
  });

  test("the frame goes under the edges and the cards over them", async () => {
    writeBoard(BOARD);
    const { draw } = await open();
    const order = ids(draw());
    expect(order.indexOf("canvas-node-g1")).toBeLessThan(order.indexOf("canvas-node-n1"));
  });

  test("a file that isn't JSON Canvas says it can't be drawn and why", async () => {
    writeBoard({ nodes: [{ id: "a", type: "sticker", x: 0, y: 0, width: 1, height: 1 }] });
    const { draw } = await open();
    expect(texts(draw())).toEqual(expect.arrayContaining(["flow.canvas can't be drawn", 'node "a" has an unknown type "sticker"']));
  });

  test("an agent's write reloads the board and keeps the camera the person moved", async () => {
    writeBoard(BOARD);
    const { view, cx, draw } = await open();
    view.setCamera({ x: 120, y: -40, z: 1.5 }, cx);
    writeBoard({ ...BOARD, nodes: [...BOARD.nodes, { id: "n9", type: "text", text: "From the agent", x: 100, y: 200, width: 200, height: 80 }] });
    watches.at(-1)!.resolve([boardFile()]);
    await flush();
    expect(view.doc.model.nodes.map((node: { id: string }) => node.id)).toContain("n9");
    expect(view.camera).toEqual({ x: 120, y: -40, z: 1.5 });
    expect(view.glide).toBeFalsy();
    expect(texts(draw())).toContain("From the agent");
  });

  test("until the person moves the camera, an agent's write frames the board again", async () => {
    writeBoard(BOARD);
    const { view, draw } = await open();
    draw();
    view.touched = false;
    writeBoard({ ...BOARD, nodes: [...BOARD.nodes, { id: "far", type: "text", text: "far", x: 4000, y: 0, width: 200, height: 80 }] });
    watches.at(-1)!.resolve([boardFile()]);
    await flush();
    expect(view.glide).toBeTruthy();
    expect(view.camera.z).toBeLessThan(1);
  });

  test("a board of 300 nodes and 300 edges makes its scene in under 20 ms", async () => {
    const nodes = Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, type: "text", text: `Node ${i}`, x: (i % 20) * 300, y: Math.floor(i / 20) * 200, width: 240, height: 120 }));
    const edges = Array.from({ length: 300 }, (_, i) => ({ id: `e${i}`, fromNode: `n${i}`, toNode: `n${(i * 7 + 1) % 300}`, label: i % 3 ? undefined : "next" }));
    writeBoard({ nodes, edges });
    const { view, draw } = await open();
    draw();
    const runs = 20;
    const start = performance.now();
    for (let i = 0; i < runs; i += 1) view.scene(view.doc.file);
    expect((performance.now() - start) / runs).toBeLessThan(20);
  });
});

describe("the band and the list", () => {
  test("the band names the board, counts the canvases and opens the list with each repository as a group", async () => {
    writeBoard(BOARD);
    writeBoard(BOARD, "other");
    const { draw, cx } = await open("bar");
    const band = draw();
    expect(texts(band)).toEqual(expect.arrayContaining(["All canvases · 2", "flow"]));
    click(byKey(band, "canvas-switch"), cx);
    const popup = overlays.at(-1)!;
    expect(popup).toMatchObject({ mod: "canvas", kind: "popup", props: { role: "list" } });
    const list = await open("list", popup.props);
    const rows = list.draw();
    expect(texts(rows)).toEqual(expect.arrayContaining(["flow", "other", ".nuoh/canvas/flow.canvas", "New canvas"]));
    click(byKey(rows, `canvas-pick-${boardFile("other")}`), list.cx);
    expect(sharedState["canvas.view"].file).toBe(boardFile("other"));
  });

  test("New canvas writes an empty board in .nuoh/canvas of the picked repository and shows it", async () => {
    const popup = await open("new", { repos: [{ root, label: "app · repository" }], taken: [] });
    popup.view.nameState.text = "Auth flow";
    click(byKey(popup.draw(), "canvas-new-create"), popup.cx);
    await flush();
    const file = join(root, ".nuoh/canvas/auth-flow.canvas");
    expect(readFileSync(file, "utf8")).toBe('{\n  "nodes": [],\n  "edges": []\n}\n');
    expect(sharedState["canvas.view"].file).toBe(file);
  });

  test("clicking the title renames the file", async () => {
    writeBoard(BOARD);
    const { view, cx, draw } = await open("bar");
    click(byKey(draw(), "canvas-title"), cx);
    view.titleState.text = "Login flow";
    view.titleState.emit("submit", cx);
    await flush();
    expect(existsSync(boardFile())).toBe(false);
    expect(existsSync(boardFile("login-flow"))).toBe(true);
    expect(sharedState["canvas.view"].file).toBe(boardFile("login-flow"));
  });

  test("the list takes the canvases git knows and those in .nuoh/canvas, even when git ignores that folder", async () => {
    writeFileSync(join(root, "top.canvas"), "{}");
    writeBoard(BOARD);
    const { view } = await open("bar");
    expect(view.boards.map((board: { relative: string }) => board.relative)).toEqual([".nuoh/canvas/flow.canvas", "top.canvas"]);
  });
});

const MODS = { shift: false, control: false, alt: false, platform: false, function: false };

function at(x: number, y: number, extra: Record<string, unknown> = {}) {
  return { position: { x, y }, bounds: { x: 0, y: 0, width: 1200, height: 800 }, pressed_button: "left", click_count: 1, modifiers: MODS, ...extra };
}

function key(view: any, cx: unknown, name: string, mods: Record<string, boolean> = {}) {
  view.key({ key: name, modifiers: { ...MODS, ...mods } }, cx);
}

async function saved(cx: ReturnType<typeof makeCx>) {
  const save = cx.afters.at(-1);
  expect(save).toBeDefined();
  save!(cx);
  await flush();
  return JSON.parse(readFileSync(boardFile(), "utf8"));
}

async function board(value: unknown = BOARD) {
  writeBoard(value);
  const opened = await open();
  opened.draw();
  return opened;
}

describe("drawing", () => {
  test("the tools draw a note, bare text, a shape that R turns round, and a frame, each a JSON Canvas text or group node", async () => {
    const { view, cx, draw } = await board({ nodes: [], edges: [] });
    key(view, cx, "n");
    view.pressBoard(at(100, 100), cx);
    view.released(at(100, 100), cx);
    expect(view.editing).toEqual({ kind: "text", id: "n1" });
    view.textState.text = "First idea";
    view.finishEditing(cx);
    key(view, cx, "t");
    view.pressBoard(at(400, 100), cx);
    view.released(at(400, 100), cx);
    const editor = walk(byKey(draw(), "canvas-card-n2")).slice(1);
    expect(editor.some((node) => own(node, "border_1").length || own(node, "text_size").length || own(node, "p").length)).toBe(false);
    view.finishEditing(cx);
    key(view, cx, "r");
    key(view, cx, "r");
    expect(view.shapeKind).toBe("circle");
    view.pressBoard(at(100, 400), cx);
    view.moved(at(260, 520), cx);
    view.released(at(260, 520), cx);
    view.finishEditing(cx);
    key(view, cx, "f");
    view.pressBoard(at(600, 400), cx);
    view.released(at(600, 400), cx);
    view.lineState.text = "Ideas";
    view.finishEditing(cx);
    const file = await saved(cx);
    expect(file.nodes.map((node: Record<string, unknown>) => [node.id, node.type, node.text ?? node.label, node.styleAttributes ?? null])).toEqual([
      ["n4", "group", "Ideas", null],
      ["n1", "text", "First idea", null],
      ["n2", "text", "", { border: "invisible" }],
      ["n3", "text", "", { shape: "circle" }],
    ]);
    expect(file.nodes.find((node: { id: string }) => node.id === "n3")).toMatchObject({ x: 104, y: 400, width: 160, height: 120 });
    expect(view.tool).toBe("select");
    expect(texts(draw())).toContain("First idea");
  });

  test("a drag moves the selection, snapped to 8px, and a frame takes the cards inside it along", async () => {
    const { view, cx } = await board();
    view.pressNode("g1", at(0, -40), cx);
    view.moved(at(50, -40), cx);
    view.released(at(50, -40), cx);
    const file = await saved(cx);
    const x = (id: string) => file.nodes.find((node: { id: string }) => node.id === id).x;
    expect([x("g1"), x("n1"), x("n2"), x("n3")]).toEqual([8, 48, 472, 0]);
  });

  test("a press on a card, whose event carries the card's bounds, still drags by the pointer's move", async () => {
    const { view, cx } = await board();
    view.moved(at(400, 400, { pressed_button: undefined }), cx);
    view.pressNode("g1", at(100, 60, { bounds: { x: 60, y: 20, width: 800, height: 400 } }), cx);
    view.moved(at(150, 60), cx);
    view.released(at(150, 60), cx);
    const file = await saved(cx);
    expect(file.nodes.find((node: { id: string }) => node.id === "g1").x).toBe(8);
    view.pressCorner("n1", "se", at(300, 160, { bounds: { x: 295, y: 155, width: 10, height: 10 } }), cx);
    view.moved(at(340, 160), cx);
    view.released(at(340, 160), cx);
    const resized = await saved(cx);
    expect(Math.abs(resized.nodes.find((node: { id: string }) => node.id === "n1").width - 300)).toBeLessThanOrEqual(8);
  });

  test("the marquee selects what it touches, and a frame only when it is inside", async () => {
    const { view, cx } = await board();
    view.pressBoard(at(-10, -10), cx);
    view.moved(at(300, 150), cx);
    view.released(at(300, 150), cx);
    expect(view.sel.nodes).toEqual(["n1"]);
    view.pressBoard(at(-100, -100), cx);
    view.moved(at(800, 400), cx);
    view.released(at(800, 400), cx);
    expect(view.sel.nodes).toEqual(["g1", "n1", "n2"]);
  });

  test("a corner resizes the selected card", async () => {
    const { view, cx, draw } = await board();
    view.pressNode("n1", at(10, 10), cx);
    view.released(at(10, 10), cx);
    draw();
    view.pressCorner("n1", "bottom-right", at(260, 140), cx);
    view.moved(at(340, 200), cx);
    view.released(at(340, 200), cx);
    const file = await saved(cx);
    expect(file.nodes.find((node: { id: string }) => node.id === "n1")).toMatchObject({ x: 0, y: 0, width: 344, height: 200 });
  });

  test("a side's handle pulls an arrow onto another card, or into the open where it makes a connected note", async () => {
    const { view, cx } = await board();
    view.pressHandle("n3", "right", at(300, 435), cx);
    view.moved(at(30, 540), cx);
    expect(view.pull.target).toBe("n4");
    view.released(at(30, 540), cx);
    expect(view.sel.edge).toBe("e2");
    view.pressHandle("n4", "right", at(300, 555), cx);
    view.moved(at(700, 600), cx);
    view.released(at(700, 600), cx);
    view.textState.text = "Spec";
    view.finishEditing(cx);
    const file = await saved(cx);
    expect(file.edges.slice(1)).toEqual([
      { id: "e2", fromNode: "n3", fromSide: "right", toNode: "n4", toSide: "left", toEnd: "arrow" },
      { id: "e3", fromNode: "n4", fromSide: "right", toNode: "n5", toSide: "left", toEnd: "arrow" },
    ]);
    expect(file.nodes.at(-1)).toMatchObject({ id: "n5", type: "text", text: "Spec", x: 704, y: 528 });
  });

  test("the Arrow tool pulls from a card's nearest side, and a card never connects to itself", async () => {
    const { view, cx } = await board();
    key(view, cx, "a");
    view.pressNode("n1", at(250, 70), cx);
    view.moved(at(100, 70), cx);
    expect(view.pull.target).toBeNull();
    view.released(at(100, 70), cx);
    expect(view.doc.model.edges).toHaveLength(1);
    view.pressNode("n1", at(250, 70), cx);
    view.moved(at(500, 70), cx);
    view.released(at(500, 70), cx);
    expect(view.doc.model.edges.at(-1)).toMatchObject({ fromNode: "n1", fromSide: "right", toNode: "n2" });
  });

  test("a double-click edits a card's Markdown, a frame's label and an arrow's label", async () => {
    const { view, cx } = await board();
    view.pressNode("n1", at(10, 10, { click_count: 2 }), cx);
    expect(view.editing).toEqual({ kind: "text", id: "n1" });
    expect(view.textState.text).toBe("Auth");
    view.textState.text = "# Auth\nChecks the token";
    key(view, cx, "escape");
    view.pressGroupTitle("g1", at(-30, -50, { click_count: 2 }), cx);
    view.lineState.text = "Sign in";
    view.lineState.emit("submit", cx);
    view.pressEdge("e1", at(340, 70, { click_count: 2 }), cx);
    view.lineState.text = "asks";
    view.lineState.emit("submit", cx);
    const file = await saved(cx);
    expect(file.nodes.find((node: { id: string }) => node.id === "n1").text).toBe("# Auth\nChecks the token");
    expect(file.nodes.find((node: { id: string }) => node.id === "g1").label).toBe("Sign in");
    expect(file.edges[0].label).toBe("asks");
  });

  test("the toolbar colors the selection, turns a card into a shape, duplicates and deletes it", async () => {
    const { view, cx, draw } = await board();
    view.pressNode("n1", at(10, 10), cx);
    view.released(at(10, 10), cx);
    click(byKey(draw(), "canvas-board-toolbar-color-1"), cx);
    click(byKey(draw(), "canvas-board-toolbar-shape-diamond"), cx);
    click(byKey(draw(), "canvas-board-toolbar-duplicate"), cx);
    expect(view.sel.nodes).toEqual(["n5"]);
    click(byKey(draw(), "canvas-board-toolbar-color-none"), cx);
    let file = await saved(cx);
    expect(file.nodes.find((node: { id: string }) => node.id === "n1")).toMatchObject({ color: "1", styleAttributes: { shape: "diamond" }, x: 0 });
    expect(file.nodes.find((node: { id: string }) => node.id === "n5")).toMatchObject({ x: 32, y: 32, styleAttributes: { shape: "diamond" } });
    expect(file.nodes.find((node: { id: string }) => node.id === "n5").color).toBeUndefined();
    key(view, cx, "backspace");
    view.pressNode("n2", at(500, 50), cx);
    view.released(at(500, 50), cx);
    click(byKey(draw(), "canvas-board-toolbar-delete"), cx);
    file = await saved(cx);
    expect(file.nodes.map((node: { id: string }) => node.id)).toEqual(["g1", "n1", "n3", "n4"]);
    expect(file.edges).toEqual([]);
  });

  test("⌘Z takes back the last change and ⇧⌘Z puts it back", async () => {
    const { view, cx } = await board();
    view.pressNode("n2", at(500, 50), cx);
    view.released(at(500, 50), cx);
    key(view, cx, "backspace");
    expect(view.doc.model.nodes.some((node: { id: string }) => node.id === "n2")).toBe(false);
    key(view, cx, "z", { platform: true });
    expect(view.doc.model.nodes.some((node: { id: string }) => node.id === "n2")).toBe(true);
    key(view, cx, "z", { platform: true, shift: true });
    expect(view.doc.model.nodes.some((node: { id: string }) => node.id === "n2")).toBe(false);
  });

  test("the File tool asks for a file and keeps its path from the repository's root; a double-click opens it", async () => {
    const { view, cx } = await board();
    const commands: { name: string; args: unknown }[] = [];
    herdr.run = ((name: string, args: unknown) => commands.push({ name, args })) as never;
    herdr.panes = () => [] as never;
    herdr.pickFiles = (async () => [join(root, "docs/plan.md")]) as never;
    key(view, cx, "i");
    view.pressBoard(at(800, 400), cx);
    await flush();
    const made = view.doc.model.nodes.at(-1);
    expect(made).toMatchObject({ type: "file", file: "docs/plan.md", x: 800, y: 400 });
    view.pressNode(made.id, at(810, 410, { click_count: 2 }), cx);
    expect(commands[0]).toEqual({ name: "layout.select", args: { stack: "views", child: "workspace" } });
    expect(commands[1]).toMatchObject({ name: "pane.split", args: { mod: "markdown", props: { file: join(root, "docs/plan.md") } } });
  });

  test("a double-click on a canvas file card shows that board, and the Link tool asks for its address", async () => {
    const other = join(root, "boards/next.canvas");
    const { view, cx } = await board({ nodes: [{ id: "f", type: "file", file: "boards/next.canvas", x: 0, y: 0, width: 300, height: 70 }], edges: [] });
    view.pressNode("f", at(10, 10, { click_count: 2 }), cx);
    expect(sharedState["canvas.view"]).toMatchObject({ file: other, recent: [other] });
    key(view, cx, "l");
    view.pressBoard(at(400, 400), cx);
    expect(view.editing).toEqual({ kind: "url", id: "n1" });
    view.lineState.text = "https://jsoncanvas.org";
    view.lineState.emit("submit", cx);
    expect(view.doc.model.nodes.at(-1)).toMatchObject({ type: "link", url: "https://jsoncanvas.org" });
  });

  test("a change from outside while one of yours waits asks Keep mine or Take the file's", async () => {
    const { view, cx, draw } = await board();
    view.pressNode("n2", at(500, 50), cx);
    view.released(at(500, 50), cx);
    key(view, cx, "backspace");
    writeBoard({ ...BOARD, nodes: [...BOARD.nodes, { id: "x", type: "text", text: "Theirs", x: 0, y: 900, width: 100, height: 50 }] });
    watches.at(-1)!.resolve([boardFile()]);
    await flush();
    expect(texts(draw())).toContain("The file changed outside while you were editing.");
    click(byKey(draw(), "canvas-take-file"), cx);
    expect(view.doc.model.nodes.map((node: { id: string }) => node.id)).toContain("x");
    expect(view.doc.model.nodes.map((node: { id: string }) => node.id)).toContain("n2");
  });
});

describe("Ask agent", () => {
  const AGENTS = [
    { address: "t7", pane: "p7", space: "s1", space_name: "app", tab: "tb1", tab_name: "1", status: "idle", app: "claude-code", program: { name: "Claude Code" }, title: "Claude Code" },
    { address: "t9", pane: "p9", space: "s1", space_name: "app", tab: "tb1", tab_name: "1", status: "working", app: "codex", program: { name: "Codex" }, title: "Codex" },
  ];

  function withAgents() {
    herdr.agents = () => AGENTS as never;
    herdr.panes = () => [{ pane: "p7", tab: "tb1", cwd: root }, { pane: "p9", tab: "tb1", cwd: "/elsewhere" }] as never;
  }

  test("a selection on the board lights the band's Ask agent, which lists the agents working in the board's repository", async () => {
    withAgents();
    const body = await board();
    const band = await open("bar");
    expect(own(byKey(band.draw(), "canvas-ask"), "opacity").length).toBeGreaterThan(0);
    body.view.pressNode("n1", at(10, 10), body.cx);
    body.view.released(at(10, 10), body.cx);
    body.view.pressNode("n2", at(500, 50, { modifiers: { ...MODS, shift: true } }), body.cx);
    expect(sharedState["canvas.view"].selection).toEqual({ file: boardFile(), nodes: ["n1", "n2"], edges: [] });
    click(byKey(band.draw(), "canvas-ask"), band.cx);
    await flush();
    const popup = overlays.at(-1)!;
    expect(popup).toMatchObject({ mod: "canvas", kind: "popup", props: { role: "agent", space: "s1", folder: root } });
    expect(popup.props.agents.map((agent: { address: string }) => agent.address)).toEqual(["t7"]);
    expect(popup.props.message).toBe('About .nuoh/canvas/flow.canvas: n1 "Auth", n2 "Sessions". ');
  });

  test("picking an agent pastes the question into its terminal without Enter, takes you there and gives the clipboard back", async () => {
    withAgents();
    const commands: { name: string; args: unknown }[] = [];
    herdr.run = ((name: string, args: unknown) => commands.push({ name, args })) as never;
    writeBoard(BOARD);
    const band = await open("bar");
    band.draw();
    const clipboard = { text: "what I had copied" };
    const cx = makeCx({ read_from_clipboard: () => clipboard.text, write_to_clipboard: (text: string) => (clipboard.text = text) });
    const popup = await open("agent", { agents: [{ address: "t7", program: { name: "Claude Code" }, title: "Claude Code", status: "idle" }], message: "About a.canvas: n1. ", space: "s1", folder: root });
    click(byKey(popup.draw(), "canvas-ask-t7"), popup.cx);
    expect(closed).toHaveLength(1);
    band.view.render(cx);
    await flush();
    expect(commands).toEqual([
      { name: "layout.select", args: { stack: "views", child: "workspace" } },
      { name: "pane.focus", args: { terminal: "t7" } },
      { name: "terminal.paste", args: undefined },
    ]);
    expect(clipboard.text).toBe("About a.canvas: n1. ");
    cx.afters.at(-1)!(cx);
    expect(clipboard.text).toBe("what I had copied");
  });

  test("New Claude opens a tab in the repository's space with the question in the clipboard", async () => {
    const commands: { name: string; args: unknown }[] = [];
    herdr.run = ((name: string, args: unknown) => commands.push({ name, args })) as never;
    writeBoard(BOARD);
    const band = await open("bar");
    band.draw();
    const popup = await open("agent", { agents: [], message: "About a.canvas: n1. ", space: "s1", folder: root });
    expect(texts(popup.draw())).toContain("No agent works in this repository yet.");
    click(byKey(popup.draw(), "canvas-ask-new"), popup.cx);
    const cx = makeCx();
    band.view.render(cx);
    await flush();
    expect(commands).toEqual([{ name: "tab.new", args: { space: "s1", folder: root, argv: ["claude"] } }]);
    expect(cx.clipboard).toEqual(["About a.canvas: n1. "]);
    expect(notices.at(-1)).toMatchObject({ title: "Canvas" });
  });
});

describe("opening a canvas from elsewhere", () => {
  test("a Cmd-click on a .canvas path asks the Canvas view to show it", () => {
    const commands: { name: string; args: unknown }[] = [];
    herdr.run = ((name: string, args: unknown) => commands.push({ name, args })) as never;
    expect(handleLink({ link: { kind: "url", raw: "https://x.canvas" }, source: {} })).toBe("pass");
    expect(handleLink({ link: { kind: "file", path: "/r/docs/../flow.canvas" }, source: { pane: "p1" } })).toBe("handled");
    expect(sharedState["canvas.request"]).toMatchObject({ file: "/r/flow.canvas" });
    expect(commands).toEqual([{ name: "layout.select", args: { stack: "views", child: "canvas" } }]);
  });

  test("the board takes a fresh request, shows that file and keeps it in the list as recent", async () => {
    writeBoard(BOARD);
    const ignored = join(root, "docs/plan.canvas");
    mkdirSync(join(root, "docs"), { recursive: true });
    writeFileSync(ignored, JSON.stringify({ nodes: [{ id: "x", type: "text", text: "From docs", x: 0, y: 0, width: 200, height: 80 }], edges: [] }));
    sharedState["canvas.request"] = { file: join(root, "old.canvas"), at: Date.now() - 60 * 1000 };
    const { view, cx, draw } = await open();
    expect(view.doc.file).toBe(boardFile());
    sharedState["canvas.request"] = { file: ignored, at: Date.now() };
    draw();
    await flush();
    draw();
    await flush();
    expect(sharedState["canvas.view"]).toMatchObject({ file: ignored, recent: [ignored] });
    expect(view.doc.file).toBe(ignored);
    expect(texts(draw())).toContain("From docs");
    await view.refreshBoards();
    expect(view.boards.find((one: { file: string }) => one.file === ignored)).toMatchObject({ recent: true, name: "plan" });
    void cx;
  });
});

describe("following the spaces", () => {
  test("a space opened on another repository adds its canvases at once, without waiting for the minute", async () => {
    const other = tempDir();
    mkdirSync(join(other, ".nuoh/canvas"), { recursive: true });
    writeFileSync(join(other, ".nuoh/canvas/plan.canvas"), "{}");
    const exec = herdr.exec;
    herdr.exec = (async (command: string, args: string[], options: { cwd: string }) => (options.cwd === other && args[0] === "rev-parse" ? { code: 0, stdout: `${other}\n${other}/.git\n`, stderr: "" } : exec(command as never, args as never, options as never))) as never;
    writeBoard(BOARD);
    const band = await open("bar");
    band.draw();
    expect(band.view.boards).toHaveLength(1);
    const spaces = herdr.spaces() as unknown as Record<string, unknown>[];
    herdr.spaces = () => [...spaces, { id: "s3", name: "plan", machine: null, folder: other, tabs: [] }] as never;
    band.draw();
    await flush();
    expect(band.view.boards.map((board: { name: string }) => board.name)).toEqual(["flow", "plan"]);
    band.draw();
    await flush();
    expect(gitCalls.filter((args) => args[0] === "ls-files" && args.includes("*.canvas"))).toHaveLength(3);
  });
});

describe("a space's repository", () => {
  test("is the one its terminals are in now, not the one Herdr made the space in", async () => {
    const other = tempDir();
    const exec = herdr.exec;
    herdr.exec = (async (command: string, args: string[], options: { cwd: string }) => (options.cwd === other && args[0] === "rev-parse" ? { code: 0, stdout: `${other}\n${other}/.git\n`, stderr: "" } : exec(command as never, args as never, options as never))) as never;
    herdr.spaces = () => [{ id: "s1", name: "app", machine: null, folder: other, tabs: [{ id: "tb1" }] }] as never;
    herdr.panes = () => [{ pane: "p1", tab: "tb1", cwd: root }] as never;
    const { draw, cx } = await open();
    click(byKey(draw(), "canvas-empty-new"), cx);
    expect(overlays.at(-1)!.props.repos.map((repo: { root: string }) => repo.root)).toEqual([root]);
  });
});

describe("a space's kept folder", () => {
  test("comes first, and Herdr's folder is left out when the space has a folder of its own", async () => {
    const other = tempDir();
    const made = tempDir();
    const exec = herdr.exec;
    const roots = [other, made];
    herdr.exec = (async (command: string, args: string[], options: { cwd: string }) => (roots.includes(options.cwd) && args[0] === "rev-parse" ? { code: 0, stdout: `${options.cwd}\n${options.cwd}/.git\n`, stderr: "" } : exec(command as never, args as never, options as never))) as never;
    herdr.spaces = () => [{ id: "s1", name: "app", machine: null, folder: made, tabs: [{ id: "tb1" }] }] as never;
    herdr.panes = () => [{ pane: "p1", tab: "tb1", cwd: other }] as never;
    sharedState["space.places"] = { s1: root };
    const { draw, cx } = await open();
    click(byKey(draw(), "canvas-empty-new"), cx);
    expect(overlays.at(-1)!.props.repos.map((repo: { root: string }) => repo.root)).toEqual([root, other]);
  });
});

describe("a board that goes away", () => {
  test("deleting the shown board's file shows the next one, and a recent board that is gone leaves the list", async () => {
    writeBoard(BOARD);
    writeBoard(BOARD, "other");
    const recent = join(root, "docs/gone.canvas");
    sharedState["canvas.view"] = { recent: [recent] };
    const { view, cx, draw } = await open();
    expect(view.doc.file).toBe(boardFile());
    expect(view.boards.some((one: { file: string }) => one.file === recent)).toBe(false);
    rmSync(boardFile());
    await view.reread(boardFile(), cx);
    expect(view.doc).toBeNull();
    draw();
    await flush();
    expect(view.doc.file).toBe(boardFile("other"));
    writeBoard(BOARD);
    sharedState["canvas.view"] = { ...sharedState["canvas.view"], file: boardFile(), listed: Date.now() };
    draw();
    await flush();
    draw();
    await flush();
    expect(view.doc.file).toBe(boardFile());
  });

  test("a shown and recent board somewhere it can't be read any more still lets the list load the repositories' boards", async () => {
    writeBoard(BOARD);
    const away = "/private/tmp/run/.nuoh/canvas/login.canvas";
    sharedState["canvas.view"] = { file: away, recent: [away] };
    const { view, draw } = await open();
    draw();
    await flush();
    expect(view.loaded).toBe(true);
    expect(view.boards.map((one: { file: string }) => one.file)).toEqual([boardFile()]);
    expect(view.doc.file).toBe(boardFile());
  });
});

describe("a board as a picture, and a picture on the board", () => {
  let app = "";
  let execs: { command: string; args: string[] }[] = [];
  let drafts: string[] = [];
  let clipboard: { kind: "png" | "tiff" | "none"; bytes: string } = { kind: "none", bytes: "" };
  let sipsFails = false;
  const sha = (text: string) => createHash("sha256").update(text).digest("hex");
  const shows = (node: Node, picture: string) => walk(node).some((one) => calls(one, "image")[0] === picture);

  beforeEach(() => {
    app = tempDir();
    execs = [];
    drafts = [];
    clipboard = { kind: "none", bytes: "" };
    sipsFails = false;
    herdr.appHome = () => app;
    herdr.home = () => "/Users/someone";
    const git = herdr.exec;
    herdr.exec = (async (command: string, args: string[], options: { cwd: string }) => {
      const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
      execs.push({ command, args });
      if (command === "osascript") {
        if (clipboard.kind === "none") return ok("none\n");
        writeFileSync(`${args.at(-1)}.${clipboard.kind}`, clipboard.bytes);
        return ok(`${clipboard.kind}\n`);
      }
      if (command === "shasum") return existsSync(args[2]) ? ok(`${sha(readFileSync(args[2], "utf8"))}  ${args[2]}\n`) : { code: 1, stdout: "", stderr: `shasum: ${args[2]}: No such file or directory\n` };
      if (command === "sips" && args[0] === "-g") return ok(`${args.at(-1)}\n  pixelWidth: 1600\n  pixelHeight: 800\n  dpiWidth: 144.000\n  dpiHeight: 144.000\n`);
      if (command === "sips") {
        if (sipsFails) return { code: 13, stdout: "", stderr: "Error: Cannot extract image from file.\nError 13: an unknown error occurred\n" };
        const input = readFileSync(args[args.indexOf("--out") - 1], "utf8");
        drafts.push(input);
        writeFileSync(args.at(-1)!, `PNG of ${input}`);
        return ok();
      }
      if (command === "cp") {
        copyFileSync(args[0], args[1]);
        return ok();
      }
      if (command === "rm") {
        rmSync(args[1], { force: true });
        return ok();
      }
      if (command === "base64") return existsSync(args[1]) ? ok(`${readFileSync(args[1]).toString("base64")}\n`) : { code: 1, stdout: "", stderr: "No such file\n" };
      return git(command as never, args as never, options as never);
    }) as never;
  });

  function exportNow(kind: string, at = Date.now()) {
    sharedState["canvas.view"] = { ...sharedState["canvas.view"], export: { file: boardFile(), kind, at } };
  }

  test("Export in the band offers SVG and PNG, and SVG writes the board beside it, with a toast that says where", async () => {
    writeBoard(BOARD);
    const band = await open("bar");
    click(byKey(band.draw(), "canvas-export"), band.cx);
    const popup = overlays.at(-1)!;
    expect(popup).toMatchObject({ mod: "canvas", kind: "popup", width: 320, height: 156, props: { role: "export", file: boardFile() } });
    const menu = await open("export", popup.props);
    expect(texts(menu.draw())).toEqual(expect.arrayContaining(["EXPORT THIS CANVAS", "Export SVG", "flow.svg, beside the board", "Export PNG", "flow.png, at twice the size"]));
    click(byKey(menu.draw(), "canvas-export-svg"), menu.cx);
    expect(closed).toHaveLength(1);
    band.draw();
    await flush();
    const svg = readFileSync(join(root, ".nuoh/canvas/flow.svg"), "utf8");
    expect(svg).toStartWith('<svg xmlns="http://www.w3.org/2000/svg" width="840" height="730" viewBox="-80 -100 840 730"');
    expect(svg).toEqual(expect.stringContaining(">Auth<"));
    expect(svg).toEqual(expect.stringContaining(">calls<"));
    expect(notices.at(-1)).toEqual({ title: "Canvas", body: "Saved .nuoh/canvas/flow.svg, beside the board.", level: "success" });
    expect(readdirSync(join(app, "data/canvas"))).toEqual([]);
  });

  test("PNG goes through sips at twice the size with an image node's picture inside, and a failure says why", async () => {
    writeBoard({ ...BOARD, nodes: [...BOARD.nodes, { id: "p", type: "file", file: ".nuoh/canvas/shot.png", x: 400, y: 400, width: 320, height: 160 }] });
    writeFileSync(join(root, ".nuoh/canvas/shot.png"), "PIXELS");
    const band = await open("bar");
    band.draw();
    exportNow("png");
    band.draw();
    await flush();
    const sips = execs.find((one) => one.command === "sips")!;
    expect(sips.args.slice(0, 9)).toEqual(["-s", "format", "png", "-s", "dpiWidth", "144", "-s", "dpiHeight", "144"]);
    expect(sips.args.at(-1)).toBe(join(root, ".nuoh/canvas/flow.png"));
    expect(drafts[0]).toStartWith('<svg xmlns="http://www.w3.org/2000/svg" width="1680" height="1460" viewBox="-80 -100 840 730"');
    expect(drafts[0]).toEqual(expect.stringContaining(`href="data:image/png;base64,${Buffer.from("PIXELS").toString("base64")}"`));
    expect(readFileSync(join(root, ".nuoh/canvas/flow.png"), "utf8")).toStartWith("PNG of <svg");
    expect(notices.at(-1)).toMatchObject({ body: "Saved .nuoh/canvas/flow.png, beside the board.", level: "success" });
    sipsFails = true;
    exportNow("png", Date.now() + 1);
    band.draw();
    await flush();
    expect(notices.at(-1)).toEqual({ title: "Canvas", body: "Could not export PNG: Error: Cannot extract image from file.", level: "error" });
    expect(readdirSync(join(app, "data/canvas"))).toEqual([]);
  });

  test("⌘V with an image in the clipboard saves it beside the board by its hash and adds a file node that shows it, at the pointer", async () => {
    clipboard = { kind: "png", bytes: "SCREENSHOT" };
    const { view, cx, draw } = await board();
    view.moved(at(300, 200, { pressed_button: undefined }), cx);
    view.order("paste", cx);
    await flush();
    const name = `${sha("SCREENSHOT").slice(0, 16)}.png`;
    expect(readFileSync(join(root, ".nuoh/canvas", name), "utf8")).toBe("SCREENSHOT");
    expect(readFileSync(join(app, "data/canvas/images", name), "utf8")).toBe("SCREENSHOT");
    expect(readdirSync(join(app, "data/canvas"))).toEqual(["images"]);
    const made = view.doc.model.nodes.at(-1);
    expect(made).toMatchObject({ type: "file", file: `.nuoh/canvas/${name}`, x: -16, y: 40, width: 640, height: 320 });
    expect(view.sel.nodes).toEqual([made.id]);
    expect(shows(byKey(draw(), `canvas-card-${made.id}`), `data/canvas/images/${name}`)).toBe(true);
    const file = await saved(cx);
    expect(file.nodes.at(-1)).toMatchObject({ type: "file", file: `.nuoh/canvas/${name}` });
  });

  test("a TIFF in the clipboard becomes a PNG first, and with the pointer off the board the picture goes to the view's centre", async () => {
    clipboard = { kind: "tiff", bytes: "TIFFDATA" };
    const { view, cx } = await board();
    key(view, cx, "v", { platform: true });
    await flush();
    expect(execs.find((one) => one.command === "sips" && one.args[0] === "-s")!.args.slice(0, 3)).toEqual(["-s", "format", "png"]);
    const name = `${sha("PNG of TIFFDATA").slice(0, 16)}.png`;
    expect(view.doc.model.nodes.at(-1)).toMatchObject({ type: "file", file: `.nuoh/canvas/${name}`, x: 280, y: 240 });
    expect(readdirSync(join(app, "data/canvas"))).toEqual(["images"]);
  });

  test("with only text in the clipboard ⌘V adds a note with it, and while a card is edited the paste is left to its field", async () => {
    const { view, cx } = await board();
    const text = makeCx({ read_from_clipboard: () => "Pasted idea\n" });
    view.order("paste", text);
    await flush();
    expect(view.doc.model.nodes.at(-1)).toMatchObject({ type: "text", text: "Pasted idea", x: 472, y: 328 });
    view.pressNode("n1", at(10, 10, { click_count: 2 }), cx);
    expect(view.typing).toBe(true);
    execs = [];
    view.pastedAt = 0;
    view.order("paste", text);
    key(view, text, "v", { platform: true });
    await flush();
    expect(execs.filter((one) => one.command === "osascript")).toEqual([]);
  });

  test("an image file node put there by someone else shows its picture through a copy in the mod's data folder; a missing one says Not found", async () => {
    writeFileSync(join(root, "diagram.png"), "DIAGRAM");
    const { draw } = await board({ nodes: [{ id: "i", type: "file", file: "diagram.png", x: 0, y: 0, width: 320, height: 200 }, { id: "j", type: "file", file: "gone.png", x: 0, y: 300, width: 320, height: 200 }], edges: [] });
    await flush();
    const name = `${sha("DIAGRAM").slice(0, 16)}.png`;
    expect(readFileSync(join(app, "data/canvas/images", name), "utf8")).toBe("DIAGRAM");
    const shown = draw();
    expect(shows(byKey(shown, "canvas-card-i"), `data/canvas/images/${name}`)).toBe(true);
    expect(texts(byKey(shown, "canvas-card-j"))).toEqual(["gone.png", "Not found"]);
  });
});
