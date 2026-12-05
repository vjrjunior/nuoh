import { herdr, makeCx, type Node } from "./app-mocks";

export const app = {
  spaces: [] as Record<string, unknown>[],
  shared: {} as Record<string, unknown>,
  runs: [] as [string, unknown][],
  execs: [] as { args: string[]; cwd: unknown }[],
  agents: [] as { space: string; status: string }[],
  overlays: [] as Record<string, any>[],
  closed: [] as unknown[],
  props: null as Record<string, unknown> | null,
  sidebar: 268,
  machines: [{ name: null, layout: "ready" }] as Record<string, unknown>[],
  core: [] as Record<string, unknown>[],
  hcCalls: [] as string[][],
  hcFails: new Set<string>(),
  options: {} as Record<string, unknown>,
};

export function reset() {
  timers.length = 0;
  app.shared = {};
  app.runs = [];
  app.execs = [];
  app.agents = [];
  app.overlays = [];
  app.closed = [];
  app.props = null;
  app.sidebar = 268;
  app.machines = [{ name: null, layout: "ready" }];
  app.core = [];
  app.hcCalls = [];
  app.hcFails = new Set();
  app.options = {};
  Object.assign(herdr, {
    machines: () => app.machines,
    layoutOptions: () => app.options,
    checking: () => false,
    settings: () => ({ zoom: 1, font: "JetBrains Mono" }),
    hc: async (args: string[]) => {
      app.hcCalls.push(args);
      if (args[0] === "machine" && args[1] === "ls") return { code: 0, stdout: JSON.stringify({ machines: app.core }), stderr: "" };
      if (app.hcFails.has(args[1] ?? "")) return { code: 1, stdout: JSON.stringify({ error: { message: `no ${args[1]}` } }), stderr: "" };
      return { code: 0, stdout: "{}", stderr: "" };
    },
    spaces: () => app.spaces,
    agents: () => app.agents,
    props: () => app.props,
    closeOverlay: (id: unknown) => {
      app.closed.push(id);
      return null;
    },
    panes: () => [],
    run: (name: string, args: unknown) => {
      app.runs.push([name, args]);
      return null;
    },
    openOverlay: (spec: Record<string, any>) => {
      app.overlays.push(spec);
      return "overlay";
    },
    exec: async (_command: string, args: string[], options: { cwd?: unknown }) => {
      app.execs.push({ args, cwd: options?.cwd });
      return { code: 0, stdout: "", stderr: "" };
    },
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? "#505050" : undefined) }),
    shared: (key: string) => app.shared[key],
    setShared: (key: string, value: unknown) => {
      app.shared[key] = value;
      return null;
    },
    watchFolder: () => Object.assign(new Promise(() => {}), { cancel() {} }),
    window: () => ({ active: true }),
    nextCommand: () => new Promise(() => {}),
    layout: () => ({ id: "root", children: [{ id: "sidebar", size: { px: app.sidebar } }] }),
  });
}

export const { default: SpacesTree } = await import("../mods/spaces-tree/main.js");
export const { DRAG_GRACE } = await import("../mods/spaces-tree/tree.js");

export const common = "/r/app/.git";
export const cx = makeCx({ spawn() {} });
export const space = (id: string, over = {}) => ({ id, index: 1, name: id, named: false, folder: "", machine: null, branch: null, active: false, status: null, tabs: [], ...over });

export function setup(checkouts = [{ path: "/r/app", branch: "main", main: true }, { path: "/w/app/one", branch: "one", main: false }]) {
  app.spaces = [space("m"), space("x", { active: true })];
  const view = new SpacesTree();
  view.init({}, cx);
  view.lastPlaces = { m: "/r/app", x: "/x" };
  view.looks = { "/r/app": { top: "/r/app", common }, "/x": null };
  view.repos = { [common]: { common, name: "app", checkouts, refs: {} } };
  return view;
}

export function pathTo(node: Node, key: string): Node[] | null {
  if (node.key === key) return [node];
  for (const kid of node.kids) {
    const path = pathTo(kid, key);
    if (path) return [node, ...path];
  }
  return null;
}

export const timers: { ms: number; work: (cx: unknown) => void }[] = [];

export function fire(path: Node[], kind: string) {
  let stopped = false;
  const context = {
    stop_propagation() {
      stopped = true;
    },
    notify() {},
    timer: {
      after(ms: number, work: (cx: unknown) => void) {
        timers.push({ ms, work });
      },
      every() {},
    },
  };
  for (const node of [...path].reverse()) {
    for (const handler of node.handlers[kind] ?? []) handler({}, context);
    if (stopped) return;
  }
}

export function click(view: { render(): Node }, key: string) {
  const path = pathTo(view.render(), key);
  if (!path) throw new Error(`no element ${key}`);
  fire(path, "down:left");
  fire(path, "up:left");
  fire(path, "click");
}

export const BRANCH = "feat/enrollment-delete-charge-waiver";
export const onMain = [{ path: "/r/app", branch: "main", main: true }, { path: "/w/app/one", branch: "one", main: false }];
export const onBranch = [{ path: "/r/app", branch: BRANCH, main: true }, { path: "/w/app/one", branch: "one", main: false }];

export function style(node: Node, name: string): unknown[] | undefined {
  return node.calls.findLast(([called]) => called === name)?.[1];
}

export function headOf(view: { render(): Node }): Node {
  return pathTo(view.render(), `head-${common}`)?.at(-1) as Node;
}
