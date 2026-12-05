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
let env: string;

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
  env = "claude --model opus PATH=/usr/bin TERM=xterm-256color";
  Object.assign(herdr, {
    props: () => given,
    checking: () => false,
    home: () => home,
    theme: () => new Proxy({}, { get: (_target, prop) => (typeof prop === "string" ? `t.${prop}` : undefined) }),
    exec: async (command: string, args: string[]) => {
      gets.push([command, ...args]);
      if (command === "ps") return { code: 0, stdout: `${env}\n`, stderr: "" };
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

function sent(config = `${home}/.claude`) {
  const folder = `${config}/projects/-w-app`;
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
    expect(gets).toEqual([
      ["hc", "get", "t7", "--json"],
      ["ps", "-E", "-ww", "-o", "command=", "-p", "200"],
    ]);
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

  test("a Claude with its own config folder is read there, and its resume and fork set it", async () => {
    const config = `${home}/Claude Work`;
    env = `claude --model opus PATH=/usr/bin TERM=xterm-256color CLAUDE_CONFIG_DIR=${config} HOME=${home}`;
    herdr.readTextFile = (async (path: string) => (path === `${config}/sessions/200.json` ? sessionText : null)) as never;
    sent(config);
    const { draw, cx } = await open();
    expect(texts(draw())).toContain("In /w/app");
    click(byKey(draw(), "session-copy-resume"), cx);
    expect(cx.clipboard).toEqual([`cd /w/app && CLAUDE_CONFIG_DIR='${config}' claude --resume ${ID} --model opus --name login`]);
    const again = await open();
    click(byKey(again.draw(), "session-fork"), again.cx);
    expect(ran).toEqual([["tab.new", { space: "s2", folder: CWD, argv: ["env", `CLAUDE_CONFIG_DIR=${config}`, "claude", "--resume", ID, "--fork-session", "--model", "opus"] }]]);
  });

  test("a config folder found only in the terminal's argv counts when the environment can't be read", async () => {
    const config = `${home}/.claude-work`;
    info = { ...info, argv: ["/bin/zsh", "-lic", '"$@"; exec "$0" -li', "/bin/zsh", "env", `CLAUDE_CONFIG_DIR=${config}`, "claude"] };
    const exec = herdr.exec as (command: string, args: string[]) => Promise<unknown>;
    herdr.exec = (async (command: string, args: string[]) => (command === "ps" ? { code: 1, stdout: "", stderr: "" } : exec(command, args))) as never;
    herdr.readTextFile = (async (path: string) => (path === `${config}/sessions/200.json` ? sessionText : null)) as never;
    const { draw } = await open();
    expect(texts(draw())).toContain("Copy session ID");
  });

  test("the default config folder in the variable reads the default files and sets nothing", async () => {
    env = `claude PATH=/usr/bin CLAUDE_CONFIG_DIR=${home}/.claude/ HOME=${home}`;
    sent();
    const { draw, cx } = await open();
    click(byKey(draw(), "session-copy-resume"), cx);
    expect(cx.clipboard).toEqual([`cd /w/app && claude --resume ${ID} --model opus --name login`]);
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

describe("Review with…", () => {
  let repoOut: { code: number; stdout: string } | Error;
  let known: Record<string, unknown>[] | Error;
  let execs: { command: string; args: string[]; options: Record<string, unknown> }[];
  let paneList: Record<string, unknown>[];

  beforeEach(() => {
    given = { action: "review", tab: "tb1", space: "s1", overlay: "o5" };
    repoOut = { code: 0, stdout: "branch feat/login\nhead h1\nchanges 0\nbase origin/main m1\n" };
    known = [
      { key: "claude", name: "Claude Code", installed: true, run: ["claude"], icon: "icons/claude.svg", tint: false },
      { key: "gemini", name: "Gemini", installed: false, run: ["gemini"] },
      { key: "codex", name: "Codex", installed: true, run: ["codex"], icon: "icons/codex.svg", tint: true },
    ];
    execs = [];
    paneList = [
      { pane: "p1", tab: "tb1", terminal: "t1", cwd: "/w/app", program: { key: "claude" } },
      { pane: "p2", tab: "tb2", terminal: "t2", cwd: "/w/other", program: { key: "codex" } },
    ];
    Object.assign(herdr, {
      spaces: () => [{ id: "s1", machine: null, folder: "/w", tabs: [{ id: "tb1" }] }],
      panes: () => paneList,
      exec: async (command: string, args: string[], options: Record<string, unknown>) => {
        execs.push({ command, args, options });
        if (repoOut instanceof Error) throw repoOut;
        return { ...repoOut, stderr: "" };
      },
      knownAgents: async () => {
        if (known instanceof Error) throw known;
        return known;
      },
    });
  });

  test("lists the installed agents, the one already in the tab marked", async () => {
    const root = (await open()).draw();
    expect(texts(root)).toEqual(["REVIEW WITH", "Claude Code", "Already in this tab", "Codex", "Review feat/login against origin/main"]);
    expect(execs.map((call) => [call.command, call.options])).toEqual([["sh", { cwd: "/w/app", on: null }]]);
  });

  test("a click opens a Review tab in the same folder with the agent asked to review", async () => {
    const { draw } = await open();
    click(byKey(draw(), "review-codex"));
    expect(ran).toEqual([
      [
        "tab.new",
        {
          space: "s1",
          folder: "/w/app",
          argv: ["codex"],
          task: "Review the changes on feat/login against origin/main: git diff origin/main...HEAD, plus the uncommitted changes in git status. Don't change any file. List the problems you find, most severe first, each with its file and line.",
          name: "Review",
        },
      ],
    ]);
    expect(closed).toEqual(["o5"]);
  });

  test("the arrows move over the agents and Enter picks", async () => {
    const { view, draw, cx } = await open();
    const press = (key: string) => (calls(byKey(draw(), "agent-review"), "on_key_down")[0] as (event: unknown, cx: unknown) => void)({ key }, cx);
    press("down");
    expect(view.popup.at).toBe(1);
    expect(view.popup.scroll.shown).toEqual([1]);
    press("down");
    expect(view.popup.at).toBe(0);
    press("enter");
    expect((ran[0]?.[1] as Record<string, unknown>).argv).toEqual(["claude"]);
  });

  test("nothing ahead of the base and nothing uncommitted says so and lists no agent", async () => {
    repoOut = { code: 0, stdout: "branch main\nhead m1\nchanges 0\nbase origin/main m1\n" };
    expect(texts((await open()).draw())).toEqual(["REVIEW WITH", "Nothing to review against origin/main"]);
  });

  test("outside a repository it says so", async () => {
    repoOut = { code: 0, stdout: "" };
    expect(texts((await open()).draw())).toEqual(["REVIEW WITH", "Nothing to review: this tab isn't in a git repository."]);
  });

  test("agents that can't be checked, or none installed, say so", async () => {
    known = new Error("no shell");
    expect(texts((await open()).draw())).toEqual(["REVIEW WITH", "Couldn't check the installed agents."]);
    known = [{ key: "gemini", name: "Gemini", installed: false, run: ["gemini"] }];
    expect(texts((await open()).draw())).toEqual(["REVIEW WITH", "No agent is installed."]);
  });

  test("a space on another machine reads git and its agents there", async () => {
    let asked: unknown = undefined;
    herdr.spaces = () => [{ id: "s1", machine: "vps", folder: "/srv", tabs: [{ id: "tb1" }] }];
    herdr.knownAgents = (async (options: unknown) => {
      asked = options;
      return known;
    }) as never;
    await open();
    expect(execs[0]?.options).toEqual({ cwd: "/w/app", on: "vps" });
    expect(asked).toEqual({ on: "vps" });
  });

  test("closed while it reads, nothing starts", async () => {
    let release: (value: unknown) => void = () => {};
    herdr.exec = (() => new Promise((resolve) => (release = resolve))) as never;
    const { view, draw } = await open();
    expect(texts(draw())).toEqual(["REVIEW WITH", "Reading the branch…"]);
    view.close();
    release({ code: 0, stdout: "branch feat/login\nhead h1\nchanges 1\nbase main m1\n", stderr: "" });
    await flush();
    view.popup.choose(0);
    expect(ran).toEqual([]);
  });
});

describe("Codex session…", () => {
  const CODEX_ID = "01a10e88-8ea7-7be3-9f24-790580c68eb4";
  const ROLLOUT = "/Users/me/.codex/sessions/2026/12/05/rollout-2026-12-05T10-00-00-01a10e88-8ea7-7be3-9f24-790580c68eb4.jsonl";
  let lsofOut: string | Error;
  let execs: string[][];

  beforeEach(() => {
    given = { action: "codex", terminal: "t8", pane: "p1", overlay: "o4" };
    info = { address: "t8", pid: 100, cwd: CWD, foreground: { pid: 300, cwd: CWD, argv: ["codex", "--no-daemon", "-m", "gpt-5"] }, labels: { "herdr.space": "s9" } };
    lsofOut = `p300\nfcwd\nn${CWD}\nf31w\nn${ROLLOUT}\n`;
    execs = [];
    herdr.exec = (async (command: string, args: string[]) => {
      execs.push([command, ...args]);
      const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });
      if (command === "hc") return info ? ok(JSON.stringify(info)) : { code: 1, stdout: "", stderr: "no such terminal" };
      if (command === "ps" && args[0] === "-E") return ok("codex PATH=/usr/bin TERM=xterm\n");
      if (command === "ps" && args[0] === "-A") return ok("  300 100\n");
      if (command === "ps") return ok("   02:10\n");
      if (command === "lsof") {
        if (lsofOut instanceof Error) throw lsofOut;
        return ok(lsofOut);
      }
      if (command === "head") return ok(`${JSON.stringify({ type: "session_meta", payload: { id: CODEX_ID, session_id: CODEX_ID, cwd: CWD, source: "cli" } })}\n`);
      if (command === "find") return ok("");
      return { code: 1, stdout: "", stderr: "" };
    }) as never;
  });

  test("reads the rollout the Codex holds open and lists its three items", async () => {
    const root = (await open()).draw();
    expect(texts(root)).toEqual(["CODEX SESSION", "Copy session ID", CODEX_ID, "Copy resume command", `codex resume ${CODEX_ID.slice(0, 26)}…`, "Fork into new tab", "In /w/app"]);
    expect(execs.find((call) => call[0] === "lsof")).toEqual(["lsof", "-w", "-Fn", "-p", "300"]);
    expect(execs.find((call) => call[0] === "head")).toEqual(["head", "-n", "1", ROLLOUT]);
  });

  test("Copy resume command copies the cd and codex resume without the shared daemon", async () => {
    const { draw, cx } = await open();
    click(byKey(draw(), "session-copy-resume"), cx);
    expect(cx.clipboard).toEqual([`cd /w/app && codex resume --no-daemon -m gpt-5 ${CODEX_ID}`]);
    expect(notes[0]).toMatchObject({ title: "Copied" });
    expect(closed).toEqual(["o4"]);
  });

  test("Fork into new tab opens codex fork in the pane's space and the terminal's folder", async () => {
    const { draw, cx } = await open();
    click(byKey(draw(), "session-fork"), cx);
    expect(ran).toEqual([["tab.new", { space: "s2", folder: CWD, argv: ["codex", "fork", "--no-daemon", "-m", "gpt-5", CODEX_ID] }]]);
  });

  test("a Codex with nothing open and nothing written says to send it a message first", async () => {
    lsofOut = `p300\nfcwd\nn${CWD}\n`;
    expect(texts((await open()).draw())).toEqual(["CODEX SESSION", "This Codex has no session yet. Send it a message first."]);
    expect(execs.find((call) => call[0] === "find")?.slice(1)).toEqual([`${home}/.codex/sessions`, "-type", "f", "-name", "rollout-*.jsonl", "-mmin", "-4"]);
  });

  test("without lsof and without a rollout to go by, it says it can't tell", async () => {
    lsofOut = new Error("lsof: not found");
    expect(texts((await open()).draw())).toEqual(["CODEX SESSION", "Couldn't tell which session this Codex is on."]);
  });

  test("a Codex that left the terminal, or runs on another machine, says so", async () => {
    info = { address: "t8", pid: 100, foreground: { pid: 100, argv: ["-zsh"] } };
    expect(texts((await open()).draw())).toEqual(["CODEX SESSION", "Codex isn't running in this terminal anymore."]);
    given = { ...given, terminal: "vps/t8" };
    execs = [];
    expect(texts((await open()).draw())).toEqual(["CODEX SESSION", "Codex on another machine isn't supported yet."]);
    expect(execs).toEqual([]);
  });
});
