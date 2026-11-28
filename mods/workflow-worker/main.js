import { View, div } from "gpui-kit";
import * as fs from "fs/promises";
import { checking, exec, notify, props, readTextFile, watchFolder } from "herdr";
import { lateNotice, noticeFiles, remember, sortNotices, takeLease } from "./logic.js";

const LEASE_KEY = "lease";
const POSTED_KEY = "posted";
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

export default class WorkflowWorker extends View {
  init(given, cx) {
    const own = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    this.repo = own.repo ?? null;
    this.bun = own.bun ?? null;
    this.open = own.open ?? null;
    this.me = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.paths = null;
    this.watches = [];
    this.closed = false;
    if (checking() || !this.repo || !this.bun) return;
    cx.spawn(async (cx) => this.start(cx));
  }

  async close() {
    this.closed = true;
    for (const watch of this.watches) watch.cancel();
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
    await this.postAll();
    await this.follow(cx);
  }

  async follow(cx) {
    while (!this.closed) {
      const watch = watchFolder(this.paths.runs);
      this.watches.push(watch);
      let changed = null;
      try {
        changed = await watch;
      } catch {
        await cx.sleep(RETRY_MS);
      }
      this.watches = this.watches.filter((one) => one !== watch);
      if (this.closed) return;
      if (!Array.isArray(changed) || changed.includes(this.paths.runs)) await this.postAll();
      else await this.post(noticeFiles(changed, this.paths.runs));
    }
  }

  async postAll() {
    let dirs = [];
    try {
      dirs = await fs.readdir(this.paths.runs);
    } catch {
      return;
    }
    await this.post(dirs.map((dir) => `${this.paths.runs}/${dir}/notices.json`));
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
