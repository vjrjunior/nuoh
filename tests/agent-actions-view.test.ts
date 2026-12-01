import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { byKey, calls, click, flush, herdr, makeCx, type Node, own, texts } from "./app-mocks";
import { removeTempDirs, tempDir } from "./helpers";

const { default: AgentActions } = await import("../mods/agent-actions/main.js");

const ID = "152ba1e2-45b7-4fc9-83c9-33b8dfdadf6e";
const CWD = "/w/app";

let home: string;
let given: Record<string, unknown>;
let info: Record<string, unknown> | null;
let sessionText: string | null;
let ran: [string, unknown][];
let notes: Record<string, unknown>[];
let closed: unknown[];
let gets: string[][];

afterEach(removeTempDirs);

beforeEach(() => {
  home = tempDir();
  given = { action: "session", terminal: "t7", pane: "p1", overlay: "o3" };
  info = { address: "t7", pid: 100, foreground: { pid: 200, argv: ["claude", "--model", "opus", "--name", "login", "fix it"] }, status: { app: "claude-code" }, labels: { "herdr.space": "s9" } };
  sessionText = JSON.stringify({ pid: 200, sessionId: ID, cwd: CWD });
  ran = [];
  notes = [];
  closed = [];
  gets = [];
  Object.assign(herdr, {
    props: () => given,
    checking: () => false,
    home: () => home,
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? `t.${prop}` : undefined) }),
    exec: async (command: string, args: string[]) => {
      gets.push([command, ...args]);
      return info ? { code: 0, stdout: JSON.stringify(info), stderr: "" } : { code: 1, stdout: "", stderr: "no such terminal" };
    },
    readTextFile: async (path: string) => (path === `${home}/.claude/sessions/200.json` ? sessionText : null),
    run: (name: string, args: unknown) => ran.push([name, args]),
    notify: (note: Record<string, unknown>) => notes.push(note),
    closeOverlay: (id: unknown) => closed.push(id),
    panes: () => [{ pane: "p1", tab: "tb1" }],
    spaces: () => [{ id: "s2", tabs: [{ id: "tb1" }] }],
  });
});

function sent() {
  const folder = `${home}/.claude/projects/-w-app`;
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/${ID}.jsonl`, "{}\n");
}

async function open(extra: Record<string, unknown> = {}) {
  const cx = makeCx(extra);
  const view = new AgentActions();
  view.init(given, cx);
  await flush();
  return { view, cx, draw: () => view.render(cx) as Node };
}

const keyPress = (root: Node, cx: unknown) => (key: string) => (calls(byKey(root, "agent-session"), "on_key_down")[0] as (event: unknown, cx: unknown) => void)({ key }, cx);

const rows = (root: Node) => ["session-copy-id", "session-copy-resume", "session-fork"].map((key) => byKey(root, key));

describe("Claude session…", () => {
  test("reads the session of the Claude in front and lists its three items", async () => {
    sent();
    const { draw } = await open();
    const root = draw();
    expect(gets).toEqual([["hc", "get", "t7", "--json"]]);
    expect(texts(root)).toEqual(["CLAUDE SESSION", "Copy session ID", ID, "Copy resume command", `claude --resume ${ID.slice(0, 23)}…`, "Fork into new tab", "In /w/app"]);
    expect(rows(root).map((row) => calls(row, "text_color")[0])).toEqual(["t.foreground", "t.foreground", "t.foreground"]);
  });

  test("Copy session ID copies it, says so and closes", async () => {
    sent();
    const { draw, cx } = await open();
    click(byKey(draw(), "session-copy-id"), cx);
    expect(cx.clipboard).toEqual([ID]);
    expect(notes).toEqual([{ title: "Copied", body: ID, level: "success", timeout: 2000 }]);
    expect(closed).toEqual(["o3"]);
  });

  test("Copy resume command copies the cd and the resume with the kept options", async () => {
    sent();
    const { draw, cx } = await open();
    click(byKey(draw(), "session-copy-resume"), cx);
    expect(cx.clipboard).toEqual([`cd /w/app && claude --resume ${ID} --model opus --name login`]);
  });

  test("Fork into new tab opens a tab in the pane's space and folder, without the name", async () => {
    sent();
    const { draw, cx } = await open();
    click(byKey(draw(), "session-fork"), cx);
    expect(ran).toEqual([["tab.new", { space: "s2", folder: CWD, argv: ["claude", "--resume", ID, "--fork-session", "--model", "opus"] }]]);
    expect(cx.clipboard).toEqual([]);
    expect(closed).toEqual(["o3"]);
  });

  test("before any message the resume and the fork are dim and do nothing", async () => {
    const { draw, cx } = await open();
    const root = draw();
    const [, resume, fork] = rows(root);
    expect(texts(resume as Node)).toEqual(["Copy resume command", "Send it a message first"]);
    expect(calls(fork as Node, "text_color")[0]).toBe("t.dim");
    click(fork as Node, cx);
    click(resume as Node, cx);
    expect(ran).toEqual([]);
    expect(cx.clipboard).toEqual([]);
    expect(closed).toEqual([]);
  });

  test("the arrows skip a dim item and Enter runs the chosen one", async () => {
    const { view, draw, cx } = await open();
    const press = keyPress(draw(), cx);
    press("down");
    expect(view.popup.at).toBe(0);
    press("enter");
    expect(cx.clipboard).toEqual([ID]);
  });

  test("Escape closes", async () => {
    const { draw, cx } = await open();
    keyPress(draw(), cx)("escape");
    expect(closed).toEqual(["o3"]);
  });

  test("a Claude that left the terminal, or has no session file, says so and lists nothing", async () => {
    info = { address: "t7", pid: 100, foreground: { pid: 100, argv: ["-zsh"] }, status: { app: "claude-code" } };
    let shown = texts((await open()).draw());
    expect(shown).toEqual(["CLAUDE SESSION", "Claude isn't running in this terminal anymore."]);
    info = { address: "t7", pid: 100, foreground: { pid: 200, argv: ["claude"] } };
    sessionText = null;
    shown = texts((await open()).draw());
    expect(shown).toEqual(["CLAUDE SESSION", "Couldn't find this Claude's session file."]);
  });

  test("a Claude on another machine isn't read", async () => {
    given = { ...given, terminal: "vps/t7" };
    expect(texts((await open()).draw())).toEqual(["CLAUDE SESSION", "Claude on another machine isn't supported yet."]);
    expect(gets).toEqual([]);
  });

  test("while it reads it says so, and a check starts nothing", async () => {
    herdr.exec = (() => new Promise(() => {})) as never;
    expect(texts((await open()).draw())).toEqual(["CLAUDE SESSION", "Reading the session…"]);
    herdr.checking = () => true;
    given = {};
    const checked = await open();
    expect(checked.view.popup).toBeUndefined();
    expect(own(checked.draw(), "child")).toEqual([]);
  });
});
