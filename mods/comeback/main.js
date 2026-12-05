import { View, div } from "gpui-kit";
import * as fs from "fs/promises";
import { agents, terminals, exec, home, readTextFile, notify, nextCommand, shared, setShared, checking, window } from "herdr";
import { claudeFolder, findConfig, findTranscript, parseSession, resumeCommand, sessionFile, sessionsFolder, transcriptFile } from "../../lib/claude.js";
import { STOPS_KEY, TAIL_LINES, classify, lastError, stopNotice } from "../../lib/claude-stop.js";
import {
  armOffered,
  autoArmed,
  autoCandidate,
  CONTINUE_TRIES,
  decodeNote,
  dueStops,
  encodeNote,
  judge,
  keepArgs,
  keepStops,
  lastLine,
  looking,
  markTried,
  parseBoot,
  parseProcess,
  passRecord,
  planPass,
  stillStopped,
  stoppedNow,
  summary,
  triedNow,
} from "./logic.js";

const CHECK = 10000;
const FULL = 20;
const SETTLE = 12000;
const READY = 1.5;
const GAP = 150;
const CONFIRM = 5000;
const LEASE = 60000;
const LEASE_KEY = "comeback.pass";
const LAST_KEY = "comeback.last";
const HOLD_EVERY = 2000;
const HOLD_MAX = 12 * 60 * 60 * 1000;
const COMEBACK = { name: "comeback" };

const local = (address) => typeof address === "string" && !address.includes("/");
const stopped = (status) => status === "idle" || status === "done";
const sameNote = (a, b) =>
  Boolean(a) &&
  Boolean(b) &&
  a.session === b.session &&
  a.cwd === b.cwd &&
  (a.config ?? null) === (b.config ?? null) &&
  a.boot === b.boot &&
  a.shell.pid === b.shell.pid &&
  a.shell.start === b.shell.start &&
  a.args.join("\u0000") === b.args.join("\u0000");

export default class Comeback extends View {
  init(_props, cx) {
    this.id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.seen = {};
    this.checks = 0;
    this.checking = false;
    this.passing = false;
    this.boot = null;
    this.held = [];
    this.holding = false;
    this.statuses = {};
    this.seenStatuses = {};
    this.turned = new Set();
    this.offered = {};
    this.autoSent = {};
    this.stopping = false;
    if (checking()) return;
    cx.timer.every(CHECK, (cx) =>
      cx.spawn(async (cx) => {
        await this.check(cx);
        await this.stops(cx);
      }),
    );
    cx.spawn(async (cx) => this.startup(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "resume") await this.pass(cx, true);
        else if (command === "continue") await this.arm(cx);
      }
    });
  }

  async hc(args) {
    try {
      const result = await exec("hc", args);
      return result.code === 0 ? JSON.parse(result.stdout) : null;
    } catch {
      return null;
    }
  }

  async facts() {
    if (!this.boot) {
      try {
        const result = await exec("sysctl", ["-n", "kern.boottime"]);
        if (result.code === 0) this.boot = parseBoot(result.stdout);
      } catch {}
    }
    if (!this.boot) this.boot = parseBoot(await readTextFile("/proc/sys/kernel/random/boot_id"));
    return { boot: this.boot };
  }

  async ps(field, pid) {
    try {
      const result = await exec("ps", ["-o", field, "-p", String(pid)]);
      return result.code === 0 ? result.stdout.trim() : "";
    } catch {
      return "";
    }
  }

  labeled() {
    return (terminals() ?? []).filter((terminal) => local(terminal.address) && terminal.labels?.comeback).map((terminal) => terminal.address);
  }

  async readTerminal(address) {
    const data = await this.hc(["get", address, "--json"]);
    if (!data || data.state !== "live" || !Number.isInteger(data.pid)) return null;
    const { start, age } = parseProcess(await this.ps("lstart=,etime=", data.pid));
    return {
      address,
      where: data.labels?.where ?? address,
      pid: data.pid,
      start,
      age,
      argv: data.argv ?? null,
      foreground: data.foreground ?? null,
      app: data.status?.app ?? null,
      note: decodeNote(data.labels?.comeback),
    };
  }

  async label(address, note) {
    try {
      const result = await exec("hc", ["label", address, note ? `comeback=${encodeNote(note)}` : "comeback="]);
      return result.code === 0;
    } catch {
      return false;
    }
  }

  async screenLine(address) {
    const text = (await this.hc(["read", address, "--json"]))?.text ?? "";
    return (
      text
        .split("\n")
        .map((line) => line.trimEnd())
        .filter(Boolean)
        .at(-1) ?? ""
    );
  }

  async startup(cx) {
    const { boot } = await this.facts();
    if (!boot) return;
    for (let waited = 0; waited < SETTLE; waited += 500) {
      let pending = false;
      for (const address of this.labeled()) if (!(await this.readTerminal(address))?.foreground) pending = true;
      if (!pending) break;
      await cx.sleep(500);
    }
    await this.pass(cx, false);
  }

  async record(terminal, boot) {
    const config = await findConfig({ read: readTextFile, exec }, terminal.foreground.pid, terminal.argv, home());
    let found = null;
    try {
      found = parseSession(await readTextFile(sessionFile(claudeFolder(config, home()), terminal.foreground.pid)));
    } catch {}
    if (!found) return;
    const note = {
      v: 1,
      agent: "claude",
      session: found.session,
      cwd: found.cwd,
      ...(config ? { config } : {}),
      args: keepArgs(terminal.foreground.argv ?? []),
      boot,
      shell: { pid: terminal.pid, start: terminal.start },
      at: Date.now(),
    };
    if (!sameNote(note, terminal.note)) await this.label(terminal.address, note);
  }

  async check(cx) {
    if (this.checking) return;
    this.checking = true;
    try {
      const { boot } = await this.facts();
      if (!boot) return;
      const full = this.checks++ % FULL === 0;
      const running = new Set();
      for (const agent of agents()) {
        if (agent.app !== "claude-code" || !local(agent.address)) continue;
        running.add(agent.address);
        if (!full && this.seen[agent.address] === agent.seq) continue;
        const terminal = await this.readTerminal(agent.address);
        if (!terminal) continue;
        this.seen[agent.address] = agent.seq;
        if (judge(terminal, boot) === "running") await this.record(terminal, boot);
      }
      let waiting = false;
      for (const address of this.labeled()) {
        if (running.has(address)) continue;
        const terminal = await this.readTerminal(address);
        if (!terminal?.note) continue;
        if (judge(terminal, boot) === "quit") await this.label(address, null);
        else if (autoCandidate(terminal, boot)) waiting = true;
      }
      if (waiting) await this.pass(cx, false);
    } finally {
      this.checking = false;
    }
  }

  async folderOk(cwd) {
    try {
      return (await exec("test", ["-d", cwd])).code === 0;
    } catch {
      return false;
    }
  }

  async transcriptOf(session, config) {
    try {
      return await findTranscript(fs, claudeFolder(config, home()), session);
    } catch {
      return null;
    }
  }

  async transcriptOk(session, config) {
    return (await this.transcriptOf(session, config)) != null;
  }

  async tail(file) {
    if (!file) return null;
    try {
      const result = await exec("tail", ["-n", String(TAIL_LINES), file]);
      return result.code === 0 ? result.stdout : null;
    } catch {
      return null;
    }
  }

  async lastStop(file, now) {
    return classify(lastError(await this.tail(file)), now);
  }

  async readStop(address, now) {
    const note = decodeNote((terminals() ?? []).find((terminal) => terminal.address === address)?.labels?.comeback);
    if (!note) return null;
    let file = transcriptFile(claudeFolder(note.config, home()), note.cwd, note.session);
    let tail = await this.tail(file);
    if (tail == null) {
      file = await this.transcriptOf(note.session, note.config);
      tail = await this.tail(file);
    }
    const stop = classify(lastError(tail), now);
    if (!stop) return null;
    const info = await this.hc(["get", address, "--json"]);
    if (!info) return null;
    const armed = autoArmed(info, stop.kind, this.autoSent[address], now);
    return { address, where: info.labels?.where ?? address, kind: stop.kind, at: stop.at, until: stop.until, text: stop.text, file, armed, tries: 0 };
  }

  async stops(cx) {
    if (this.stopping) return;
    this.stopping = true;
    try {
      const now = Date.now();
      const listed = this.claudes();
      const turned = this.turned;
      this.turned = new Set();
      const found = [];
      for (const agent of listed) {
        const before = this.statuses[agent.address];
        this.statuses[agent.address] = agent.status;
        if (!stoppedNow(before, agent.status) && !(turned.has(agent.address) && stopped(agent.status))) continue;
        const stop = await this.readStop(agent.address, now);
        if (!stop || this.offered[agent.address] === stop.at) continue;
        this.offered[agent.address] = stop.at;
        found.push(stop);
      }
      const held = shared(STOPS_KEY) ?? {};
      let next = keepStops(held, listed);
      if (found.length) {
        next = { ...next, ...Object.fromEntries(found.map((stop) => [stop.address, stop])) };
        this.tell(cx, found, now);
      }
      if (JSON.stringify(next) !== JSON.stringify(held)) setShared(STOPS_KEY, next);
      await this.continueDue(now);
    } finally {
      this.stopping = false;
    }
  }

  claudes() {
    return (agents() ?? []).filter((agent) => agent.app === "claude-code" && local(agent.address));
  }

  noteTurns() {
    for (const agent of this.claudes()) {
      const before = this.seenStatuses[agent.address];
      this.seenStatuses[agent.address] = agent.status;
      if (stoppedNow(before, agent.status)) this.turned.add(agent.address);
    }
  }

  tell(cx, found, now) {
    const notice = stopNotice(found, now);
    if (!notice) return;
    const shown = { title: notice.title, body: notice.body, level: notice.level, ...(notice.auto ? {} : { action: { name: `${COMEBACK.name}.continue` } }) };
    if (looking(window())) notify(shown);
    else this.hold(cx, shown, now);
  }

  async arm() {
    const held = shared(STOPS_KEY) ?? {};
    const next = armOffered(held);
    if (next !== held) setShared(STOPS_KEY, next);
    await this.continueDue(Date.now());
  }

  async continueDue(now) {
    const held = shared(STOPS_KEY) ?? {};
    const due = dueStops(held, now);
    if (!due.length || this.passing || !this.lease()) return;
    try {
      const next = { ...held };
      for (const address of due) {
        const stop = next[address];
        const info = await this.hc(["get", address, "--json"]);
        if (!stillStopped(stop, info, await this.lastStop(stop.file, now))) {
          delete next[address];
          continue;
        }
        const idle = info.status?.state === "idle";
        const sent = await exec("hc", ["send", "--json", ...(idle ? ["--if", "idle"] : []), "--", address, "continue"]).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
        if (sent.code === 0) {
          delete next[address];
          if (stop.kind === "provider") this.autoSent[address] = now;
          continue;
        }
        const tries = (stop.tries ?? 0) + 1;
        if (tries < CONTINUE_TRIES) {
          next[address] = { ...stop, tries };
          continue;
        }
        delete next[address];
        notify({ title: "Couldn't continue Claude", body: `${stop.where}: ${String(sent.stderr || sent.stdout || "hc send failed").trim().split("\n").pop()}`, level: "error" });
      }
      setShared(STOPS_KEY, next);
    } finally {
      this.release();
    }
  }

  async openSessions(configs) {
    const files = [];
    for (const config of new Set([null, ...configs])) {
      const folder = sessionsFolder(claudeFolder(config, home()));
      try {
        for (const name of await fs.readdir(folder)) {
          if (!/^\d+\.json$/.test(name)) continue;
          const found = parseSession(await readTextFile(`${folder}/${name}`));
          if (found) files.push([name.slice(0, -5), found]);
        }
      } catch {}
    }
    if (files.length === 0) return new Set();
    const started = new Map();
    try {
      const result = await exec("env", ["TZ=UTC", "ps", "-o", "pid=,lstart=", "-p", [...new Set(files.map(([pid]) => pid))].join(",")]);
      for (const line of result.stdout.split("\n")) {
        const match = /^\s*(\d+)\s+(.+?)\s*$/.exec(line);
        if (match) started.set(match[1], match[2]);
      }
    } catch {}
    const open = new Set();
    for (const [pid, found] of files) {
      if (!started.has(pid)) continue;
      if (found.procStart === undefined || found.procStart === started.get(pid)) open.add(found.session);
    }
    return open;
  }

  async lastWords(address) {
    return lastLine((await this.hc(["read", address, "--json", "--lines", "20"]))?.text ?? "");
  }

  lease() {
    const held = shared(LEASE_KEY);
    if (held && held.owner !== this.id && held.until > Date.now()) return false;
    setShared(LEASE_KEY, { owner: this.id, until: Date.now() + LEASE });
    return true;
  }

  release() {
    if (shared(LEASE_KEY)?.owner === this.id) setShared(LEASE_KEY, null);
  }

  async pass(cx, manual) {
    if (this.passing || !this.lease()) return;
    this.passing = true;
    try {
      const { boot } = await this.facts();
      if (!boot) return;
      const found = [];
      for (const address of this.labeled()) {
        const terminal = await this.readTerminal(address);
        if (terminal?.note) found.push(terminal);
      }
      const folders = new Map();
      const transcripts = new Map();
      const transcriptKey = (session, config) => `${config ?? ""}\u0000${session}`;
      for (const { note } of found) {
        if (!folders.has(note.cwd)) folders.set(note.cwd, await this.folderOk(note.cwd));
        if (!transcripts.has(transcriptKey(note.session, note.config))) transcripts.set(transcriptKey(note.session, note.config), await this.transcriptOk(note.session, note.config));
      }
      const open = found.length > 0 ? await this.openSessions(found.map(({ note }) => note.config ?? null)) : new Set();
      const plan = planPass(found, { auto: !manual, boot, folderOk: (cwd) => folders.get(cwd), transcriptOk: (session, config) => transcripts.get(transcriptKey(session, config)), open });
      const outcome = { resumed: [], failed: [], skipped: [] };
      for (const { terminal, reason } of plan.skipped) {
        outcome.skipped.push({ where: terminal.where, reason });
        await this.label(terminal.address, markTried(terminal.note, terminal, boot, reason));
      }
      const screens = new Map();
      for (const terminal of plan.todo) screens.set(terminal.address, await this.screenLine(terminal.address));
      const sent = [];
      for (const planned of plan.todo) {
        if (planned.age < READY) await cx.sleep((READY - planned.age) * 1000);
        if (!this.lease()) break;
        const now = await this.readTerminal(planned.address);
        if (!now?.note || judge(now, boot) !== "lost" || now.note.session !== planned.note.session) continue;
        if (!manual && triedNow(now.note, now, boot)) continue;
        const command = resumeCommand(now.note);
        if (!command) continue;
        if ((await this.screenLine(now.address)) !== screens.get(now.address)) {
          outcome.skipped.push({ where: now.where, reason: "the shell was in use" });
          await this.label(now.address, markTried(now.note, now, boot, "the shell was in use"));
          continue;
        }
        if (!(await this.label(now.address, markTried(now.note, now, boot)))) continue;
        cx.notify();
        await exec("hc", ["send", now.address, command]);
        sent.push(now);
        await cx.sleep(GAP);
      }
      if (sent.length > 0) {
        await cx.sleep(CONFIRM);
        for (const terminal of sent) {
          const after = await this.readTerminal(terminal.address);
          if (after && judge(after, boot) === "running") outcome.resumed.push(terminal.where);
          else {
            const words = await this.lastWords(terminal.address);
            outcome.failed.push({ where: terminal.where, reason: words ? `exited right away: ${words}` : "exited right away" });
          }
        }
      }
      const notice = summary(outcome, manual);
      const record = passRecord(outcome, manual, Date.now());
      if (notice && (manual || looking(window()))) {
        notify(notice);
        record.notified = record.at;
      }
      setShared(LAST_KEY, record);
      if (notice && record.notified === null) this.hold(cx, notice, record.at);
    } finally {
      this.passing = false;
      this.release();
    }
  }

  hold(cx, notice, at) {
    this.held.push({ notice, at });
    if (this.holding) return;
    this.holding = true;
    cx.spawn(async (cx) => {
      try {
        while (this.held.length > 0) {
          await cx.sleep(HOLD_EVERY);
          this.deliver(Date.now());
        }
      } finally {
        this.holding = false;
      }
    });
  }

  deliver(now) {
    if (!looking(window())) {
      this.held = this.held.filter((one) => now - one.at < HOLD_MAX);
      return;
    }
    for (const { notice, at } of this.held.splice(0)) {
      notify(notice);
      const last = shared(LAST_KEY);
      if (last?.at === at) setShared(LAST_KEY, { ...last, notified: now });
    }
  }

  render() {
    if (this.turned) this.noteTurns();
    return div();
  }
}
