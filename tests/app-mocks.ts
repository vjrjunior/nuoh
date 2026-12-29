import { mock } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";

type Handler = (...args: unknown[]) => void;

export class Node {
  key?: string;
  handlers: Record<string, Handler[]> = {};
  kids: Node[] = [];
  texts: string[] = [];
  calls: [string, unknown[]][] = [];
  rowsIn?: (start?: number, end?: number) => Node[];
  keyOf?: (index: number) => string;
  id(value: string) {
    this.key = value;
    return this;
  }
  when(condition: unknown, branch: (el: Node) => Node) {
    return condition ? branch(this) : this;
  }
  child(value: unknown) {
    if (value == null || value === false) throw new Error("child(value) expects an element, a string, or an entity from cx.new(Class, props)");
    if (value instanceof Node) this.kids.push(value);
    else this.texts.push(String(value));
    return this;
  }
  children(values: unknown[]) {
    for (const value of values) this.child(value);
    return this;
  }
  listen(kind: string, handler: Handler) {
    (this.handlers[kind] ??= []).push(handler);
    return this;
  }
  on_click(handler: Handler) {
    return this.listen("click", handler);
  }
  on_mouse_down(button: string, handler: Handler) {
    return this.listen(`down:${button}`, handler);
  }
  on_mouse_up(button: string, handler: Handler) {
    return this.listen(`up:${button}`, handler);
  }
  on_mouse_down_out(handler: Handler) {
    return this.listen("down_out", handler);
  }
  on_mouse_move(handler: Handler) {
    return this.listen("move", handler);
  }
  on_hover(handler: Handler) {
    return this.listen("hover", handler);
  }
}

export const walk = (node: Node): Node[] => [node, ...node.kids.flatMap(walk)];

export function texts(node: Node): string[] {
  return [...node.texts, ...node.kids.flatMap(texts)];
}

export function find(node: Node, match: (node: Node) => boolean): Node | null {
  if (match(node)) return node;
  for (const kid of node.kids) {
    const found = find(kid, match);
    if (found) return found;
  }
  return null;
}

export function byKey(root: Node, key: string): Node {
  const node = find(root, (item) => item.key === key);
  if (!node) throw new Error(`no element ${key}`);
  return node;
}

export function own(node: Node | null | undefined, name: string): unknown[][] {
  return (node?.calls ?? []).filter(([call]) => call === name).map(([, args]) => args);
}

export function calls(node: Node | null | undefined, name: string): unknown[] {
  return own(node, name).map(([first]) => first);
}

export function svgs(node: Node): string[] {
  return walk(node).flatMap((item) => calls(item, "svg") as string[]);
}

export function click(node: Node, cx: unknown = {}) {
  for (const handler of node.handlers.click ?? []) handler({}, cx);
}

export async function flush(rounds = 8) {
  for (let i = 0; i < rounds; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

export function makeCx(extra: Record<string, unknown> = {}) {
  const cx: Record<string, any> = {
    notified: 0,
    spawned: 0,
    focused: 0,
    stopped: 0,
    clipboard: [] as string[],
    ticks: [] as Handler[],
    tasks: [] as { ms: number; cancelled: boolean; cancel: () => void }[],
    afters: [] as Handler[],
    timer: {
      every(ms: number, work: Handler) {
        cx.ticks.push(work);
        const task = { ms, cancelled: false, cancel: () => (task.cancelled = true) };
        cx.tasks.push(task);
        return task;
      },
      after(_ms: number, work: Handler) {
        cx.afters.push(work);
      },
    },
    spawn(work: (cx: unknown) => unknown) {
      cx.spawned += 1;
      return Promise.resolve().then(() => work(cx));
    },
    notify() {
      cx.notified += 1;
    },
    stop_propagation() {
      cx.stopped += 1;
    },
    focus_handle() {
      return {
        focus() {
          cx.focused += 1;
        },
      };
    },
    write_to_clipboard(text: string) {
      cx.clipboard.push(text);
    },
    sleep: async () => {},
  };
  return Object.assign(cx, extra);
}

const MISSING = new Set(["line_clamp"]);

export function make(): Node {
  return new Proxy(new Node(), {
    get(target, prop, receiver) {
      if (prop in target || typeof prop === "symbol") return Reflect.get(target, prop, receiver);
      if (MISSING.has(prop)) throw new Error(`unknown element method \`${prop}\``);
      return (...args: unknown[]) => {
        target.calls.push([String(prop), args]);
        return receiver;
      };
    },
  });
}

function recorded(kind: string, path: string): Node {
  const node = make();
  node.calls.push([kind, [path]]);
  return node;
}

export const herdr: Record<string, (...args: never[]) => unknown> = {};

const HERDR = ["exec", "notify", "props", "updates", "spaces", "panes", "run", "openOverlay", "theme", "shared", "setShared", "watchFolder", "window", "nextCommand", "layout", "agents", "readTextFile", "home", "terminals", "focused", "appHome", "closeOverlay", "checking", "hc", "settings", "keys", "setAgentOrder", "knownAgents", "writeTextFile", "pickFolder", "pickFiles", "layoutOptions", "terminalRows", "machines"];

export class FakePath {
  ops: [string, unknown[]][] = [];
  constructor(kind: string, width?: number) {
    this.ops.push([kind, width == null ? [] : [width]]);
  }
  record(name: string, args: unknown[]) {
    this.ops.push([name, args]);
    return this;
  }
  move_to(...args: unknown[]) {
    return this.record("move_to", args);
  }
  line_to(...args: unknown[]) {
    return this.record("line_to", args);
  }
  cubic_bezier_to(...args: unknown[]) {
    return this.record("cubic_bezier_to", args);
  }
  dash_array(...args: unknown[]) {
    return this.record("dash_array", args);
  }
  add_polygon(...args: unknown[]) {
    return this.record("add_polygon", args);
  }
  build() {
    return { ops: this.ops };
  }
}

export const painted: { path: { ops: [string, unknown[]][] }; color: unknown; node: Node }[] = [];

(globalThis as Record<string, unknown>).window = {
  paint_path(path: { ops: [string, unknown[]][] }, color: unknown) {
    const node = make();
    node.calls.push(["paint_path", [path, color]]);
    painted.push({ path, color, node });
    return node;
  },
};

mock.module("gpui-kit", () => ({
  View: class {},
  div: make,
  svg: (path: string) => recorded("svg", path),
  image: (path: string) => recorded("image", path),
  PathBuilder: { stroke: (width: number) => new FakePath("stroke", width), fill: () => new FakePath("fill") },
}));
type Span = { range: { start: number; end: number }; token: { id: string; text: string; label?: string } };

export class FakeInput {
  text: string;
  placeholder?: string;
  handlers: Record<string, Handler> = {};
  spans: Span[] = [];
  selection: { start: number; end: number } | null = null;
  constructor(options?: { placeholder?: string; value?: string }) {
    this.placeholder = options?.placeholder;
    this.text = options?.value ?? "";
  }
  value() {
    return this.text;
  }
  set_value(next: string | { text: string; tokens: Span[] }) {
    this.text = typeof next === "string" ? next : next.text;
    this.spans = typeof next === "string" ? [] : [...next.tokens];
    this.selection = null;
  }
  content() {
    return { text: this.text, tokens: this.spans };
  }
  tokens() {
    return this.spans;
  }
  selected_range() {
    return this.selection ?? { start: this.text.length, end: this.text.length };
  }
  set_selected_range(range: { start: number; end: number }) {
    this.selection = range;
  }
  replace(text: string) {
    const range = this.selected_range();
    this.splice(range, text);
  }
  replace_range_with_token(range: { start: number; end: number }, token: Span["token"]) {
    this.splice(range, token.text);
    this.spans = [...this.spans, { range: { start: range.start, end: range.start + token.text.length }, token }].sort((a, b) => a.range.start - b.range.start);
  }
  splice(range: { start: number; end: number }, text: string) {
    const shift = text.length - (range.end - range.start);
    this.text = this.text.slice(0, range.start) + text + this.text.slice(range.end);
    this.spans = this.spans.filter((span) => span.range.end <= range.start || span.range.start >= range.end).map((span) => (span.range.start >= range.end ? { ...span, range: { start: span.range.start + shift, end: span.range.end + shift } } : span));
    this.selection = { start: range.start + text.length, end: range.start + text.length };
  }
  masked = false;
  set_masked(masked: boolean) {
    this.masked = masked;
  }
  on(event: string, handler: Handler) {
    this.handlers[event] = handler;
    return true;
  }
  focused = 0;
  blurred = 0;
  released = false;
  focus() {
    this.focused += 1;
  }
  blur() {
    this.blurred += 1;
  }
  release() {
    this.released = true;
    return true;
  }
  emit(event: string, cx: unknown) {
    this.handlers[event]?.({}, cx);
  }
}

export class FakeEditor {
  options: Record<string, unknown>;
  text: string;
  released = false;
  handlers: Record<string, Handler> = {};
  constructor(options: Record<string, unknown> = {}) {
    this.options = options;
    this.text = String(options.value ?? "");
  }
  value() {
    return this.text;
  }
  set_value(next: string) {
    this.text = next;
  }
  selection: { start: number; end: number } | null = null;
  set_selected_range(range: { start: number; end: number }) {
    this.selection = range;
  }
  focused = 0;
  focus() {
    this.focused += 1;
  }
  on(event: string, handler: Handler) {
    this.handlers[event] = handler;
    return true;
  }
  emit(event: string, cx: unknown) {
    this.handlers[event]?.({}, cx);
  }
  release() {
    this.released = true;
    return true;
  }
}

mock.module("gpui-base", () => ({
  v_flex: make,
  h_flex: make,
  TextView: { markdown: (_id: string, text: string) => make().child(text), html: (_id: string, text: string) => make().child(text) },
  InputState: { new: (options?: { placeholder?: string; value?: string }) => new FakeInput(options) },
  Input: { new: () => make() },
  TextareaState: { new: (options?: { placeholder?: string; value?: string }) => new FakeInput(options) },
  Textarea: { new: () => make() },
  Scrollbar: { vertical: () => make(), horizontal: () => make(), both: () => make() },
  v_virtual_list: (id: string, count: number, sizes: number | number[], keyOf: (index: number) => string, draw: (range: { start: number; end: number }, cx: unknown) => Node[]) => {
    if (Array.isArray(sizes) && sizes.length !== count) throw new Error("item_sizes must have one number per item");
    const node = make().id(id);
    node.rowsIn = (start = 0, end = count) => {
      const rows = draw({ start, end }, {});
      const bound = rows.flatMap(walk).find((row) => Object.keys(row.handlers).length > 0);
      if (bound) throw new Error("a virtual list's rows can't hold handlers");
      return rows;
    };
    node.keyOf = keyOf;
    return node;
  },
  VirtualListScrollHandle: { new: () => ({ y: 0, shown: [] as [number, string | undefined][], offset() { return { x: 0, y: this.y }; }, scroll_to_item(index: number, strategy?: string) { this.shown.push([index, strategy]); } }) },
  ScrollHandle: { new: () => ({ shown: [] as number[], scroll_to_item(index: number) { this.shown.push(index); } }) },
  EditorState: { new: (options: Record<string, unknown>) => new FakeEditor(options) },
  Editor: { new: (state: FakeEditor) => make().child(state.value()) },
}));
mock.module("herdr", () => Object.fromEntries(HERDR.map((name) => [name, (...args: never[]) => herdr[name]?.(...args)])));
export const fsRules: { writes: boolean; reads: string | null } = { writes: true, reads: null };
function writing(path: string) {
  if (!fsRules.writes) throw new Error(`fs/promises writes only under the app folder: ${path}`);
}
function reading(path: string) {
  const root = fsRules.reads;
  if (root != null && path !== root && !path.startsWith(`${root}/`)) throw new Error(`\`${path}\` is outside every granted read root`);
}
mock.module("fs/promises", () => ({
  readFile: (path: string, encoding?: unknown) => (reading(path), Promise.resolve().then(() => (encoding ? readFileSync(path, "utf8") : new Uint8Array(readFileSync(path))))),
  writeFile: async (path: string, contents: string | Uint8Array) => (writing(path), writeFileSync(path, contents)),
  readdir: (path: string, options?: { withFileTypes?: boolean }) =>
    (reading(path),
    Promise.resolve().then(() => (options?.withFileTypes ? readdirSync(path, { withFileTypes: true }).map((entry) => ({ name: entry.name, isDirectory: () => entry.isDirectory() })) : readdirSync(path)))),
  exists: (path: string) => (reading(path), Promise.resolve(existsSync(path))),
  unlink: async (path: string) => (writing(path), unlinkSync(path)),
  rmdir: async (path: string) => (writing(path), rmdirSync(path)),
  mkdir: async (path: string, options?: { recursive?: boolean }) => {
    writing(path);
    mkdirSync(path, options);
  },
}));
