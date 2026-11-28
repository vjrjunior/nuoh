import { View, div } from "gpui-kit";
import * as fs from "fs/promises";
import { agents, checking, exec, home, notify, panes, props, readTextFile, setShared, shared, terminals, watchFolder } from "herdr";
import { decide, slotLabel } from "../../lib/schedule.js";
import { isTrigger, nodeKind, parseWorkflow } from "../../lib/workflow.js";
import {
  AGENT_MS,
  BUSY,
  EVENT_GAP_MS,
  eventChanges,
  eventFields,
  eventMatches,
  expandFolder,
  lateNotice,
  LISTENER_RETRY_MS,
  missedNotice,
  newFiles,
  noticeFiles,
  QUIET_MS,
  remember,
  sameSummary,
  sortNotices,
  SUMMARY_KEY,
  takeLease,
  TICK_MS,
  triggersOf,
} from "./logic.js";

const LEASE_KEY = "lease";
const POSTED_KEY = "posted";
const SCHEDULE_KEY = "schedule";
const LISTENER = "nuoh.workflow-listener";
const RETRY_MS = 5000;
const COMMAND_MS = 30000;

function load(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function keep(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

async function names(dir) {
  try {
    return (await fs.readdir(dir)).sort();
  } catch {
    return null;
  }
}

export default class WorkflowWorker extends View {
  init(given, cx) {
    const own = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    this.repo = own.repo ?? null;
    this.bun = own.bun ?? null;
    this.open = own.open ?? null;
    this.me = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.paths = null;
    this.watches = [];
    this.folders = new Map();
    this.triggers = [];
    this.statuses = null;
    this.lastEvent = {};
    this.listenerTried = 0;
    this.closed = false;
    if (checking() || !this.repo || !this.bun) return;
    cx.spawn(async (cx) => this.start(cx));
  }

  async close() {
    this.closed = true;
    for (const watch of this.watches) watch.cancel();
    for (const folder of this.folders.values()) folder.watch?.cancel();
  }

  command(args) {
    return exec(this.bun, [`${this.repo}/scripts/workflow.ts`, ...args], { timeout: COMMAND_MS });
  }

  lease() {
    const next = takeLease(load(LEASE_KEY, null), this.me, Date.now());
    if (next) keep(LEASE_KEY, next);
    return next != null;
  }

  async start(cx) {
    const result = await this.command(["paths"]).catch(() => null);
    try {
      this.paths = JSON.parse(result?.stdout ?? "");
    } catch {
      this.paths = null;
    }
    if (!this.paths?.runs || this.closed) return;
    await this.loadTriggers(cx);
    cx.timer.every(TICK_MS, (cx) => cx.spawn(async (cx) => this.tick(cx)));
    cx.timer.every(AGENT_MS, (cx) => cx.spawn(async (cx) => this.events(cx)));
    if (this.paths.workflows) cx.spawn(async (cx) => this.followWorkflows(cx));
    await this.postAll();
    await this.followRuns(cx);
  }

  async watchLoop(dir, cx, changed) {
    while (!this.closed) {
      const watch = watchFolder(dir);
      this.watches.push(watch);
      let paths = null;
      try {
        paths = await watch;
      } catch {
        await cx.sleep(RETRY_MS);
      }
      this.watches = this.watches.filter((one) => one !== watch);
      if (this.closed) return;
      await changed(paths);
    }
  }

  followRuns(cx) {
    return this.watchLoop(this.paths.runs, cx, async (paths) => {
      if (!Array.isArray(paths) || paths.includes(this.paths.runs)) await this.postAll();
      else await this.post(noticeFiles(paths, this.paths.runs));
    });
  }

  followWorkflows(cx) {
    return this.watchLoop(this.paths.workflows, cx, async () => this.loadTriggers(cx));
  }

  async files() {
    const out = [];
    for (const entry of (await names(this.paths.workflows)) ?? []) {
      if (entry.endsWith(".json")) out.push({ key: entry.slice(0, -5), file: `${this.paths.workflows}/${entry}` });
      else if (!entry.startsWith(".") && !entry.includes("."))
        for (const inner of ((await names(`${this.paths.workflows}/${entry}`)) ?? []).filter((one) => one.endsWith(".json")))
          out.push({ key: `${entry}/${inner.slice(0, -5)}`, file: `${this.paths.workflows}/${entry}/${inner}` });
    }
    return out;
  }

  async repoFiles() {
    const result = await this.command(["sources", "--json"]).catch(() => null);
    try {
      const list = JSON.parse(result?.stdout ?? "[]");
      return Array.isArray(list) ? list.filter((one) => one.trusted).map((one) => ({ key: one.key, file: one.file, repo: true })) : [];
    } catch {
      return [];
    }
  }

  async loadTriggers(cx) {
    const items = [];
    for (const source of [...(await this.files()), ...(await this.repoFiles())]) {
      const text = await readTextFile(source.file).catch(() => null);
      const parsed = text ? parseWorkflow(text) : null;
      if (parsed?.ok) items.push({ name: source.key, workflow: parsed.workflow, ...(source.repo ? { file: source.file } : {}) });
    }
    this.triggers = triggersOf(items, isTrigger);
    this.syncFolders(cx);
    await this.syncListener();
  }

  publish(patch) {
    const before = shared(SUMMARY_KEY) ?? {};
    const next = { ...before };
    for (const [key, value] of Object.entries(patch)) {
      if (value == null) delete next[key];
      else next[key] = value;
    }
    for (const key of Object.keys(next)) if (key !== "listener" && !this.triggers.some((one) => one.key === key)) delete next[key];
    if (!sameSummary(before, next)) setShared(SUMMARY_KEY, next);
  }

  async fire(trigger, event) {
    const result = await this.command(["run", trigger.name, ...(trigger.file ? ["--file", trigger.file] : []), "--trigger", trigger.node.id, "--event", JSON.stringify(event), "--json"]).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
    if (result.code === BUSY) return false;
    if (result.code !== 0) {
      notify({ title: trigger.title, body: `${trigger.node.id} couldn't start a run: ${(result.stderr ?? "").replace(/^workflow: /, "").trim() || "the workflow command failed"}`, level: "error" });
      return false;
    }
    return true;
  }

  async tick() {
    if (this.closed || !this.lease()) return;
    const now = Date.now();
    const states = load(SCHEDULE_KEY, {});
    const kept = {};
    const fires = [];
    const missed = {};
    for (const trigger of this.triggers.filter((one) => nodeKind(one.node) === "schedule")) {
      const decided = decide(trigger.node.schedule, states[trigger.key], now, trigger.node.late);
      kept[trigger.key] = decided.state;
      if (decided.missed.length) {
        missed[trigger.key] = { missed: decided.missed.length, at: decided.missed.at(-1) };
        notify({ ...missedNotice(trigger.title, decided.missed.length), ...(this.open ? { action: { name: "layout.select", args: this.open } } : {}) });
      }
      if (decided.fire != null) fires.push({ trigger, event: { time: slotLabel(decided.fire, now), missed: decided.missed.length } });
    }
    keep(SCHEDULE_KEY, kept);
    if (Object.keys(missed).length) this.publish(missed);
    for (const { trigger, event } of fires) {
      const started = await this.fire(trigger, event);
      if (started && !event.missed) this.publish({ [trigger.key]: null });
    }
    if (now - this.listenerTried >= LISTENER_RETRY_MS) await this.syncListener();
  }

  async events() {
    const listed = agents() ?? [];
    const { now, changes } = eventChanges(this.statuses, listed);
    this.statuses = now;
    const watching = this.triggers.filter((one) => nodeKind(one.node) === "event");
    if (!changes.length || !watching.length || this.closed || !this.lease()) return;
    const labels = new Map((terminals() ?? []).map((terminal) => [terminal.address, terminal.labels ?? {}]));
    const cwds = new Map((panes() ?? []).map((pane) => [pane.pane, pane.cwd]));
    const stamp = Date.now();
    for (const change of changes) {
      const cwd = cwds.get(change.agent.pane) ?? null;
      for (const trigger of watching) {
        if (!eventMatches(trigger.node.event, change, cwd, labels.get(change.agent.address), home())) continue;
        const key = `${trigger.key}|${change.agent.address}`;
        if (stamp - (this.lastEvent[key] ?? 0) < EVENT_GAP_MS) continue;
        this.lastEvent[key] = stamp;
        await this.fire(trigger, eventFields(change, cwd));
      }
    }
  }

  syncFolders(cx) {
    const wanted = new Set(this.triggers.filter((one) => nodeKind(one.node) === "file").map((one) => expandFolder(one.node.file?.folder, home())));
    for (const [dir, folder] of this.folders) {
      if (wanted.has(dir)) continue;
      folder.closed = true;
      folder.watch?.cancel();
      this.folders.delete(dir);
    }
    for (const dir of wanted) {
      if (this.folders.has(dir)) continue;
      const folder = { seen: null, pending: new Set(), gen: 0, watch: null, closed: false };
      this.folders.set(dir, folder);
      cx.spawn(async (cx) => this.watchFiles(dir, folder, cx));
    }
  }

  async watchFiles(dir, folder, cx) {
    folder.seen = new Set((await names(dir)) ?? []);
    while (!this.closed && !folder.closed) {
      folder.watch = watchFolder(dir);
      try {
        await folder.watch;
      } catch {
        await cx.sleep(RETRY_MS * 6);
      }
      if (this.closed || folder.closed) return;
      const listed = await names(dir);
      if (!listed) continue;
      for (const name of listed) if (!folder.seen.has(name)) folder.pending.add(name);
      folder.gen += 1;
      const gen = folder.gen;
      cx.timer.after(QUIET_MS, (cx) => cx.spawn(async () => folder.gen === gen && this.settleFiles(dir, folder)));
    }
  }

  async settleFiles(dir, folder) {
    const listed = await names(dir);
    if (!listed || this.closed) return;
    const fresh = [...folder.pending].filter((name) => listed.includes(name));
    folder.pending.clear();
    for (const name of fresh) folder.seen.add(name);
    if (!fresh.length || !this.lease()) return;
    for (const trigger of this.triggers.filter((one) => nodeKind(one.node) === "file" && expandFolder(one.node.file?.folder, home()) === dir)) {
      for (const name of newFiles(new Set(), fresh, trigger.node.file?.match)) await this.fire(trigger, { path: `${dir}/${name}`, name });
    }
  }

  async syncListener() {
    if (this.closed || !this.paths?.port || !this.lease()) return;
    const hooks = this.triggers.some((one) => nodeKind(one.node) === "webhook");
    const live = (terminals() ?? []).filter((terminal) => terminal.labels?.[LISTENER] && terminal.state !== "dead" && terminal.state !== "exited");
    if (!hooks) {
      for (const terminal of live) await exec("hc", ["kill", terminal.address], { timeout: COMMAND_MS }).catch(() => null);
      this.publish({ listener: null });
      return;
    }
    if (live.length) return;
    this.listenerTried = Date.now();
    const script = `${this.repo}/scripts/workflow.ts`;
    const argv = [this.bun, script, "listen", "--port", String(this.paths.port), "--workflows", this.paths.workflows, "--runs", this.paths.runs];
    await exec("hc", ["run", "--bg", "--no-parent", "--label", `${LISTENER}=${this.paths.port}`, "--", ...argv], { timeout: COMMAND_MS }).catch(() => null);
  }

  async postAll() {
    const dirs = await names(this.paths.runs);
    if (dirs) await this.post(dirs.map((dir) => `${this.paths.runs}/${dir}/notices.json`));
  }

  async post(files) {
    if (!files.length || !this.lease()) return;
    const notices = [];
    for (const file of files) {
      const text = await readTextFile(file).catch(() => null);
      if (!text) continue;
      try {
        const list = JSON.parse(text);
        if (Array.isArray(list)) notices.push(...list);
      } catch {}
    }
    const posted = load(POSTED_KEY, []);
    const { show, late, old } = sortNotices(notices, posted, Date.now());
    const action = this.open ? { action: { name: "layout.select", args: this.open } } : {};
    for (const notice of show) notify({ title: notice.title, body: notice.body, level: notice.level, ...action });
    if (late.length) notify({ ...lateNotice(late), ...action });
    const ids = [...show, ...late, ...old].map((notice) => notice.id);
    if (ids.length) keep(POSTED_KEY, remember(posted, ids));
  }

  render() {
    return div();
  }
}
