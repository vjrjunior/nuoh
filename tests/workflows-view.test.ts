import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { byKey, calls, click, find, flush, herdr, makeCx, type Node, own, painted, svgs, texts } from "./app-mocks";
import { removeTempDirs, tempDir, workflowTree } from "./helpers";

const { default: Workflows } = await import("../mods/workflows/main.js");

const REPO = "/repo";
const BUN = "/bin/bun";
const FLOW = {
  title: "Flow",
  inputs: { task: { label: "Task", required: true } },
  nodes: [
    { id: "start", start: {}, at: [0, 0] },
    { id: "implement", agent: ["claude"], task: "Do {{input.task}}", at: [400, 0] },
    { id: "ship", approve: "Ship {{input.task}}?", at: [800, 0] },
  ],
  edges: [
    { from: "start", to: "implement" },
    { from: "implement", to: "ship" },
  ],
};
const MODS = { shift: false, control: false, alt: false, platform: false, function: false };

let dirs = { workflows: "", runs: "" };
let execs: string[][] = [];
let answer: (args: string[]) => { code: number; stdout: string; stderr: string } = () => ({ code: 0, stdout: "{}", stderr: "" });
let terminalsNow: Record<string, unknown>[] = [];
let commands: { name: string; args: unknown }[] = [];
let overlays: Record<string, any>[] = [];
let closed: string[] = [];
let notices: Record<string, unknown>[] = [];
let sharedState: Record<string, unknown> = {};

function writeWorkflow(name: string, value: unknown) {
  writeFileSync(join(dirs.workflows, `${name}.json`), typeof value === "string" ? value : JSON.stringify(value));
}

function readWorkflow(name: string) {
  return JSON.parse(readFileSync(join(dirs.workflows, `${name}.json`), "utf8"));
}

function walkImages(node: Node): string[] {
  return [...own(node, "image").map(([path]) => path as string), ...node.kids.flatMap(walkImages)];
}

function writeRun(id: string, value: Record<string, unknown>) {
  mkdirSync(join(dirs.runs, id), { recursive: true });
  writeFileSync(join(dirs.runs, id, "run.json"), JSON.stringify({ id, workflow: "flow", number: Number(id.split("-").pop()), created: Date.now(), inputs: { task: "login" }, space: "s1", steps: [], ...value }));
}

function at(x: number, y: number, extra: Record<string, unknown> = {}) {
  return { position: { x, y }, bounds: { x: 0, y: 0, width: 1200, height: 800 }, pressed_button: "left", click_count: 1, modifiers: MODS, ...extra };
}

function press(node: Node, event: unknown, cx: unknown, button = "left") {
  for (const handler of node.handlers[`down:${button}`] ?? []) handler(event, cx);
}

beforeEach(() => {
  const root = tempDir();
  dirs = { workflows: join(root, "workflows"), runs: join(root, "runs") };
  mkdirSync(dirs.workflows, { recursive: true });
  mkdirSync(dirs.runs, { recursive: true });
  execs = [];
  commands = [];
  overlays = [];
  closed = [];
  notices = [];
  terminalsNow = [];
  sharedState = {};
  painted.length = 0;
  answer = () => ({ code: 0, stdout: "{}", stderr: "" });
  herdr.theme = () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? `t.${prop}` : undefined) });
  herdr.checking = () => false;
  herdr.props = () => null;
  herdr.settings = () => ({ zoom: 1 }) as never;
  herdr.window = () => ({ visible: true });
  herdr.shared = ((key: string) => sharedState[key]) as never;
  herdr.setShared = ((key: string, value: unknown) => {
    sharedState[key] = JSON.parse(JSON.stringify(value));
  }) as never;
  herdr.watchFolder = () => Object.assign(new Promise(() => {}), { cancel() {} });
  herdr.readTextFile = (async (path: string) => (existsSync(path) ? Bun.file(path).text() : null)) as never;
  herdr.writeTextFile = (async (path: string, text: string, expected: string | null) => {
    const now = existsSync(path) ? readFileSync(path, "utf8") : null;
    if (now !== expected) throw new Error("the file changed");
    writeFileSync(path, text);
    return null;
  }) as never;
  herdr.terminals = () => terminalsNow as never;
  herdr.spaces = () => [{ id: "s1", name: "app", machine: null, folder: "/home/me/app" }, { id: "s2", name: "vps", machine: "vps", folder: "/srv" }, { id: "s3", name: "api", machine: null, folder: "/home/me/x" }] as never;
  herdr.panes = () => [] as never;
  herdr.home = () => "/home/me";
  herdr.focused = () => ({ space: "s3" }) as never;
  herdr.run = ((name: string, args: unknown) => commands.push({ name, args })) as never;
  herdr.openOverlay = ((spec: Record<string, any>) => overlays.push(spec)) as never;
  herdr.closeOverlay = ((id: string) => closed.push(id)) as never;
  herdr.notify = ((notice: Record<string, unknown>) => notices.push(notice)) as never;
  herdr.knownAgents = (async () => [{ name: "Codex", installed: false, run: ["codex"] }, { name: "Claude Code", installed: true, run: ["claude"] }]) as never;
  herdr.exec = (async (command: string, args: string[]) => {
    expect(command).toBe(BUN);
    expect(args[0]).toBe(`${REPO}/scripts/workflow.ts`);
    const rest = args.slice(1);
    execs.push(rest);
    if (rest[0] === "paths") return { code: 0, stdout: JSON.stringify(dirs), stderr: "" };
    return answer(rest);
  }) as never;
});

afterEach(removeTempDirs);

async function open(role = "body", extra: Record<string, unknown> = {}) {
  const view = new Workflows();
  const cx = makeCx();
  view.init({ role, repo: REPO, bun: BUN, ...extra }, cx);
  await flush();
  if (role === "body") {
    view.resized?.({ width: 1200, height: 800 }, cx);
    if (view.doc) view.camera = { x: 0, y: 0, z: 1 };
  }
  return { view, cx, draw: () => view.render(cx) };
}

async function saved(cx: ReturnType<typeof makeCx>) {
  const save = cx.afters.at(-1);
  expect(save).toBeDefined();
  save!(cx);
  await flush();
}

const bezierPaths = () => painted.filter((one) => one.path.ops.some(([op]) => op === "cubic_bezier_to"));

describe("the canvas", () => {
  test("without workflows it starts a blank one or has an agent write one", async () => {
    const { draw, cx, view } = await open();
    expect(texts(draw())).toContain("No workflows yet");
    click(byKey(draw(), "workflows-empty-agent"), cx);
    await flush();
    expect(commands[0]).toMatchObject({ name: "tab.new", args: { space: "s3", name: "New workflow", folder: dirs.workflows, argv: ["claude"] } });
    expect((commands[0].args as { task: string }).task).toContain(`${BUN} ${REPO}/scripts/workflow.ts format`);
    answer = (args) => (args[0] === "templates" ? { code: 0, stdout: "[]", stderr: "" } : { code: 0, stdout: "{}", stderr: "" });
    click(byKey(draw(), "workflows-empty-blank"), cx);
    await flush();
    expect(overlays.at(-1)).toMatchObject({ kind: "popup", props: { role: "new", templates: [], here: "~/x" } });
    writeWorkflow("new-workflow", { title: "New workflow", inputs: {}, nodes: [{ id: "start", start: {}, at: [0, 0] }], edges: [] });
    sharedState["workflows.view"] = { workflow: "new-workflow", run: "newest" };
    await view.load();
    view.openDoc();
    expect(find(draw(), (node) => node.key === "workflows-node-start")).not.toBeNull();
  });

  test("draws each step as a node and each connection as a curve, with the bars under them", async () => {
    writeWorkflow("flow", FLOW);
    const { draw } = await open();
    const tree = draw();
    for (const id of ["start", "implement", "ship"]) expect(find(tree, (node) => node.key === `workflows-node-${id}`)).not.toBeNull();
    expect(bezierPaths().flatMap((one) => one.path.ops.filter(([op]) => op === "cubic_bezier_to"))).toHaveLength(2);
    expect(texts(tree)).toContain("Claude Code");
    expect(texts(tree)).toContain("100%");
    expect(find(tree, (node) => node.key === "workflows-canvas-bar-add")).not.toBeNull();
    expect(find(tree, (node) => node.key === "workflows-port-dot-implement-in")).not.toBeNull();
    expect(find(tree, (node) => node.key === "workflows-port-dot-start-in")).toBeNull();
  });

  test("a chosen run paints its nodes and the Runs drawer lists the runs, newest first", async () => {
    writeWorkflow("flow", FLOW);
    writeRun("flow-1", { status: "done", ended: Date.now(), steps: [{ id: "start", status: "done" }] });
    writeRun("flow-2", { status: "running", runner: "t9", steps: [{ id: "start", status: "done" }, { id: "implement", status: "running", terminal: "t10", started: Date.now() }] });
    terminalsNow = [{ address: "t9", labels: { "nuoh.workflow": "flow-2" } }, { address: "t10", labels: { "nuoh.workflow": "flow-2:implement" } }];
    sharedState["workflows.view"] = { drawer: true };
    const { draw, cx } = await open();
    const tree = draw();
    expect(texts(byKey(tree, "workflows-node-implement"))).toContain("Working");
    const rows = texts(byKey(tree, "workflows-drawer-rows"));
    expect(rows.indexOf("#2 · Running")).toBeLessThan(rows.indexOf("#1 · Done"));
    click(byKey(draw(), "workflows-show-implement"), cx);
    expect(commands.at(-1)).toEqual({ name: "pane.focus", args: { terminal: "t10" } });
    click(byKey(draw(), "workflows-run-flow-1"), cx);
    expect(sharedState["workflows.view"]).toMatchObject({ run: "flow-1" });
    expect(texts(byKey(draw(), "workflows-node-implement"))).not.toContain("Working");
  });

  test("a run at its gate is approved or rejected on the node", async () => {
    writeWorkflow("flow", FLOW);
    writeRun("flow-1", { status: "approval", runner: "t9", steps: [{ id: "implement", status: "done", output: "Did it" }, { id: "ship", status: "approval" }] });
    terminalsNow = [{ address: "t9", labels: { "nuoh.workflow": "flow-1" } }];
    const { draw, cx } = await open();
    expect(texts(byKey(draw(), "workflows-node-implement"))).toContain("Did it");
    expect(texts(byKey(draw(), "workflows-node-ship"))).toContain("Needs you");
    click(byKey(draw(), "workflows-approve-ship"), cx);
    await flush();
    expect(execs.at(-1)).toEqual(["approve", "flow-1", "--node", "ship"]);
    click(byKey(draw(), "workflows-reject-ship"), cx);
    await flush();
    expect(execs.at(-1)).toEqual(["reject", "flow-1", "--node", "ship"]);
  });

  test("a command that fails says why in a toast", async () => {
    writeWorkflow("flow", FLOW);
    writeRun("flow-1", { status: "approval", runner: "t9", steps: [{ id: "ship", status: "approval" }] });
    terminalsNow = [{ address: "t9", labels: { "nuoh.workflow": "flow-1" } }];
    answer = () => ({ code: 1, stdout: "", stderr: "workflow: flow-1 is not at a gate\n" });
    const { draw, cx } = await open();
    click(byKey(draw(), "workflows-approve-ship"), cx);
    await flush();
    expect(notices).toEqual([{ title: "Workflow", body: "flow-1 is not at a gate", level: "error" }]);
  });

  test("a file that isn't a graph offers an agent to fix it; one with problems is drawn with them", async () => {
    writeWorkflow("broken", "{");
    const first = await open();
    expect(texts(first.draw())).toContain("broken.json can't be drawn");
    click(byKey(first.draw(), "workflows-fix"), first.cx);
    await flush();
    expect(commands[0].args).toMatchObject({ name: "Edit broken" });
    writeWorkflow("broken", { nodes: [{ id: "start", start: {}, at: [0, 0] }, { id: "a", run: [], at: [400, 0] }], edges: [] });
    const second = await open();
    expect(texts(second.draw())).toContain('step "a": run must be a list like ["bun", "test"]');
    click(byKey(second.draw(), "workflows-start-start"), second.cx);
    expect(overlays).toEqual([]);
  });

  test("Run workflow opens the run popup with the inputs and a height for this machine's spaces", async () => {
    writeWorkflow("flow", FLOW);
    const { draw, cx } = await open();
    click(byKey(draw(), "workflows-start-start"), cx);
    expect(overlays[0]).toMatchObject({ mod: "workflows", kind: "dialog", width: 440, props: { role: "run", workflow: "flow", title: "Flow", repo: REPO, bun: BUN, from: null, only: null, inputs: [{ name: "task", label: "Task", required: true, value: "" }] } });
    expect(overlays[0].height).toBeGreaterThan(200);
  });

  test("Run step and Run from here reuse the last run's inputs, or ask for them before the first", async () => {
    writeWorkflow("flow", FLOW);
    const fresh = await open();
    click(byKey(fresh.draw(), "workflows-step-implement"), fresh.cx);
    expect(overlays[0].props).toMatchObject({ role: "run", only: "implement", from: null });
    writeRun("flow-1", { status: "done", ended: Date.now(), steps: [{ id: "implement", status: "done", output: "ok" }] });
    const { draw, cx, view } = await open();
    click(byKey(draw(), "workflows-step-implement"), cx);
    await flush();
    expect(execs.at(-1)).toEqual(["run", "flow", "--only", "implement", "--json"]);
    press(byKey(draw(), "workflows-place-ship"), at(810, 10), cx, "right");
    expect(view.menu).toMatchObject({ kind: "context", node: "ship" });
    click(byKey(draw(), "workflows-ctx-from"), cx);
    await flush();
    expect(execs.at(-1)).toEqual(["run", "flow", "--from", "ship", "--json"]);
  });

  test("starts no work while Herdr checks it", async () => {
    herdr.checking = () => true;
    await open();
    expect(execs).toEqual([]);
  });

  test("30 nodes render well inside a frame", async () => {
    const nodes = [{ id: "start", start: {}, at: [0, 0] }, ...Array.from({ length: 29 }, (_, i) => ({ id: `s${i}`, agent: ["claude"], task: `Step ${i}`, at: [((i % 6) + 1) * 400, Math.floor(i / 6) * 320] }))];
    const edges = nodes.slice(1).map((node, i) => ({ from: nodes[i].id, to: node.id }));
    writeWorkflow("big", { title: "Big", nodes, edges });
    const { draw } = await open();
    draw();
    const started = performance.now();
    for (let i = 0; i < 5; i += 1) draw();
    expect((performance.now() - started) / 5).toBeLessThan(15);
  });
});

describe("editing on the canvas", () => {
  test("typing in a node's field saves the file after a pause, keeping the format", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx } = await open();
    const task = view.field("implement", "task");
    task.set_value("Do {{input.task}} now");
    task.emit("change", cx);
    expect(view.doc.dirty).toBe(true);
    await saved(cx);
    const file = readFileSync(join(dirs.workflows, "flow.json"), "utf8");
    expect(JSON.parse(file).nodes[1].task).toBe("Do {{input.task}} now");
    expect(file).toContain('"at": [400, 0]');
    expect(view.doc.dirty).toBe(false);
  });

  test("dragging a node moves it on an 8px grid; undo puts it back", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    press(byKey(draw(), "workflows-place-ship"), at(810, 10), cx);
    view.moved(at(812, 11), cx);
    expect(view.drag.moved).toBe(false);
    view.moved(at(913, 61), cx);
    expect(view.dragging("ship")).toEqual({ x: 903, y: 46 });
    view.released(at(913, 61), cx);
    await saved(cx);
    expect(readWorkflow("flow").nodes[2].at).toEqual([904, 46]);
    view.key({ key: "z", modifiers: { ...MODS, platform: true } }, cx);
    expect(view.doc.workflow.nodes[2].at).toEqual([800, 0]);
    view.key({ key: "z", modifiers: { ...MODS, platform: true, shift: true } }, cx);
    expect(view.doc.workflow.nodes[2].at).toEqual([904, 46]);
  });

  test("pulling a connection into the open adds a node there, connected", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    press(byKey(draw(), "workflows-port-dot-ship-out"), at(1100, 46), cx);
    view.moved(at(1300, 300), cx);
    expect(bezierPaths().length).toBeGreaterThan(0);
    view.released(at(1300, 300), cx);
    expect(view.menu).toMatchObject({ kind: "add", link: { from: "ship", branch: null } });
    click(byKey(draw(), "workflows-add-agent"), cx);
    expect(view.doc.workflow.nodes.at(-1)).toMatchObject({ id: "agent", agent: ["claude"], at: [1304, 256] });
    expect(view.doc.workflow.edges.at(-1)).toEqual({ from: "ship", to: "agent" });
    expect(view.sel.node).toBe("agent");
  });

  test("a connection the graph can't take is refused with the reason, and nothing changes", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    press(byKey(draw(), "workflows-port-dot-implement-out"), at(700, 46), cx);
    view.moved(at(500, 80), cx);
    expect(texts(draw())).toContain("A node cannot connect to itself");
    view.released(at(500, 80), cx);
    press(byKey(draw(), "workflows-port-dot-start-out"), at(300, 46), cx);
    view.moved(at(450, 60), cx);
    expect(texts(draw())).toContain("Already connected");
    view.released(at(450, 60), cx);
    expect(view.doc.workflow.edges).toEqual(FLOW.edges);
    expect(view.menu).toBeNull();
  });

  test("a connection back is a loop with a max the badge changes", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    press(byKey(draw(), "workflows-port-dot-ship-out"), at(1100, 46), cx);
    view.moved(at(450, 60), cx);
    view.released(at(450, 60), cx);
    expect(view.doc.workflow.edges.at(-1)).toEqual({ from: "ship", to: "implement", max: 3 });
    expect(view.sel.edge).toBe(2);
    expect(texts(draw())).toContain("up to 3×");
    click(byKey(draw(), "workflows-loop-badge-2-more"), cx);
    expect(view.doc.workflow.edges[2].max).toBe(4);
    click(byKey(draw(), "workflows-loop-badge-2-less"), cx);
    click(byKey(draw(), "workflows-loop-badge-2-less"), cx);
    expect(view.doc.workflow.edges[2].max).toBe(2);
  });

  test("Delete takes the selected node and its connections; the toolbar duplicates", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    press(byKey(draw(), "workflows-place-implement"), at(410, 10), cx);
    view.released(at(410, 10), cx);
    click(byKey(draw(), "workflows-node-toolbar-duplicate"), cx);
    expect(view.doc.workflow.nodes.at(-1)).toMatchObject({ id: "implement-2", at: [432, 32] });
    expect(view.sel.node).toBe("implement-2");
    view.key({ key: "backspace", modifiers: MODS }, cx);
    expect(view.doc.workflow.nodes.map((node: { id: string }) => node.id)).toEqual(["start", "implement", "ship"]);
    view.select(["implement"]);
    view.key({ key: "delete", modifiers: MODS }, cx);
    expect(view.doc.workflow.edges).toEqual([]);
    view.key({ key: "z", modifiers: { ...MODS, platform: true } }, cx);
    expect(view.doc.workflow.edges).toEqual(FLOW.edges);
  });

  test("Cmd-D and the zoom keys come as the mod's own commands, since Herdr binds them globally", async () => {
    writeWorkflow("flow", FLOW);
    const commandsIn = ["duplicate", "zoom-in"];
    herdr.nextCommand = (() => (commandsIn.length ? Promise.resolve(commandsIn.shift()) : new Promise(() => {}))) as never;
    const { view, cx } = await open();
    expect(view.doc.workflow.nodes.at(-1).id).toBe("ship");
    view.select(["implement"]);
    view.order("duplicate", cx);
    expect(view.doc.workflow.nodes.at(-1)).toMatchObject({ id: "implement-2" });
    view.order("zoom-out", cx);
    expect(view.camera.z).toBeCloseTo(1 / 1.2);
    view.field("implement", "task").emit("focus", cx);
    view.order("duplicate", cx);
    expect(view.doc.workflow.nodes).toHaveLength(4);
    herdr.nextCommand = undefined as never;
  });

  test("keys don't edit the graph while a field has the keyboard", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx } = await open();
    view.select(["implement"]);
    view.field("implement", "task").emit("focus", cx);
    view.key({ key: "backspace", modifiers: MODS }, cx);
    expect(view.doc.workflow.nodes).toHaveLength(3);
    view.field("implement", "task").emit("blur", cx);
    view.handle = { focus() {}, is_focused: () => false };
    view.key({ key: "backspace", modifiers: MODS }, cx);
    expect(view.doc.workflow.nodes).toHaveLength(3);
    view.handle = { focus() {}, is_focused: () => true };
    view.key({ key: "backspace", modifiers: MODS }, cx);
    expect(view.doc.workflow.nodes).toHaveLength(2);
  });

  test("the agent picker lists the installed agents first and sets the program", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    click(byKey(draw(), "workflows-agent-implement-agent"), cx);
    const menu = texts(byKey(draw(), "workflows-agent-menu"));
    expect(menu.indexOf("Claude Code")).toBeLessThan(menu.indexOf("Codex"));
    click(byKey(draw(), "workflows-pick-Codex"), cx);
    expect(view.doc.workflow.nodes[1].agent).toEqual(["codex"]);
    const model = view.field("implement", "model");
    model.set_value("gpt-5");
    model.emit("change", cx);
    expect(view.doc.workflow.nodes[1].agent).toEqual(["codex", "--model", "gpt-5"]);
  });

  test("outputs are edited in place: a notify's level, a file's mode, a comment's target from GitHub and the extras'", async () => {
    const OUT = {
      title: "Out",
      nodes: [
        { id: "start", start: {}, at: [0, 0] },
        { id: "brief", run: ["echo", "hi"], at: [400, 0] },
        { id: "tell", notify: "{{brief.output}}", at: [800, 0] },
        { id: "save", write: "~/notes/x.md", text: "{{brief.output}}", at: [800, 300] },
        { id: "post", comment: "github", on: "42", text: "Done", at: [800, 600] },
      ],
      edges: [{ from: "start", to: "brief" }, ...["tell", "save", "post"].map((to) => ({ from: "brief", to }))],
    };
    writeWorkflow("out", OUT);
    const targets = [{ name: "github", label: "GitHub", icon: "github" }, { name: "tasks", label: "Tasks", icon: "square-kanban" }];
    herdr.exec = (async (_command: string, args: string[]) => {
      const rest = args.slice(1);
      execs.push(rest);
      return rest[0] === "paths" ? { code: 0, stdout: JSON.stringify({ ...dirs, targets }), stderr: "" } : answer(rest);
    }) as never;
    const { view, cx, draw } = await open();
    const tree = draw();
    for (const id of ["tell", "save", "post"]) {
      expect(find(tree, (node) => node.key === `workflows-port-dot-${id}-in`)).not.toBeNull();
      expect(find(tree, (node) => node.key === `workflows-port-dot-${id}-out`)).toBeNull();
    }
    expect(view.field("tell", "title")).not.toBeNull();
    expect(view.field("save", "text")).not.toBeNull();
    click(byKey(draw(), "workflows-level-tell-warning"), cx);
    expect(view.doc.workflow.nodes[2].level).toBe("warning");
    click(byKey(draw(), "workflows-mode-save-append"), cx);
    expect(view.doc.workflow.nodes[3].mode).toBe("append");
    expect(texts(byKey(draw(), "workflows-target-post"))).toContain("GitHub");
    click(byKey(draw(), "workflows-target-post-agent"), cx);
    expect(texts(byKey(draw(), "workflows-target-menu"))).toEqual(["GitHub", "Tasks"]);
    click(byKey(draw(), "workflows-target-pick-tasks"), cx);
    expect(view.doc.workflow.nodes[4].comment).toBe("tasks");
    const on = view.field("post", "on");
    on.set_value("CU-7");
    on.emit("change", cx);
    expect(view.doc.workflow.nodes[4].on).toBe("CU-7");
    await saved(cx);
    expect(readWorkflow("out").nodes[4]).toEqual({ id: "post", comment: "tasks", on: "CU-7", text: "Done", at: [800, 600] });
  });

  test("triggers are edited on their nodes, say when they run next, and Run now starts one", async () => {
    const TRIG = {
      title: "Brief",
      inputs: { task: { label: "Task", required: true } },
      nodes: [
        { id: "start", start: {}, at: [0, 0] },
        { id: "morning", schedule: { at: ["09:00"], days: ["mon", "tue", "wed", "thu", "fri"] }, folder: "~/app", inputs: { task: "brief" }, at: [0, 300] },
        { id: "hook", webhook: { secret: "abcdefghijklmnop" }, folder: "~/app", at: [0, 700] },
        { id: "after", event: { on: ["done"] }, folder: "~/app", inputs: { task: "x" }, at: [0, 1100] },
        { id: "drop", file: { folder: "~/Downloads", match: "*.pdf" }, folder: "~/app", inputs: { task: "y" }, at: [0, 1500] },
        { id: "say", run: ["echo", "{{input.task}}"], at: [400, 300] },
      ],
      edges: ["start", "morning", "hook", "after", "drop"].map((from) => ({ from, to: "say" })),
    };
    writeWorkflow("brief", TRIG);
    herdr.home = () => "/home/me";
    herdr.spaces = () => [{ id: "s1", name: "app", machine: null, folder: "/home/me/app" }, { id: "s3", name: "api", machine: null, folder: "/home/me/api" }] as never;
    herdr.pickFolder = (async () => "/home/me/Inbox") as never;
    sharedState["workflows.triggers"] = { "brief/morning": { missed: 3, at: 1 } };
    herdr.exec = (async (_command: string, args: string[]) => {
      const rest = args.slice(1);
      execs.push(rest);
      return rest[0] === "paths" ? { code: 0, stdout: JSON.stringify({ ...dirs, port: 7781 }), stderr: "" } : answer(rest);
    }) as never;
    const { view, cx, draw } = await open();
    const tree = draw();
    for (const id of ["morning", "hook", "after", "drop"]) {
      expect(find(tree, (node) => node.key === `workflows-port-dot-${id}-in`)).toBeNull();
      expect(find(tree, (node) => node.key === `workflows-port-dot-${id}-out`)).not.toBeNull();
    }
    expect(texts(byKey(tree, "workflows-node-morning"))).toContain("Missed 3");
    expect(texts(byKey(tree, "workflows-line-morning"))).toEqual(["Missed 3 runs while Herdr was closed"]);
    expect(texts(byKey(tree, "workflows-space-morning"))).toContain("app");
    expect(texts(byKey(tree, "workflows-url-hook"))).toContain("http://127.0.0.1:7781/hook/brief/abcdefghijklmnop");

    click(byKey(draw(), "workflows-now-morning"), cx);
    await flush();
    expect(execs.at(-1)).toEqual(["run", "brief", "--trigger", "morning", "--event", "{}", "--json"]);
    expect(sharedState["workflows.triggers"]).toEqual({});
    expect(texts(byKey(draw(), "workflows-line-morning"))[0]).toMatch(/^Next run · /);

    click(byKey(draw(), "workflows-day-morning-sat"), cx);
    expect(view.doc.workflow.nodes[1].schedule.days).toEqual(["mon", "tue", "wed", "thu", "fri", "sat"]);
    const times = view.field("morning", "schedule.at");
    times.set_value("08:00, 13:30");
    times.emit("change", cx);
    expect(view.doc.workflow.nodes[1].schedule.at).toEqual(["08:00", "13:30"]);
    click(byKey(draw(), "workflows-every-morning-every"), cx);
    expect(view.doc.workflow.nodes[1].schedule).toEqual({ every: "1h" });
    expect(view.field("morning", "schedule.every")).not.toBeNull();
    const task = view.field("morning", "input.task");
    task.set_value("Review");
    task.emit("change", cx);
    expect(view.doc.workflow.nodes[1].inputs).toEqual({ task: "Review" });

    click(byKey(draw(), "workflows-copy-hook"), cx);
    expect(cx.clipboard).toEqual(["http://127.0.0.1:7781/hook/brief/abcdefghijklmnop"]);
    click(byKey(draw(), "workflows-secret-hook"), cx);
    expect(view.doc.workflow.nodes[2].webhook.secret).toMatch(/^[A-Za-z0-9]{24}$/);

    click(byKey(draw(), "workflows-on-after-blocked"), cx);
    expect(view.doc.workflow.nodes[3].event.on).toEqual(["done", "blocked"]);
    click(byKey(draw(), "workflows-program-after-agent"), cx);
    click(byKey(draw(), "workflows-program-claude"), cx);
    expect(view.doc.workflow.nodes[3].event.program).toBe("claude");

    click(byKey(draw(), "workflows-choose-drop"), cx);
    await flush();
    expect(view.doc.workflow.nodes[4].file.folder).toBe("~/Inbox");
    click(byKey(draw(), "workflows-space-drop-pick"), cx);
    click(byKey(draw(), "workflows-space-pick-s3"), cx);
    expect(view.doc.workflow.nodes[4].folder).toBe("~/api");
  });

  test("Runs in offers each space where its terminals are now, not the folder Herdr made it in", async () => {
    writeWorkflow("brief", {
      title: "Brief",
      nodes: [
        { id: "morning", schedule: { at: ["09:00"] }, folder: "~/breez", inputs: {}, at: [0, 0] },
        { id: "say", run: ["echo", "hi"], at: [400, 0] },
      ],
      edges: [{ from: "morning", to: "say" }],
    });
    herdr.spaces = () => [{ id: "s1", name: "Breez", machine: null, folder: "/home/me/old-name", tabs: [{ id: "tb1" }] }, { id: "s3", name: "api", machine: null, folder: "/home/me/api", tabs: [{ id: "tb3" }] }] as never;
    herdr.panes = () => [{ pane: "p1", tab: "tb1", cwd: "/home/me/breez" }] as never;
    const { view, cx, draw } = await open();
    expect(texts(byKey(draw(), "workflows-space-morning"))).toContain("Breez");
    click(byKey(draw(), "workflows-space-morning-pick"), cx);
    expect(texts(byKey(draw(), "workflows-space-pick-s1"))).toContain("~/breez");
    click(byKey(draw(), "workflows-space-pick-s3"), cx);
    expect(view.doc.workflow.nodes[0].folder).toBe("~/api");
    click(byKey(draw(), "workflows-space-morning-pick"), cx);
    click(byKey(draw(), "workflows-space-pick-s1"), cx);
    expect(view.doc.workflow.nodes[0].folder).toBe("~/breez");
  });

  test("Runs in offers the folder kept for a space, not where its first terminal went", async () => {
    writeWorkflow("brief", {
      title: "Brief",
      nodes: [
        { id: "morning", schedule: { at: ["09:00"] }, folder: "~/breez", inputs: {}, at: [0, 0] },
        { id: "say", run: ["echo", "hi"], at: [400, 0] },
      ],
      edges: [{ from: "morning", to: "say" }],
    });
    herdr.spaces = () => [{ id: "s1", name: "Breez", machine: null, folder: "/home/me/old-name", tabs: [{ id: "tb1" }] }] as never;
    herdr.panes = () => [{ pane: "p1", tab: "tb1", cwd: "/home/me" }] as never;
    sharedState["space.places"] = { s1: "/home/me/breez" };
    const { draw, cx } = await open();
    expect(texts(byKey(draw(), "workflows-space-morning"))).toContain("Breez");
    click(byKey(draw(), "workflows-space-morning-pick"), cx);
    expect(texts(byKey(draw(), "workflows-space-pick-s1"))).toContain("~/breez");
  });

  test("Add node offers the triggers, except when pulled from a port, and nothing connects into one", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    view.openMenu({ kind: "add", at: { x: 200, y: 400 } }, cx);
    expect(texts(byKey(draw(), "workflows-add-menu"))).toContain("Schedule");
    view.openMenu({ kind: "add", at: { x: 200, y: 400 }, link: { from: "implement" } }, cx);
    expect(texts(byKey(draw(), "workflows-add-menu"))).not.toContain("Schedule");
    view.openMenu({ kind: "add", at: { x: 200, y: 400 } }, cx);
    view.add("webhook", cx);
    const made = view.doc.workflow.nodes.at(-1);
    expect(made).toMatchObject({ id: "webhook", folder: "~/x" });
    expect(made.webhook.secret).toMatch(/^[A-Za-z0-9]{24}$/);
  });

  test("answer fields are typed in the toolbar's popover and checked", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    view.select(["implement"]);
    click(byKey(draw(), "workflows-node-toolbar-answer"), cx);
    view.answerState.set_value("verdict: yes|maybe, count: nope");
    click(byKey(draw(), "workflows-answer-save"), cx);
    expect(texts(draw())).toContain("count: use text, number, boolean or a|b|c, with ? when optional");
    view.answerState.set_value("verdict: approve|changes, notes: text?");
    click(byKey(draw(), "workflows-answer-save"), cx);
    expect(view.doc.workflow.nodes[1].answer).toEqual({ verdict: "approve|changes", notes: "text?" });
    expect(view.menu).toBeNull();
  });

  test("a change from outside is taken when nothing is pending, and asked about when something is", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    writeWorkflow("flow", { ...FLOW, title: "Renamed" });
    await view.load();
    view.openDoc();
    expect(view.doc.workflow.title).toBe("Renamed");
    const task = view.field("implement", "task");
    task.set_value("mine");
    task.emit("change", cx);
    writeWorkflow("flow", { ...FLOW, title: "Theirs" });
    await view.load();
    view.openDoc();
    expect(texts(draw())).toContain("The file changed outside while you were editing.");
    click(byKey(draw(), "workflows-keep-mine"), cx);
    await flush();
    expect(readWorkflow("flow")).toMatchObject({ title: "Renamed", nodes: [{}, { task: "mine" }, {}] });
  });

  test("Cmd-scroll and pinch zoom around the pointer; a plain scroll pans", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx } = await open();
    view.wheel({ delta: { x: 10, y: -20 }, position: { x: 600, y: 400 }, modifiers: MODS }, cx);
    expect(view.camera).toEqual({ x: 10, y: -20, z: 1 });
    view.wheel({ delta: { x: 0, y: 100 }, position: { x: 600, y: 400 }, modifiers: { ...MODS, platform: true } }, cx);
    expect(view.camera.z).toBeCloseTo(Math.exp(0.4));
    view.pinch({ delta: 5, position: { x: 600, y: 400 }, modifiers: MODS }, cx);
    expect(view.camera.z).toBe(2);
  });
});

describe("versions", () => {
  test("the drawer lists the kept versions; one shows read-only and Restore brings it back as a change you can undo", async () => {
    writeWorkflow("flow", FLOW);
    const old = { ...FLOW, nodes: FLOW.nodes.map((node) => (node.id === "implement" ? { ...node, task: "Old task" } : node)) };
    const versionFile = join(dirs.runs, "v-1000.json");
    writeFileSync(versionFile, JSON.stringify({ at: Date.now() - 12 * 60 * 1000, why: "you", text: JSON.stringify(old) }));
    answer = (args) => (args[0] === "versions" ? { code: 0, stdout: JSON.stringify([{ at: Date.now() - 12 * 60 * 1000, why: "you", steps: 3, file: versionFile }]), stderr: "" } : { code: 0, stdout: "null", stderr: "" });
    sharedState["workflows.view"] = { workflow: "flow", drawer: true };
    const { view, cx, draw } = await open();
    expect(execs).toContainEqual(["version", "flow", "--why", "opened", "--file", join(dirs.workflows, "flow.json")]);
    click(byKey(draw(), "workflows-drawer-tab-versions"), cx);
    await flush();
    expect(texts(byKey(draw(), "workflows-drawer-rows")).filter(Boolean)).toEqual(["Now", "the file · 3 steps", "12m ago", "you · 3 steps"]);
    click(byKey(draw(), `workflows-version-${view.versions[0].at}`), cx);
    await flush();
    expect(texts(byKey(draw(), "workflows-note-version"))).toContain("The version from 12m ago, read-only");
    expect(texts(byKey(draw(), "workflows-node-implement"))).toContain("Old task");
    view.commit({ ...view.doc.workflow, title: "Nope" }, cx);
    expect(view.doc.workflow.title).toBe("Flow");
    click(byKey(draw(), "workflows-version-back"), cx);
    expect(view.preview).toBeNull();
    click(byKey(draw(), `workflows-version-${view.versions[0].at}`), cx);
    await flush();
    click(byKey(draw(), "workflows-version-restore"), cx);
    await flush();
    expect(execs).toContainEqual(["version", "flow", "--why", "before restore", "--file", join(dirs.workflows, "flow.json")]);
    expect(readWorkflow("flow").nodes[1].task).toBe("Old task");
    expect(view.preview).toBeNull();
    view.undo(cx);
    expect(view.doc.workflow.nodes[1].task).toBe("Do {{input.task}}");
  });
});

describe("several steps, groups and lock", () => {
  const SHIFT = { ...MODS, shift: true };
  const ids = (view: { sel: { nodes: string[] } }) => [...view.sel.nodes].sort();

  test("Select draws a marquee that picks what it touches; Shift adds to it and Shift-click takes one out", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    press(byKey(draw(), "workflows-canvas"), at(390, 300), cx);
    expect(view.pan).toBeFalsy();
    view.moved(at(1150, 10), cx);
    expect(byKey(draw(), "workflows-marquee")).toBeTruthy();
    expect(ids(view)).toEqual(["implement", "ship"]);
    view.released(at(1150, 10), cx);
    expect(find(draw(), (node) => node.key === "workflows-marquee")).toBeNull();
    expect(texts(byKey(draw(), "workflows-selection-toolbar"))).toContain("2 selected");
    press(byKey(draw(), "workflows-place-implement"), at(410, 10, { modifiers: SHIFT }), cx);
    expect(ids(view)).toEqual(["ship"]);
    press(byKey(draw(), "workflows-canvas"), at(-40, 300, { modifiers: SHIFT }), cx);
    view.moved(at(10, 10), cx);
    view.released(at(10, 10), cx);
    expect(ids(view)).toEqual(["ship", "start"]);
    view.order("select-all", cx);
    expect(ids(view)).toEqual(["implement", "ship", "start"]);
  });

  test("the selection moves together, and a guide lines a step up with another, beating the grid", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    view.select(["implement", "ship"]);
    press(byKey(draw(), "workflows-place-ship"), at(810, 10), cx);
    view.moved(at(913, 121), cx);
    expect(view.dragging("implement")).toEqual({ x: 503, y: 112 });
    view.released(at(913, 121), cx);
    await saved(cx);
    expect(readWorkflow("flow").nodes.map((node: { at: number[] }) => node.at)).toEqual([[0, 0], [504, 112], [904, 112]]);
    view.select(["ship"]);
    press(byKey(draw(), "workflows-place-ship"), at(914, 122), cx);
    view.moved(at(953, 13), cx);
    expect(view.dragging("ship")).toEqual({ x: 943, y: 0 });
    expect(byKey(draw(), "workflows-guide-0")).toBeTruthy();
    view.released(at(953, 13), cx);
    expect(view.doc.workflow.nodes[2].at).toEqual([944, 0]);
    expect(find(draw(), (node) => node.key === "workflows-guide-0")).toBeNull();
  });

  test("Cmd-G groups the selection in a titled box that drags its steps and renames on a double click", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    view.select(["implement", "ship"]);
    view.order("group", cx);
    expect(view.doc.workflow.groups).toEqual([{ id: "group-1", title: "Group 1", nodes: ["implement", "ship"] }]);
    expect(texts(byKey(draw(), "workflows-group-box-group-1"))).toContain("Group 1");
    view.select();
    press(byKey(draw(), "workflows-group-box-group-1-title"), at(390, -40), cx);
    expect(ids(view)).toEqual(["implement", "ship"]);
    view.moved(at(430, 0), cx);
    view.released(at(430, 0), cx);
    expect(view.doc.workflow.nodes.map((node: { at: number[] }) => node.at)).toEqual([[0, 0], [440, 36], [840, 36]]);
    press(byKey(draw(), "workflows-group-box-group-1-title"), at(430, 0, { click_count: 2 }), cx);
    expect(view.renamingGroup).toBe("group-1");
    view.groupState.set_value("Review loop");
    view.groupState.emit("submit", cx);
    expect(view.doc.workflow.groups[0].title).toBe("Review loop");
    click(byKey(draw(), "workflows-selection-toolbar-group"), cx);
    expect(view.doc.workflow.groups).toBeUndefined();
  });

  test("the selection toolbar aligns, duplicates and deletes them all", async () => {
    writeWorkflow("flow", { ...FLOW, nodes: [FLOW.nodes[0], { ...FLOW.nodes[1], at: [400, 96] }, FLOW.nodes[2]] });
    const { view, cx, draw } = await open();
    view.select(["implement", "ship"]);
    click(byKey(draw(), "workflows-selection-toolbar-align"), cx);
    expect(view.menu).toMatchObject({ kind: "align" });
    click(byKey(draw(), "workflows-align-top"), cx);
    expect(view.doc.workflow.nodes.map((node: { at: number[] }) => node.at[1])).toEqual([0, 0, 0]);
    click(byKey(draw(), "workflows-selection-toolbar-duplicate"), cx);
    expect(ids(view)).toEqual(["implement-2", "ship-2"]);
    expect(view.doc.workflow.edges.at(-1)).toEqual({ from: "implement-2", to: "ship-2" });
    click(byKey(draw(), "workflows-selection-toolbar-delete"), cx);
    expect(view.doc.workflow.nodes.map((node: { id: string }) => node.id)).toEqual(["start", "implement", "ship"]);
  });

  test("Lock refuses every edit and still lets the workflow run; Unlock gives it back", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    click(byKey(draw(), "workflows-zoom-bar-lock"), cx);
    expect(view.doc.workflow.locked).toBe(true);
    expect(texts(draw())).toContain("Locked: nothing moves or changes");
    expect(find(draw(), (node) => String(node.key).startsWith("workflows-port-dot-"))).toBeNull();
    press(byKey(draw(), "workflows-place-ship"), at(810, 10), cx);
    expect(view.drag).toBeFalsy();
    expect(find(draw(), (node) => node.key === "workflows-node-toolbar")).toBeNull();
    view.key({ key: "backspace", modifiers: MODS }, cx);
    view.order("duplicate", cx);
    view.openMenu({ kind: "add", at: { x: 10, y: 10 } }, cx);
    expect(view.menu).toBeNull();
    expect(view.doc.workflow.nodes).toHaveLength(3);
    view.runNode("implement", "only", cx);
    expect(overlays.at(-1).props).toMatchObject({ role: "run", only: "implement" });
    await saved(cx);
    expect(readWorkflow("flow").locked).toBe(true);
    click(byKey(draw(), "workflows-locked-unlock"), cx);
    expect(view.doc.workflow.locked).toBeUndefined();
    expect(texts(draw())).not.toContain("Locked: nothing moves or changes");
  });
});

describe("typed ports", () => {
  test("Gives sets what a step hands on; its output port takes the shape, and a pull from it dims what can't take it", async () => {
    writeWorkflow("flow", { ...FLOW, edges: [{ from: "start", to: "implement" }] });
    const { view, cx, draw } = await open();
    click(byKey(draw(), "workflows-gives-implement-file"), cx);
    expect(view.doc.workflow.nodes[1].gives).toBe("file");
    view.select(["implement"]);
    expect(svgs(byKey(draw(), "workflows-port-implement-out"))).toEqual(["mods/kit/icons/diamond.svg"]);
    click(byKey(draw(), "workflows-gives-implement-image"), cx);
    expect(view.doc.workflow.nodes[1].gives).toBe("image");
    expect(own(find(byKey(draw(), "workflows-port-implement-out"), (node) => own(node, "rounded").some(([r]) => r === 3)), "rounded")).toEqual([[3]]);
    press(byKey(draw(), "workflows-port-dot-implement-out"), at(700, 30), cx);
    expect(view.pull?.from).toBe("implement");
    expect(own(byKey(draw(), "workflows-port-dot-ship-in"), "opacity")).toEqual([[0.25]]);
    view.finishPointer(at(700, 30).position, cx, true);
    expect(view.pull).toBeNull();
    click(byKey(draw(), "workflows-gives-implement-text"), cx);
    expect(view.doc.workflow.nodes[1].gives).toBeUndefined();
  });

  test("an image result shows its thumbnail and Open opens it; a Markdown file opens beside, in the viewer", async () => {
    writeWorkflow("flow", { ...FLOW, nodes: FLOW.nodes.map((node) => (node.id === "implement" ? { ...node, gives: "image" } : node)) });
    writeRun("flow-1", { status: "done", steps: [{ id: "implement", status: "done", gives: "image", output: "/home/me/app/login.png", image: "data/nuoh-workflows/flow-1/implement.png" }] });
    const opened: string[][] = [];
    const exec = herdr.exec;
    herdr.exec = (async (command: string, args: string[]) => {
      if (command === "open") {
        opened.push(args);
        return { code: 0, stdout: "", stderr: "" };
      }
      return (exec as (c: string, a: string[]) => Promise<unknown>)(command, args);
    }) as never;
    herdr.panes = (() => []) as never;
    const { view, cx, draw } = await open();
    const node = byKey(draw(), "workflows-node-implement");
    expect(walkImages(node)).toEqual(["data/nuoh-workflows/flow-1/implement.png"]);
    expect(texts(node)).toContain("login.png");
    click(byKey(node, "workflows-open-implement"), cx);
    expect(opened).toEqual([["/home/me/app/login.png"]]);
    view.openResult("/home/me/app/plan.md");
    expect(commands.at(-1)).toMatchObject({ name: "pane.split", args: { direction: "right", mod: "markdown", props: { file: "/home/me/app/plan.md" } } });
    expect(view.lastScene.heights.implement).toBeGreaterThan(400);
  });
});

describe("templates as chips", () => {
  const withShip = (approve: string) => ({ ...FLOW, nodes: FLOW.nodes.map((node) => (node.id === "ship" ? { ...node, approve } : node)) });

  test("a field draws each {{ref}} as a chip, broken with the reason when the step can't use it, and the file keeps the text", async () => {
    writeWorkflow("flow", withShip("Ship {{implement.output}} for {{implemnt.output}}?"));
    const { view, draw } = await open();
    const state = view.field("ship", "approve");
    expect(state.tokens().map((span: { token: { label: string } }) => span.token.label)).toEqual(["implement.output", "implemnt.output"]);
    expect(state.value()).toBe("Ship {{implement.output}} for {{implemnt.output}}?");
    const field = byKey(draw(), "workflows-field-ship-approve");
    const render = own(find(field, (node) => own(node, "token").length > 0), "token")[0][0] as (token: unknown) => Node;
    const chip = (label: string) => render({ range: { start: 5, end: 9 + label.length }, token: { id: "ref-5", text: `{{${label}}}`, label }, selected: false, line_height: 18 });
    expect(texts(chip("implement.output"))).toEqual(["implement.output"]);
    expect(calls(chip("implement.output"), "tooltip")).toEqual([]);
    expect(calls(chip("implemnt.output"), "tooltip")).toEqual(['There is no step "implemnt"']);
  });

  test("typing {{ lists what the step can use, the arrows move through it, and Enter in a one-line field puts the pick in as a chip", async () => {
    writeWorkflow("flow", withShip("Ship it?"));
    const { view, cx, draw } = await open();
    const state = view.field("ship", "approve");
    state.set_value("Ship {{");
    state.emit("change", cx);
    expect(view.menu).toMatchObject({ kind: "ref", node: "ship", field: "approve", start: 5, query: "", index: 0 });
    const list = texts(byKey(draw(), "workflows-ref-menu"));
    expect(list).toEqual(expect.arrayContaining(["INPUTS", "input.task", "STEPS BEFORE", "implement.output", "RUN", "run.number"]));
    view.key({ key: "down", modifiers: MODS }, cx);
    expect(view.menu.index).toBe(1);
    state.set_value("Ship {{impl");
    state.emit("change", cx);
    expect(view.menu).toMatchObject({ query: "impl", index: 0 });
    expect(texts(byKey(draw(), "workflows-ref-menu"))).toEqual(expect.arrayContaining(["implement.output"]));
    expect(texts(byKey(draw(), "workflows-ref-menu"))).not.toContain("input.task");
    state.emit("submit", cx);
    expect(state.value()).toBe("Ship {{implement.output}}");
    expect(state.tokens().map((span: { token: { label: string } }) => span.token.label)).toEqual(["implement.output"]);
    expect(view.menu).toBeNull();
    expect(view.doc.workflow.nodes[2].approve).toBe("Ship {{implement.output}}");
    await saved(cx);
    expect(readWorkflow("flow").nodes[2].approve).toBe("Ship {{implement.output}}");
  });

  test("in the task, Enter picks instead of starting a line, a click picks too, Esc closes the list, and a ref typed in full turns into a chip", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    const state = view.field("implement", "task");
    state.set_value("Do {{");
    state.emit("change", cx);
    state.set_value("Do {{\n");
    state.emit("change", cx);
    expect(state.value()).toBe("Do {{input.task}}");
    expect(view.menu).toBeNull();
    expect(view.doc.workflow.nodes[1].task).toBe("Do {{input.task}}");
    state.set_value("Do {{input.task}} on {{");
    state.emit("change", cx);
    expect(state.tokens().map((span: { token: { label: string } }) => span.token.label)).toEqual(["input.task"]);
    click(byKey(draw(), "workflows-ref-1"), cx);
    expect(state.value()).toBe("Do {{input.task}} on {{run.id}}");
    const focused = state.focused;
    state.set_value("Do {{input.task}} on {{run.id}} {{");
    state.emit("change", cx);
    expect(view.menu?.kind).toBe("ref");
    view.key({ key: "escape", modifiers: MODS }, cx);
    expect(view.menu).toBeNull();
    expect(state.focused).toBe(focused + 1);
    state.set_value("Do {{run.number}} now");
    state.emit("change", cx);
    expect(state.tokens().map((span: { token: { label: string } }) => span.token.label)).toEqual(["run.number"]);
    expect(state.value()).toBe("Do {{run.number}} now");
  });
});

describe("a node's earlier runs", () => {
  test("a selected step shows a dot per run; a dot shows that run's result, and Use these settings puts its task back", async () => {
    writeWorkflow("flow", FLOW);
    const old = { ...FLOW, nodes: FLOW.nodes.map((node) => (node.id === "implement" ? { ...node, task: "Do it the old way", at: [0, 900] } : node)) };
    writeRun("flow-1", { status: "done", definition: old, steps: [{ id: "implement", status: "done", output: "Old answer" }] });
    writeRun("flow-2", { status: "failed", definition: FLOW, steps: [{ id: "implement", status: "failed", error: "it broke" }] });
    writeRun("flow-3", { status: "done", definition: FLOW, steps: [{ id: "implement", status: "done", output: "New answer" }] });
    const { view, cx, draw } = await open();
    expect(find(draw(), (node) => node.key === "workflows-history-implement")).toBeNull();
    view.select(["implement"]);
    const before = view.lastScene.heights.implement;
    let tree = draw();
    expect(view.lastScene.heights.implement).toBe(before + 22);
    expect(texts(byKey(tree, "workflows-history-implement"))).toContain("3 runs");
    expect(find(tree, (node) => node.key === "workflows-history-use-implement")).toBeNull();
    click(byKey(tree, "workflows-history-implement-0"), cx);
    tree = draw();
    const node = () => texts(byKey(draw(), "workflows-node-implement"));
    expect(node()).toContain("Old answer");
    expect(node()).toContain("RESULT · RUN #1 · JUST NOW");
    expect(node()).toContain("1 of 3");
    expect(node()).toContain("Back to latest");
    click(byKey(tree, "workflows-history-use-implement"), cx);
    expect(view.doc.workflow.nodes[1]).toMatchObject({ task: "Do it the old way", at: [400, 0] });
    expect(view.historySettings("implement")).toBeNull();
    view.undo(cx);
    expect(view.doc.workflow.nodes[1].task).toBe("Do {{input.task}}");
    view.toggleLock(cx);
    expect(view.historySettings("implement")).toBeNull();
    view.toggleLock(cx);
    click(byKey(draw(), "workflows-history-back-implement"), cx);
    expect(view.history).toBeNull();
    expect(node()).toContain("New answer");
    click(byKey(draw(), "workflows-history-implement-1"), cx);
    expect(node()).toContain("it broke");
    view.select([]);
    expect(view.history).toBeNull();
    expect(find(draw(), (one) => one.key === "workflows-history-implement")).toBeNull();
  });
});

describe("motion", () => {
  beforeEach(() => setSystemTime(new Date("2026-11-28T12:00:00Z")));
  afterEach(() => setSystemTime());

  test("Fit and Find glide the camera, ticking only while it moves", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    view.setCamera({ x: 500, y: 300, z: 1 }, cx);
    draw();
    const ticking = () => cx.tasks.filter((task: { cancelled: boolean }) => !task.cancelled).map((task: { ms: number }) => task.ms);
    view.fitView(cx);
    const target = { ...view.camera };
    draw();
    expect(view.lastScene.camera).toEqual({ x: 500, y: 300, z: 1 });
    expect(ticking()).toContain(16);
    view.glide.start -= 140;
    draw();
    expect(view.lastScene.camera.x).not.toBe(500);
    expect(view.lastScene.camera.x).not.toBe(target.x);
    view.glide.start -= 1000;
    draw();
    expect(view.glide).toBeNull();
    expect(view.lastScene.camera).toEqual(target);
    draw();
    expect(ticking()).not.toContain(16);
    view.find("ship", cx);
    expect(view.glide).toBeTruthy();
    expect(view.sel.node).toBe("ship");
  });

  test("⇧1 fits whether the key comes as ! or as Shift and 1", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    draw();
    for (const event of [{ key: "!", key_char: "!", modifiers: MODS }, { key: "1", modifiers: { ...MODS, shift: true } }]) {
      view.setCamera({ x: 500, y: 300, z: 1 }, cx);
      draw();
      view.glide = null;
      view.key(event, cx);
      expect(view.glide).toBeTruthy();
      expect(view.camera).not.toEqual({ x: 500, y: 300, z: 1 });
    }
  });

  test("Tidy slides the steps to their new places", async () => {
    writeWorkflow("flow", { ...FLOW, nodes: FLOW.nodes.map((node, index) => ({ ...node, at: [index * 400, index * 200] })) });
    const { view, cx, draw } = await open();
    draw();
    view.tidyUp(cx);
    draw();
    expect(view.lastScene.places.ship).toEqual({ x: 800, y: 400 });
    view.tidying.start -= 1000;
    draw();
    expect(view.tidying).toBeNull();
    expect(view.lastScene.places.ship).toEqual({ x: view.doc.workflow.nodes[2].at[0], y: view.doc.workflow.nodes[2].at[1] });
  });

  test("a dot with a trail runs along a connection work is going through", async () => {
    writeWorkflow("flow", FLOW);
    writeRun("flow-1", { status: "running", runner: "t9", steps: [{ id: "start", status: "done" }, { id: "implement", status: "running", terminal: "t10", started: Date.now() }] });
    terminalsNow = [{ address: "t9", labels: { "nuoh.workflow": "flow-1" } }, { address: "t10", labels: { "nuoh.workflow": "flow-1:implement" } }];
    const { cx, draw } = await open();
    const tree = draw();
    const head = find(tree, (node) => /^workflows-comet-0-head-[01]$/.test(String(node.key)));
    expect(head).toBeTruthy();
    expect(head!.calls.filter(([name]) => name === "transition").map(([, args]) => args)).toEqual([["left", { duration: 90, easing: "linear" }], ["top", { duration: 90, easing: "linear" }]]);
    expect(find(tree, (node) => String(node.key).startsWith("workflows-comet-1-"))).toBeNull();
    expect(cx.tasks.filter((task: { cancelled: boolean }) => !task.cancelled).map((task: { ms: number }) => task.ms)).toContain(90);
  });
});

describe("notes and shapes", () => {
  test("Note, Text, Rectangle and Pen add their kind where you click or drag, and save with the workflow", async () => {
    writeWorkflow("flow", FLOW);
    const { view, cx, draw } = await open();
    click(byKey(draw(), "workflows-canvas-bar-note"), cx);
    expect(view.tool).toBe("note");
    press(byKey(draw(), "workflows-canvas"), at(96, 400), cx);
    expect(view.tool).toBe("select");
    expect(view.editingNote).toBe("note-1");
    view.noteState.set_value("Ask Codex");
    view.noteState.emit("blur", cx);
    expect(view.doc.workflow.notes[0]).toEqual({ id: "note-1", kind: "note", at: [96, 400], size: [160, 104], text: "Ask Codex", tone: "accent" });
    expect(texts(byKey(draw(), "workflows-sticky-note-1"))).toEqual(["Ask Codex"]);
    click(byKey(draw(), "workflows-note-toolbar-tone-done"), cx);
    expect(view.doc.workflow.notes[0].tone).toBe("done");
    view.key({ key: "t", modifiers: MODS }, cx);
    press(byKey(draw(), "workflows-canvas"), at(400, 400), cx);
    view.noteState.emit("blur", cx);
    expect(view.doc.workflow.notes[1]).toEqual({ id: "text-1", kind: "text", at: [400, 400], text: "Text" });
    view.key({ key: "r", modifiers: MODS }, cx);
    press(byKey(draw(), "workflows-canvas"), at(96, 600), cx);
    view.moved(at(296, 704), cx);
    expect(byKey(draw(), "workflows-drawing-rect")).toBeTruthy();
    view.released(at(296, 704), cx);
    expect(view.doc.workflow.notes[2]).toEqual({ id: "rect-1", kind: "rect", at: [96, 600], size: [200, 104], tone: "accent" });
    view.key({ key: "p", modifiers: MODS }, cx);
    press(byKey(draw(), "workflows-canvas"), at(500, 600), cx);
    for (const [x, y] of [[505, 600.5], [510, 601], [520, 640]]) view.moved(at(x, y), cx);
    view.released(at(520, 640), cx);
    expect(view.doc.workflow.notes[3]).toEqual({ id: "ink-1", kind: "ink", points: [[500, 600], [510, 601], [520, 640]], tone: "accent" });
    expect(view.tool).toBe("pen");
    view.key({ key: "escape", modifiers: MODS }, cx);
    expect(view.tool).toBe("select");
    await saved(cx);
    expect(readWorkflow("flow").notes.map((note: { id: string }) => note.id)).toEqual(["note-1", "text-1", "rect-1", "ink-1"]);
  });

  test("notes select, move, group and delete with the steps, and Lock keeps them too", async () => {
    writeWorkflow("flow", { ...FLOW, notes: [{ id: "rect-1", kind: "rect", at: [96, 600], size: [200, 104], tone: "accent" }, { id: "note-1", kind: "note", at: [400, 600], size: [160, 104], text: "Hi", tone: "done" }] });
    const { view, cx, draw } = await open();
    press(byKey(draw(), "workflows-canvas"), at(80, 580), cx);
    view.moved(at(420, 720), cx);
    view.released(at(420, 720), cx);
    expect(view.sel.notes).toEqual(["rect-1", "note-1"]);
    expect(texts(byKey(draw(), "workflows-selection-toolbar"))).toContain("2 selected");
    press(byKey(draw(), "workflows-note-rect-1"), at(100, 610), cx);
    view.moved(at(140, 650), cx);
    view.released(at(140, 650), cx);
    expect(view.doc.workflow.notes.map((note: { at: number[] }) => note.at)).toEqual([[136, 640], [440, 640]]);
    view.select(["ship"], null, ["note-1"]);
    view.order("group", cx);
    expect(view.doc.workflow.groups).toEqual([{ id: "group-1", title: "Group 1", nodes: ["ship", "note-1"] }]);
    view.select([], null, ["note-1"]);
    view.key({ key: "backspace", modifiers: MODS }, cx);
    expect(view.doc.workflow.notes.map((note: { id: string }) => note.id)).toEqual(["rect-1"]);
    expect(view.doc.workflow.groups[0].nodes).toEqual(["ship"]);
    click(byKey(draw(), "workflows-zoom-bar-lock"), cx);
    view.key({ key: "n", modifiers: MODS }, cx);
    expect(view.tool).toBe("select");
    press(byKey(draw(), "workflows-note-rect-1"), at(140, 650), cx);
    expect(view.drag).toBeFalsy();
  });
});

describe("a repository's workflows", () => {
  test("show under their repository, ask to be trusted before a run, and run with their file", async () => {
    const repoFile = join(dirs.runs, "release.json");
    writeFileSync(repoFile, JSON.stringify({ ...FLOW, title: "Release" }));
    answer = (args) => (args[0] === "sources" ? { code: 0, stdout: JSON.stringify([{ key: "@nuoh/release", file: repoFile, repo: "/code/nuoh", repoName: "nuoh", trusted: false }]), stderr: "" } : { code: 0, stdout: "{}", stderr: "" });
    sharedState["workflows.view"] = { workflow: "@nuoh/release" };
    const { view, cx, draw } = await open();
    expect(view.item()).toMatchObject({ name: "@nuoh/release", repo: "/code/nuoh", trusted: false });
    const switcher = await open("switcher");
    expect(texts(byKey(switcher.draw(), "workflows-switcher"))).toEqual(expect.arrayContaining(["NUOH · REPOSITORY", "Release", "3 steps · from the repository"]));
    view.openRunPopup(view.item());
    const spec = overlays.at(-1);
    expect(spec.props.trust).toEqual({ repoName: "nuoh", lines: ["agent    claude"] });
    expect(spec.props.file).toBe(repoFile);
    const popup = await open("run", { ...spec.props, overlay: "o4" });
    expect(texts(byKey(popup.draw(), "workflows-run-trust"))).toEqual(["Written in nuoh, not by you", "Its agents and commands run as you. Read them before the first run:", "agent    claude"]);
    const body = byKey(popup.draw(), "workflows-run-body");
    expect(body.calls.some(([name]) => name === "overflow_y_scrollbar")).toBe(true);
    expect(find(body, (node) => node.key === "workflows-start")).toBeNull();
    expect(spec.height).toBeGreaterThanOrEqual(132 + 21);
    popup.view.states.task.set_value("ship it");
    popup.view.states.task.emit("change", popup.cx);
    click(byKey(popup.draw(), "workflows-start"), popup.cx);
    await flush();
    expect(execs.slice(-2)).toEqual([
      ["trust", "--file", repoFile],
      ["run", "@nuoh/release", "--file", repoFile, "--input", "task=ship it", "--space", "s3", "--json"],
    ]);
    expect(texts(popup.draw())).toContain("Trust and run");
    click(byKey(draw(), "workflows-step-implement"), cx);
    await flush();
    expect(overlays.at(-1).props).toMatchObject({ role: "run", only: "implement", file: repoFile });
  });
});

describe("folders", () => {
  test("the switcher groups workflows by folder, and a right-click offers to move one", async () => {
    writeWorkflow("flow", FLOW);
    mkdirSync(join(dirs.workflows, "daily"));
    mkdirSync(join(dirs.workflows, "later"));
    writeFileSync(join(dirs.workflows, "daily", "brief.json"), JSON.stringify({ ...FLOW, title: "Brief" }));
    mkdirSync(join(dirs.runs, "daily.brief-2"), { recursive: true });
    writeFileSync(join(dirs.runs, "daily.brief-2", "run.json"), JSON.stringify({ id: "daily.brief-2", workflow: "daily/brief", number: 2, created: Date.now(), inputs: {}, space: "s1", status: "done", steps: [] }));
    const { view, cx, draw } = await open("switcher");
    const tree = draw();
    expect(texts(byKey(tree, "workflows-switcher"))).toEqual(expect.arrayContaining(["Flow", "DAILY", "Brief", "3 steps · Done", "LATER", "empty", "New folder"]));
    expect(view.runs["daily/brief"].map((one: { id: string }) => one.id)).toEqual(["daily.brief-2"]);
    press(byKey(tree, "workflows-row-daily/brief"), at(10, 10), cx, "right");
    const spec = overlays.at(-1);
    expect(spec.props).toMatchObject({ role: "move", key: "daily/brief", folders: ["daily", "later"] });
    click(byKey(draw(), "workflows-pick-daily/brief"), cx);
    expect(sharedState["workflows.view"]).toMatchObject({ workflow: "daily/brief" });
  });

  test("lists only the files a run takes", async () => {
    const keys = workflowTree(dirs.workflows, JSON.stringify(FLOW));
    const { view } = await open("switcher");
    expect(view.workflows.map((one: { name: string }) => one.name)).toEqual(keys);
    expect(view.folders).toEqual(["a"]);
  });

  test("the move popup moves to a folder, out of one or to a new one, and New folder makes one", async () => {
    const move = await open("move", { key: "daily/brief", folders: ["daily", "later"], overlay: "o2" });
    expect(texts(move.draw())).toEqual(["Move to later", "Move out of its folder", "Move to a new folder…"]);
    click(byKey(move.draw(), "workflows-move-brief"), move.cx);
    await flush();
    expect(execs.at(-1)).toEqual(["move", "daily/brief", "brief", "--json"]);
    expect(sharedState["workflows.view"]).toMatchObject({ workflow: "brief" });
    expect(closed).toContain("o2");
    answer = () => ({ code: 1, stdout: "", stderr: "workflow: later/brief already exists\n" });
    click(byKey(move.draw(), "workflows-move-new"), move.cx);
    move.view.placeState.set_value("later");
    move.view.place(move.cx);
    await flush();
    expect(execs.at(-1)).toEqual(["move", "daily/brief", "later/brief", "--json"]);
    expect(texts(move.draw())).toContain("later/brief already exists");
    answer = () => ({ code: 0, stdout: "", stderr: "" });
    const folder = await open("folder", { folders: [], overlay: "o3" });
    folder.view.placeState.set_value("weekly");
    click(byKey(folder.draw(), "workflows-folder-make"), folder.cx);
    await flush();
    expect(execs.at(-1)).toEqual(["folder", "weekly"]);
    expect(closed).toContain("o3");
  });

  test("a workflow in a folder is saved into its own file", async () => {
    mkdirSync(join(dirs.workflows, "daily"));
    writeFileSync(join(dirs.workflows, "daily", "brief.json"), JSON.stringify(FLOW));
    sharedState["workflows.view"] = { workflow: "daily/brief" };
    const { view, cx } = await open();
    const task = view.field("implement", "task");
    task.set_value("Brief me");
    task.emit("change", cx);
    await saved(cx);
    expect(JSON.parse(readFileSync(join(dirs.workflows, "daily", "brief.json"), "utf8")).nodes[1].task).toBe("Brief me");
    expect(existsSync(join(dirs.workflows, "daily/brief.json"))).toBe(true);
  });
});

describe("worktree per run", () => {
  test("Start turns it on, names the branch, and the run popup says where the run will go", async () => {
    writeWorkflow("flow", FLOW);
    writeRun("flow-4", { status: "done", steps: [] });
    const { view, cx, draw } = await open();
    draw();
    const startHeight = view.lastScene.heights.start;
    click(byKey(draw(), "workflows-worktree-start"), cx);
    expect(view.doc.workflow.worktree).toBe(true);
    draw();
    expect(view.lastScene.heights.start).toBe(startHeight + 42);
    const branch = view.field("start", "worktree");
    branch.set_value("feat/{{run.number}}");
    branch.emit("change", cx);
    expect(view.doc.workflow.worktree).toBe("feat/{{run.number}}");
    await saved(cx);
    expect(readWorkflow("flow").worktree).toBe("feat/{{run.number}}");
    view.openRunPopup(view.item());
    const spec = overlays.at(-1);
    expect(spec.props.worktree).toEqual({ label: "In a new worktree:", branch: "feat/5" });
    const popup = await open("run", { ...spec.props, overlay: "o1" });
    expect(texts(byKey(popup.draw(), "workflows-run-worktree"))).toEqual(["In a new worktree:", "feat/5"]);
    expect(texts(popup.draw())).toContain("Opens a new tab in a new worktree, without leaving this one.");
    click(byKey(draw(), "workflows-worktree-start"), cx);
    expect(view.doc.workflow).not.toHaveProperty("worktree");
  });
});

describe("the run popup", () => {
  const popup = (extra: Record<string, unknown> = {}) => open("run", { workflow: "flow", title: "Flow", overlay: "o1", inputs: [{ name: "task", label: "Task", required: true, value: "" }], ...extra });

  test("needs the required inputs, then runs in the chosen space and closes", async () => {
    const { view, draw, cx } = await popup();
    expect(texts(draw())).toContain("Run Flow");
    expect(texts(draw())).toContain("Task (required)");
    expect(texts(draw())).not.toContain("vps");
    click(byKey(draw(), "workflows-start"), cx);
    await flush();
    expect(execs).toEqual([]);
    view.states.task.set_value("Fix login");
    view.states.task.emit("change", cx);
    click(byKey(draw(), "workflows-space-s1"), cx);
    click(byKey(draw(), "workflows-start"), cx);
    await flush();
    expect(execs).toEqual([["run", "flow", "--input", "task=Fix login", "--space", "s1", "--json"]]);
    expect(closed).toEqual(["o1"]);
    expect(sharedState["workflows.view"]).toEqual({ workflow: "flow", run: "newest" });
  });

  test("runs one step alone when opened for it", async () => {
    const { view, draw, cx } = await popup({ only: "implement" });
    expect(texts(draw())).toContain("Run implement alone");
    view.states.task.set_value("x");
    view.states.task.emit("change", cx);
    click(byKey(draw(), "workflows-start"), cx);
    await flush();
    expect(execs).toEqual([["run", "flow", "--input", "task=x", "--space", "s3", "--only", "implement", "--json"]]);
  });

  test("keeps the popup open with the reason when the run can't start", async () => {
    answer = () => ({ code: 1, stdout: "", stderr: "workflow: space app is on vps\n" });
    const { view, draw, cx } = await popup();
    view.states.task.set_value("x");
    view.states.task.emit("change", cx);
    click(byKey(draw(), "workflows-start"), cx);
    await flush();
    expect(closed).toEqual([]);
    expect(texts(draw())).toContain("space app is on vps");
  });
});

describe("the band", () => {
  test("names the workflow, opens the switcher and toggles the Runs drawer", async () => {
    writeWorkflow("flow", FLOW);
    writeWorkflow("broken", "{");
    sharedState["workflows.view"] = { workflow: "flow" };
    const { draw, cx } = await open("bar");
    expect(texts(draw())).toContain("All workflows · 2");
    expect(texts(draw())).toContain("Flow");
    click(byKey(draw(), "workflows-switch"), cx);
    expect(overlays[0]).toMatchObject({ mod: "workflows", kind: "popup", props: { role: "switcher" } });
    click(byKey(draw(), "workflows-runs"), cx);
    expect(sharedState["workflows.view"]).toMatchObject({ drawer: true });
    click(byKey(draw(), "workflows-run"), cx);
    expect(overlays[1].props).toMatchObject({ role: "run", workflow: "flow" });
  });

  test("the run pill says where the run is and acts on it", async () => {
    writeWorkflow("flow", FLOW);
    writeRun("flow-1", { status: "running", runner: "t9", steps: [{ id: "implement", status: "running" }] });
    const { draw, cx } = await open("bar");
    const pill = texts(byKey(draw(), "workflows-pill"));
    expect(pill).toContain("Interrupted");
    expect(pill).toContain("#1");
    expect(pill).toContain("cut off at implement");
    click(byKey(draw(), "workflows-pill-action"), cx);
    await flush();
    expect(execs.at(-1)).toEqual(["resume", "flow-1"]);
    click(byKey(draw(), "workflows-pill-at"), cx);
    expect(sharedState["workflows.view"]).toMatchObject({ focus: "implement" });
    click(byKey(draw(), "workflows-hide-run"), cx);
    expect(sharedState["workflows.view"]).toMatchObject({ run: null });
    expect(find(draw(), (node) => node.key === "workflows-pill")).toBeNull();
  });

  test("a run with a worktree offers to remove it once over, and a refusal says why in a toast", async () => {
    writeWorkflow("flow", { ...FLOW, worktree: true });
    writeRun("flow-1", { status: "failed", steps: [], worktree: { path: "/wt/app/wf-flow-1", branch: "wf/flow-1", base: "abc", repo: "/app", space: "s9" } });
    answer = (args) => (args[0] === "cleanup" ? { code: 1, stdout: "", stderr: "workflow: Push or merge wf/flow-1 first: it has 2 commits no other branch has\n" } : { code: 0, stdout: "{}", stderr: "" });
    const { draw, cx } = await open("bar");
    expect(texts(byKey(draw(), "workflows-pill"))).toEqual(expect.arrayContaining(["Retry", "Remove worktree"]));
    click(byKey(draw(), "workflows-pill-action-cleanup"), cx);
    await flush();
    expect(execs.at(-1)).toEqual(["cleanup", "flow-1"]);
    expect(notices.at(-1)).toMatchObject({ title: "The worktree stays", body: "Push or merge wf/flow-1 first: it has 2 commits no other branch has", level: "error" });
    writeRun("flow-1", { status: "done", steps: [], worktree: { path: "/wt/app/wf-flow-1", branch: "wf/flow-1", base: "abc", repo: "/app", space: "s9", removed: 1 } });
    const later = await open("bar");
    expect(texts(byKey(later.draw(), "workflows-pill"))).not.toContain("Remove worktree");
  });

  test("the title is renamed in place, in the file", async () => {
    writeWorkflow("flow", FLOW);
    const { draw, cx, view } = await open("bar");
    click(byKey(draw(), "workflows-title"), cx);
    view.titleState.set_value("Login flow");
    view.titleState.emit("submit", cx);
    await flush();
    expect(readWorkflow("flow").title).toBe("Login flow");
  });
});

describe("the switcher", () => {
  test("lists the workflows with their steps and last run, and picks one", async () => {
    writeWorkflow("flow", FLOW);
    writeWorkflow("other", { ...FLOW, title: "Other" });
    writeRun("flow-1", { status: "done", ended: Date.now() });
    const { draw, cx } = await open("switcher", { overlay: "o2" });
    expect(texts(draw())).toContain("3 steps · Done");
    click(byKey(draw(), "workflows-pick-other"), cx);
    expect(sharedState["workflows.view"]).toEqual({ workflow: "other", run: "newest" });
    expect(closed).toEqual(["o2"]);
  });

  test("New workflow offers a blank canvas and the templates, and makes the one picked in the shown space's folder", async () => {
    writeWorkflow("flow", FLOW);
    const templates = [
      { id: "morning-brief", title: "Morning brief", about: "Weekdays at 09:00", kind: "schedule", from: null },
      { id: "work/task-comment", title: "Comment on the task", about: "when the PR is ready", kind: null, from: "work" },
    ];
    answer = (args) => (args[0] === "templates" ? { code: 0, stdout: JSON.stringify(templates), stderr: "" } : args[0] === "new" ? { code: 0, stdout: JSON.stringify({ key: "morning-brief" }), stderr: "" } : { code: 0, stdout: "{}", stderr: "" });
    const { draw, cx } = await open("switcher", { overlay: "o2" });
    click(byKey(draw(), "workflows-switcher-blank"), cx);
    await flush();
    expect(closed).toEqual(["o2"]);
    const spec = overlays.at(-1);
    expect(spec).toMatchObject({ kind: "popup", height: 12 + 56 + 9 + 22 + 2 * 56, props: { role: "new", here: "~/x" } });
    const popup = await open("new", { ...spec.props, overlay: "o3" });
    expect(texts(popup.draw())).toEqual(["Blank canvas", "a start and nothing else", "TEMPLATES", "Morning brief", "Weekdays at 09:00", "Comment on the task", "when the PR is ready", "extra"]);
    click(byKey(popup.draw(), "workflows-new-morning-brief"), popup.cx);
    await flush();
    expect(execs.at(-1)).toEqual(["new", "--template", "morning-brief", "--here", "~/x", "--json"]);
    expect(sharedState["workflows.view"]).toEqual({ workflow: "morning-brief", run: "newest" });
    expect(closed).toContain("o3");
    click(byKey(popup.draw(), "workflows-new-blank"), popup.cx);
    await flush();
    expect(execs.at(-1)).toEqual(["new", "--here", "~/x", "--json"]);
  });
});
