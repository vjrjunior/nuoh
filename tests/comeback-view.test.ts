import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decodeNote, encodeNote } from "../mods/comeback/logic.js";
import { herdr, makeCx } from "./app-mocks";
import { removeTempDirs, repo, tempDir } from "./helpers";

const { default: Comeback } = await import("../mods/comeback/main.js");

const BOOT = "{ sec = 1793622627, usec = 216801 } Mon Nov  2 09:30:27 2026";
const START = "Mon Nov  2 10:16:51 2026";
const cx = makeCx({ spawn() {} });

let home = "";
let agentsNow: Record<string, unknown>[] = [];
let terminal: Record<string, Record<string, any>> = {};
let calls: string[][] = [];
let notices: Record<string, unknown>[] = [];
let stuck: Record<string, string> = {};
let frontAt: Record<string, { at: number; foreground: Record<string, unknown> }> = {};
const gets: Record<string, number> = {};
let folder = "";
let sharedState: Record<string, unknown> = {};
let screens: Record<string, string[]> = {};
let ages: Record<string, string> = {};
let down = false;
let labelFails = false;
let startOf: Record<string, string> = {};
let dead = new Set<string>();
let windowNow: { active: boolean; visible: boolean } | null = { active: true, visible: true };
let sendFails = false;
let envOf: Record<string, string> = {};

function session(pid: number, data: Record<string, unknown>, config = join(home, ".claude")) {
  mkdirSync(join(config, "sessions"), { recursive: true });
  writeFileSync(join(config, "sessions", `${pid}.json`), JSON.stringify({ pid, ...data }));
}

function respond(command: string, args: string[]) {
  const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });
  if (command === "hc" && args[0] === "get" && down) return { code: 1, stdout: "", stderr: "core unavailable" };
  if (command === "hc" && args[0] === "get") {
    const address = args[1] as string;
    gets[address] = (gets[address] ?? 0) + 1;
    const swap = frontAt[address];
    if (swap && gets[address] >= swap.at && terminal[address]) terminal[address].foreground = swap.foreground;
    const found = terminal[address];
    return found ? ok(JSON.stringify({ address: args[1], state: "live", labels: {}, ...found })) : { code: 1, stdout: "", stderr: "no such terminal" };
  }
  if (command === "hc" && args[0] === "ls") return ok(JSON.stringify({ terminals: Object.keys(terminal).map((address) => ({ address, state: "live" })) }));
  if (command === "hc" && args[0] === "label" && labelFails) return { code: 1, stdout: "", stderr: "label failed" };
  if (command === "hc" && args[0] === "label") {
    const [, address, pair] = args as [string, string, string];
    const key = pair.slice(0, pair.indexOf("="));
    const value = pair.slice(pair.indexOf("=") + 1);
    const found = terminal[address];
    if (found) {
      found.labels = { ...(found.labels ?? {}) };
      if (value) found.labels[key] = value;
      else delete found.labels[key];
    }
    return ok("{}");
  }
  if (command === "hc" && args[0] === "send" && sendFails) return { code: 1, stdout: "", stderr: "terminal t9 is busy" };
  if (command === "hc" && args[0] === "send") {
    const address = args[1] as string;
    if (!(address in stuck) && terminal[address]) terminal[address].foreground = { pid: 900, argv: ["claude", "--resume", "abc-1"] };
    return ok("{}");
  }
  if (command === "hc" && args[0] === "read") {
    const address = args[1] as string;
    const queued = screens[address];
    const text = queued && queued.length > 1 ? (queued.shift() as string) : (queued?.[0] ?? stuck[address] ?? "");
    return ok(JSON.stringify({ text, complete: true }));
  }
  if (command === "env" && args[1] === "ps") {
    const pids = (args[5] ?? "").split(",").filter((pid) => !dead.has(pid));
    return ok(pids.map((pid) => `${pid} ${startOf[pid] ?? START}`).join("\n"));
  }
  if (command === "test") return { code: existsSync(args[1] as string) ? 0 : 1, stdout: "", stderr: "" };
  if (command === "ps" && args[1] === "pid=") return ok(`${(args[3] ?? "").split(",").join("\n")}\n`);
  if (command === "ps" && args[0] === "-E") return ok(`${envOf[args.at(-1) as string] ?? "claude PATH=/usr/bin TERM=xterm-256color"}\n`);
  if (command === "ps") {
    const owner = Object.keys(terminal).find((address) => String(terminal[address]?.pid) === args.at(-1));
    return ok(`${START}                  ${(owner && ages[owner]) || "00:30"}\n`);
  }
  if (command === "sysctl") return ok(BOOT);
  if (command === "tail") {
    if (!existsSync(args[2] as string)) return { code: 1, stdout: "", stderr: "No such file" };
    return ok(`${readFileSync(args[2] as string, "utf8").trimEnd().split("\n").slice(-Number(args[1])).join("\n")}\n`);
  }
  return ok("");
}

beforeEach(() => {
  home = tempDir();
  agentsNow = [];
  terminal = {};
  calls = [];
  notices = [];
  stuck = {};
  frontAt = {};
  for (const key of Object.keys(gets)) delete gets[key];
  folder = tempDir();
  sharedState = {};
  screens = {};
  ages = {};
  down = false;
  labelFails = false;
  startOf = {};
  dead = new Set();
  windowNow = { active: true, visible: true };
  sendFails = false;
  envOf = {};
  Object.assign(herdr, {
    window: () => windowNow,
    shared: (key: string) => sharedState[key],
    setShared: (key: string, value: unknown) => {
      sharedState[key] = value;
      return null;
    },
    terminals: () => Object.entries(terminal).map(([address, found]) => ({ address, state: "live", labels: found.labels ?? {} })),
    home: () => home,
    agents: () => agentsNow,
    notify: (notice: Record<string, unknown>) => {
      notices.push(notice);
      return "n1";
    },
    readTextFile: async (path: string) => {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return null;
      }
    },
    exec: async (command: string, args: string[]) => {
      calls.push([command, ...args]);
      return respond(command, args);
    },
    nextCommand: () => new Promise(() => {}),
  });
});

afterEach(removeTempDirs);

const labelOf = (address: string) => terminal[address]?.labels?.comeback as string | undefined;
const labelCalls = () => calls.filter((call) => call[0] === "hc" && call[1] === "label").map((call) => call.slice(1));
const getCalls = () => calls.filter((call) => call[0] === "hc" && call[1] === "get").map((call) => call[2]);

function newView() {
  const view = new Comeback();
  view.init({}, cx);
  return view;
}

function runningClaude() {
  agentsNow = [{ address: "t4", app: "claude-code", seq: 1 }];
  terminal.t4 = { pid: 100, foreground: { pid: 200, argv: ["claude", "--dangerously-skip-permissions", "fix it"] }, status: { app: "claude-code" }, labels: { where: "app / 1" } };
  session(200, { sessionId: "abc-1", cwd: "/w/app" });
}

describe("noting", () => {
  test("records the conversation of a running Claude", async () => {
    runningClaude();
    await newView().check(cx);
    expect(decodeNote(labelOf("t4"))).toMatchObject({
      session: "abc-1",
      cwd: "/w/app",
      args: ["--dangerously-skip-permissions"],
      boot: "1793622627",
      shell: { pid: 100, start: START },
    });
  });

  test("records a Claude started through a wrapper", async () => {
    runningClaude();
    terminal.t4 = { ...terminal.t4, foreground: { pid: 200, argv: ["node", "/x/cli.js"] } };
    await newView().check(cx);
    expect(decodeNote(labelOf("t4"))?.session).toBe("abc-1");
  });

  test("follows a new conversation in the same Claude", async () => {
    runningClaude();
    const view = newView();
    await view.check(cx);
    session(200, { sessionId: "abc-2", cwd: "/w/app" });
    agentsNow = [{ address: "t4", app: "claude-code", seq: 2 }];
    await view.check(cx);
    expect(decodeNote(labelOf("t4"))?.session).toBe("abc-2");
  });

  test("writes nothing when nothing changed", async () => {
    runningClaude();
    const view = newView();
    await view.check(cx);
    const writes = labelCalls().length;
    await view.check(cx);
    expect(labelCalls()).toHaveLength(writes);
  });

  test("forgets a Claude the person quit", async () => {
    runningClaude();
    const view = newView();
    await view.check(cx);
    terminal.t4 = { ...terminal.t4, foreground: { pid: 100, argv: ["/bin/zsh", "-l"] }, status: null };
    agentsNow = [];
    await view.check(cx);
    expect(labelCalls().at(-1)).toEqual(["label", "t4", "comeback="]);
    expect(labelOf("t4")).toBeUndefined();
  });

  test("records a Claude's own config folder, read from its environment, and its session there", async () => {
    runningClaude();
    const config = join(home, "Claude Work");
    envOf["200"] = `claude --dangerously-skip-permissions PATH=/usr/bin TERM=xterm CLAUDE_CONFIG_DIR=${config} HOME=${home}`;
    session(200, { sessionId: "abc-cw", cwd: "/w/app" }, config);
    await newView().check(cx);
    expect(decodeNote(labelOf("t4"))).toMatchObject({ session: "abc-cw", config });
  });

  test("a Claude on the default config folder is noted without one", async () => {
    runningClaude();
    envOf["200"] = `claude PATH=/usr/bin TERM=xterm CLAUDE_CONFIG_DIR=${home}/.claude HOME=${home}`;
    await newView().check(cx);
    expect(decodeNote(labelOf("t4"))).not.toHaveProperty("config");
    expect(decodeNote(labelOf("t4"))?.session).toBe("abc-1");
  });

  test("leaves remote terminals alone", async () => {
    agentsNow = [{ address: "box/t2", app: "claude-code", seq: 1 }];
    await newView().check(cx);
    expect(getCalls()).not.toContain("box/t2");
  });
});

const OLD_BOOT = "1700000000";

function lostTerminal(address: string, session = "abc-1") {
  const note = { v: 1, agent: "claude", session, cwd: folder, args: ["--dangerously-skip-permissions"], boot: OLD_BOOT, shell: { pid: 100, start: START }, at: 1 };
  terminal[address] = { pid: 300, foreground: { pid: 300, argv: ["/bin/zsh", "-l"] }, status: null, labels: { where: "app / 1", comeback: encodeNote(note) } };
  mkdirSync(join(home, ".claude/projects/-w-app"), { recursive: true });
  writeFileSync(join(home, ".claude/projects/-w-app", `${session}.jsonl`), "{}\n");
}

const sendCalls = () => calls.filter((call) => call[0] === "hc" && call[1] === "send").map((call) => call.slice(1));

describe("resuming", () => {
  test("types the resume command once into a lost terminal", async () => {
    lostTerminal("t8");
    await newView().pass(cx, false);
    expect(sendCalls()).toEqual([["send", "t8", `cd ${folder} && claude --resume abc-1 --dangerously-skip-permissions`]]);
    expect(decodeNote(labelOf("t8"))?.tried).toBeDefined();
  });

  test("a second copy does not type again", async () => {
    lostTerminal("t8");
    stuck.t8 = "vjr@mac app % ";
    await newView().pass(cx, false);
    await newView().pass(cx, false);
    expect(sendCalls()).toHaveLength(1);
  });

  test("never types when the shell is no longer in front", async () => {
    lostTerminal("t8");
    frontAt.t8 = { at: 2, foreground: { pid: 900, argv: ["claude"] } };
    await newView().pass(cx, false);
    expect(sendCalls()).toEqual([]);
  });

  test("the manual command tries a tried terminal again", async () => {
    lostTerminal("t8");
    stuck.t8 = "vjr@mac app % ";
    const view = newView();
    await view.pass(cx, false);
    await view.pass(cx, true);
    expect(sendCalls()).toHaveLength(2);
  });

  test("notifies what came back", async () => {
    lostTerminal("t8");
    await newView().pass(cx, false);
    expect(notices.at(-1)).toMatchObject({ title: "Resumed 1 Claude conversation", body: "app / 1", level: "success" });
  });

  test("notifies what failed, with the last line", async () => {
    lostTerminal("t8");
    stuck.t8 = "Error: no conversation found\nvjr@mac app % ";
    await newView().pass(cx, false);
    expect(notices.at(-1)).toMatchObject({ title: "Couldn't resume 1 Claude conversation", level: "warning" });
    expect(String(notices.at(-1)?.body)).toContain("exited right away: Error: no conversation found");
  });

  test("resumes a conversation in its own config folder with the variable set for that command", async () => {
    const config = join(home, ".claude-work");
    lostTerminal("t8");
    const label = decodeNote(terminal.t8!.labels.comeback);
    terminal.t8!.labels.comeback = encodeNote({ ...label, session: "abc-cw", config });
    mkdirSync(join(config, "projects/-w-app"), { recursive: true });
    writeFileSync(join(config, "projects/-w-app/abc-cw.jsonl"), "{}\n");
    await newView().pass(cx, false);
    expect(sendCalls()).toEqual([["send", "t8", `cd ${folder} && CLAUDE_CONFIG_DIR=${config} claude --resume abc-cw --dangerously-skip-permissions`]]);
  });

  test("a conversation missing from its own config folder isn't resumed from the default one", async () => {
    lostTerminal("t8");
    const label = decodeNote(terminal.t8!.labels.comeback);
    terminal.t8!.labels.comeback = encodeNote({ ...label, config: join(home, ".claude-work") });
    await newView().pass(cx, true);
    expect(sendCalls()).toEqual([]);
    expect(String(notices.at(-1)?.body)).toContain("no saved conversation");
  });

  test("a conversation open in another terminal with its own config folder is left alone", async () => {
    const config = join(home, ".claude-work");
    lostTerminal("t8");
    const label = decodeNote(terminal.t8!.labels.comeback);
    terminal.t8!.labels.comeback = encodeNote({ ...label, config });
    mkdirSync(join(config, "projects/-w-app"), { recursive: true });
    writeFileSync(join(config, "projects/-w-app/abc-1.jsonl"), "{}\n");
    session(4242, { sessionId: "abc-1", cwd: folder, procStart: START }, config);
    await newView().pass(cx, true);
    expect(sendCalls()).toEqual([]);
    expect(String(notices.at(-1)?.body)).toContain("open in another terminal");
  });

  test("a conversation open in another terminal is left alone", async () => {
    lostTerminal("t8");
    session(4242, { sessionId: "abc-1", cwd: folder, procStart: START });
    await newView().pass(cx, true);
    expect(sendCalls()).toEqual([]);
    expect(String(notices.at(-1)?.body)).toContain("open in another terminal");
  });

  test("the manual command says when there is nothing to resume", async () => {
    await newView().pass(cx, true);
    expect(notices.at(-1)).toMatchObject({ title: "No Claude conversation to resume", level: "info" });
  });

  test("the automatic pass stays quiet with nothing to resume", async () => {
    await newView().pass(cx, false);
    expect(notices).toEqual([]);
  });
});

describe("waiting for the person", () => {
  const LAST = "comeback.last";

  function holdingCx() {
    const spawned: ((cx: unknown) => Promise<void>)[] = [];
    let sleeps = 0;
    const holder = makeCx({
      spawn: (work: (cx: unknown) => Promise<void>) => void spawned.push(work),
      sleep: async () => {
        sleeps += 1;
      },
    });
    return { holder, spawned, sleeps: () => sleeps };
  }

  test("an inactive window holds the automatic pass's toast", async () => {
    lostTerminal("t8");
    windowNow = { active: false, visible: true };
    const view = newView();
    const { holder, spawned } = holdingCx();
    await view.pass(holder, false);
    expect(notices).toEqual([]);
    expect(spawned).toHaveLength(1);
    view.deliver(Date.now());
    windowNow = { active: true, visible: false };
    view.deliver(Date.now());
    expect(notices).toEqual([]);
    expect(sharedState[LAST]).toMatchObject({ manual: false, resumed: ["app / 1"], notified: null });
  });

  test("the held toast goes out when the window is active and visible again, and the record says when", async () => {
    lostTerminal("t8");
    windowNow = { active: false, visible: false };
    const view = newView();
    const { holder, spawned } = holdingCx();
    await view.pass(holder, false);
    const at = (sharedState[LAST] as { at: number }).at;
    windowNow = { active: true, visible: true };
    await spawned[0]!(holder);
    expect(notices).toEqual([expect.objectContaining({ title: "Resumed 1 Claude conversation", timeout: 15000 })]);
    expect((sharedState[LAST] as { notified: number }).notified).toBeGreaterThanOrEqual(at);
    view.deliver(Date.now());
    expect(notices).toHaveLength(1);
  });

  test("a toast held for 12 hours is dropped", async () => {
    lostTerminal("t8");
    windowNow = { active: false, visible: true };
    const view = newView();
    const { holder } = holdingCx();
    await view.pass(holder, false);
    const at = (sharedState[LAST] as { at: number }).at;
    view.deliver(at + 12 * 60 * 60 * 1000);
    windowNow = { active: true, visible: true };
    view.deliver(at + 12 * 60 * 60 * 1000 + 2000);
    expect(notices).toEqual([]);
  });

  test("the manual pass posts at once, even with the window away", async () => {
    windowNow = { active: false, visible: false };
    const { holder, spawned } = holdingCx();
    await newView().pass(holder, true);
    expect(notices).toEqual([expect.objectContaining({ title: "No Claude conversation to resume", timeout: 3000 })]);
    expect(spawned).toEqual([]);
    expect(sharedState[LAST]).toMatchObject({ manual: true, resumed: [], failed: [], skipped: [] });
    expect((sharedState[LAST] as { notified: number | null }).notified).not.toBeNull();
  });

  test("every pass writes comeback.last, a quiet one too", async () => {
    await newView().pass(cx, false);
    expect(sharedState[LAST]).toMatchObject({ manual: false, resumed: [], failed: [], skipped: [], notified: null });
    expect(typeof (sharedState[LAST] as { at: number }).at).toBe("number");
  });
});

describe("review fixes", () => {
  test("never types into a shell that had something else in front first", async () => {
    lostTerminal("t8");
    terminal.t8.foreground = { pid: 500, argv: ["npm", "run", "dev"] };
    const view = newView();
    await view.pass(cx, false);
    expect(decodeNote(labelOf("t8"))?.tried?.reason).toBe("something else is running there");
    terminal.t8.foreground = { pid: 300, argv: ["/bin/zsh", "-l"] };
    await view.check(cx);
    expect(sendCalls()).toEqual([]);
  });

  test("a shell that changes before the send is left alone", async () => {
    lostTerminal("t8");
    screens.t8 = ["➜ ", "➜ rm -rf "];
    await newView().pass(cx, false);
    expect(sendCalls()).toEqual([]);
    expect(decodeNote(labelOf("t8"))?.tried?.reason).toBe("the shell was in use");
  });

  test("two copies passing at once type once per terminal", async () => {
    lostTerminal("t1", "s1");
    lostTerminal("t2", "s2");
    lostTerminal("t3", "s3");
    await Promise.all([newView().pass(cx, false), newView().pass(cx, false)]);
    expect(sendCalls().map((call) => call[1]).sort()).toEqual(["t1", "t2", "t3"]);
  });

  test("a failed read does not forget a noted terminal", async () => {
    runningClaude();
    const view = newView();
    await view.check(cx);
    agentsNow = [];
    down = true;
    await view.check(cx);
    down = false;
    dead.add("200");
    terminal.t4 = { ...terminal.t4, pid: 300, foreground: { pid: 300, argv: ["/bin/zsh", "-l"] }, status: null };
    mkdirSync(join(home, ".claude/projects/-w-app"), { recursive: true });
    writeFileSync(join(home, ".claude/projects/-w-app/abc-1.jsonl"), "{}\n");
    const note = decodeNote(labelOf("t4"));
    terminal.t4.labels.comeback = encodeNote({ ...(note as NonNullable<typeof note>), boot: OLD_BOOT, cwd: folder });
    await view.check(cx);
    expect(sendCalls().map((call) => call[1])).toEqual(["t4"]);
  });

  test("an old lost shell does not start a pass on every check", async () => {
    lostTerminal("t8");
    ages.t8 = "05:00";
    const view = newView();
    let passes = 0;
    const pass = view.pass.bind(view);
    view.pass = async (...args: unknown[]) => {
      passes++;
      return pass(...args);
    };
    await view.check(cx);
    await view.check(cx);
    expect(passes).toBe(0);
  });

  test("a dead Claude's file with a reused pid does not block a resume", async () => {
    lostTerminal("t8");
    session(4242, { sessionId: "abc-1", cwd: folder, procStart: "Mon Nov  2 01:00:00 2026" });
    await newView().pass(cx, false);
    expect(sendCalls().map((call) => call[1])).toEqual(["t8"]);
  });

  test("nothing is typed when the tried mark can't be written", async () => {
    lostTerminal("t8");
    labelFails = true;
    await newView().pass(cx, false);
    expect(sendCalls()).toEqual([]);
  });
});

describe("while Herdr checks the mod", () => {
  test("starts no timer and no task", () => {
    let started = 0;
    herdr.checking = () => true;
    try {
      const view = new Comeback();
      view.init({}, { ...cx, timer: { every: () => started++ }, spawn: () => started++ });
    } finally {
      delete herdr.checking;
    }
    expect(started).toBe(0);
  });
});

describe("a Claude stopped by its limit or a provider error", () => {
  const SESSION = "abc-1";
  const stops = () => (sharedState["claude.stops"] ?? {}) as Record<string, Record<string, unknown>>;
  const tails = () => calls.filter((call) => call[0] === "tail");
  const sends = () => calls.filter((call) => call[0] === "hc" && call[1] === "send");
  const transcript = () => join(home, ".claude/projects", "-w-app", `${SESSION}.jsonl`);

  function stoppedClaude(fixture: string, labels: Record<string, string> = {}) {
    const note = { v: 1, agent: "claude", session: SESSION, cwd: "/w/app", args: [], boot: "1793622627", shell: { pid: 100, start: START }, at: 1 };
    terminal.t9 = { pid: 100, foreground: { pid: 200, argv: ["claude"] }, status: { app: "claude-code", state: "working" }, labels: { where: "app › login", comeback: encodeNote(note), ...labels } };
    agentsNow = [{ address: "t9", app: "claude-code", seq: 1, status: "working" }];
    mkdirSync(join(home, ".claude/projects", "-w-app"), { recursive: true });
    writeFileSync(transcript(), readFileSync(join(repo, "tests/fixtures/claude-stop", `${fixture}.jsonl`), "utf8"));
  }

  function stopNow(status = "idle") {
    agentsNow = [{ address: "t9", app: "claude-code", seq: 2, status }];
    terminal.t9.status = { app: "claude-code", state: status };
  }

  function errorAgain(at: string) {
    const entry = { type: "assistant", error: "server_error", isApiErrorMessage: true, message: { content: [{ type: "text", text: "API Error: The response stopped arriving." }] }, timestamp: at };
    appendFileSync(transcript(), `${JSON.stringify(entry)}\n`);
  }

  function limitIn(ms: number) {
    const entry = { type: "assistant", error: "rate_limit", isApiErrorMessage: true, message: { content: [{ type: "text", text: "You've hit your limit" }] }, quotaLimits: { resetsAt: Math.floor((Date.now() + ms) / 1000) }, timestamp: new Date().toISOString() };
    appendFileSync(transcript(), `${JSON.stringify(entry)}\n`);
  }

  test("is read from the Claude's own config folder", async () => {
    const config = join(home, ".claude-work");
    stoppedClaude("limit");
    terminal.t9!.labels.comeback = encodeNote({ ...decodeNote(terminal.t9!.labels.comeback), config });
    const file = join(config, "projects", "-w-app", `${SESSION}.jsonl`);
    mkdirSync(join(config, "projects", "-w-app"), { recursive: true });
    writeFileSync(file, readFileSync(transcript(), "utf8"));
    const view = newView();
    await view.stops(cx);
    stopNow();
    await view.stops(cx);
    expect(tails()).toEqual([["tail", "-n", "5", file]]);
    expect(stops().t9).toMatchObject({ kind: "limit", file });
  });

  test("is read once, when it turns idle, and offered in one toast that runs Comeback's continue", async () => {
    stoppedClaude("limit");
    const view = newView();
    await view.stops(cx);
    expect(tails()).toEqual([]);
    stopNow();
    await view.stops(cx);
    expect(tails()).toEqual([["tail", "-n", "5", transcript()]]);
    expect(notices).toEqual([{ title: "Claude hit its limit", body: expect.stringMatching(/^app › login · resets .+\. Click to continue\.$/), level: "warning", action: { name: "comeback.continue" } }]);
    expect(stops().t9).toMatchObject({ kind: "limit", until: 1795539600000, armed: false, where: "app › login" });
    await view.stops(cx);
    expect(tails()).toHaveLength(1);
    expect(notices).toHaveLength(1);
  });

  test("nothing is read for a Claude first seen idle, or one that turns idle with no error last", async () => {
    stoppedClaude("continued");
    stopNow();
    const view = newView();
    await view.stops(cx);
    expect(tails()).toEqual([]);
    agentsNow = [{ address: "t9", app: "claude-code", seq: 3, status: "working" }];
    await view.stops(cx);
    stopNow("done");
    await view.stops(cx);
    expect(tails()).toHaveLength(1);
    expect(stops()).toEqual({});
    expect(notices).toEqual([]);
  });

  test("a click arms the offered stop, and at its time Comeback types continue", async () => {
    stoppedClaude("limit");
    limitIn(60 * 60 * 1000);
    const view = newView();
    await view.stops(cx);
    stopNow();
    await view.stops(cx);
    await view.arm(cx);
    expect(stops().t9?.armed).toBe(true);
    expect(sends()).toEqual([]);
    stops().t9.until = Date.now() - 1;
    await view.stops(cx);
    expect(sends()).toEqual([["hc", "send", "--json", "--if", "idle", "--", "t9", "continue"]]);
    expect(stops()).toEqual({});
  });

  test("a provider error continues as soon as it is clicked, and a done Claude is typed into without --if", async () => {
    stoppedClaude("asleep");
    const view = newView();
    await view.stops(cx);
    stopNow("done");
    await view.stops(cx);
    expect(notices[0]).toMatchObject({ title: "Claude stopped on a provider error", body: "app › login · provider error. Click to continue." });
    await view.arm(cx);
    expect(sends()).toEqual([["hc", "send", "--json", "--", "t9", "continue"]]);
  });

  test("gives up when the person already continued, or the Claude works again", async () => {
    stoppedClaude("asleep");
    const view = newView();
    await view.stops(cx);
    stopNow();
    await view.stops(cx);
    appendFileSync(transcript(), '{"type":"user","message":{"content":"continue"},"timestamp":"2026-11-30T10:00:00Z"}\n');
    await view.arm(cx);
    expect(sends()).toEqual([]);
    expect(stops()).toEqual({});

    agentsNow = [{ address: "t9", app: "claude-code", seq: 3, status: "working" }];
    await view.stops(cx);
    errorAgain("2026-11-30T11:00:00Z");
    stopNow();
    await view.stops(cx);
    expect(Object.keys(stops())).toEqual(["t9"]);
    agentsNow = [{ address: "t9", app: "claude-code", seq: 4, status: "working" }];
    await view.stops(cx);
    expect(stops()).toEqual({});
  });

  test("a turn shorter than the check still counts: the window's updates note it, and the same error isn't offered twice", async () => {
    stoppedClaude("limit");
    stopNow();
    const view = newView();
    await view.stops(cx);
    expect(tails()).toEqual([]);
    const turn = (status: string) => {
      agentsNow = [{ address: "t9", app: "claude-code", seq: 9, status }];
      view.render();
    };
    turn("working");
    turn("idle");
    await view.stops(cx);
    expect(tails()).toHaveLength(1);
    expect(notices).toHaveLength(1);
    turn("working");
    turn("done");
    await view.stops(cx);
    expect(tails()).toHaveLength(2);
    expect(notices).toHaveLength(1);
    errorAgain("2026-11-30T11:00:00Z");
    turn("working");
    turn("idle");
    await view.stops(cx);
    expect(notices).toHaveLength(2);
  });

  test("the label continue=auto arms it without a click, and the toast says so", async () => {
    stoppedClaude("limit", { continue: "auto" });
    limitIn(60 * 60 * 1000);
    const view = newView();
    await view.stops(cx);
    stopNow();
    await view.stops(cx);
    expect(stops().t9?.armed).toBe(true);
    expect(notices[0]?.action).toBeUndefined();
    expect(String(notices[0]?.body)).toMatch(/It continues at .+ on its own\.$/);
  });

  test("only the exact label arms it", async () => {
    stoppedClaude("limit", { continue: "auto; rm -rf ~" });
    const view = newView();
    await view.stops(cx);
    stopNow();
    await view.stops(cx);
    expect(stops().t9?.armed).toBe(false);
  });

  test("an auto provider continue isn't armed again within ten minutes, so a down provider can't loop", async () => {
    stoppedClaude("asleep", { continue: "auto" });
    const view = newView();
    await view.stops(cx);
    stopNow();
    await view.stops(cx);
    expect(sends()).toHaveLength(1);
    agentsNow = [{ address: "t9", app: "claude-code", seq: 5, status: "working" }];
    await view.stops(cx);
    errorAgain("2026-11-30T11:00:00Z");
    stopNow();
    await view.stops(cx);
    expect(stops().t9?.armed).toBe(false);
    expect(sends()).toHaveLength(1);
  });

  test("a send that fails is tried three times, then said in an error toast", async () => {
    stoppedClaude("asleep");
    sendFails = true;
    const view = newView();
    await view.stops(cx);
    stopNow();
    await view.stops(cx);
    await view.arm(cx);
    expect(stops().t9?.tries).toBe(1);
    await view.stops(cx);
    await view.stops(cx);
    expect(sends()).toHaveLength(3);
    expect(stops()).toEqual({});
    expect(notices.at(-1)).toEqual({ title: "Couldn't continue Claude", body: "app › login: terminal t9 is busy", level: "error" });
  });

  test("a toast waits until the person looks at the window", async () => {
    stoppedClaude("asleep");
    windowNow = { active: false, visible: true };
    const view = newView();
    await view.stops(cx);
    stopNow();
    await view.stops(cx);
    expect(notices).toEqual([]);
    windowNow = { active: true, visible: true };
    view.deliver(Date.now());
    expect(notices[0]?.title).toBe("Claude stopped on a provider error");
  });
});
