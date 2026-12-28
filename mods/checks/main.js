import { View, div } from "gpui-kit";
import { checking, exec, nextCommand, notify, panes, run, setShared, shared, spaces, window } from "herdr";
import { PLACES_KEY, placeOf, readPlaces } from "../../lib/checkouts.js";
import { CHECKS_KEY, failuresToTell, LOW_POINTS, nextWait, noticeOf, stateOf, targetsOf, WAIT } from "../../lib/checks.js";
import { parseCheckouts, pushesOf, READ_CHECKOUTS } from "./git.js";
import { askGithub } from "./github.js";

const CHECKS = { name: "checks" };
const TICK_MS = 2000;
const GIT_MS = 20000;
const SETTLE_MS = 30000;
const TOLD_KEY = "checks.told";
const LINES_KEY = "spaces-tree.lines";

function readTold() {
  try {
    const told = JSON.parse(localStorage.getItem(TOLD_KEY) ?? "{}");
    return told && typeof told === "object" && !Array.isArray(told) ? told : {};
  } catch {
    return {};
  }
}

function keepTold(told) {
  try {
    localStorage.setItem(TOLD_KEY, JSON.stringify(told));
  } catch {}
}

export default class Checks extends View {
  init(_props, cx) {
    this.local = [];
    this.far = [];
    this.pushes = null;
    this.pushedAt = -Infinity;
    this.gitAt = 0;
    this.askAt = 0;
    this.remaining = null;
    this.since = {};
    this.told = readTold();
    this.busy = false;
    this.hidden = false;
    this.startedAt = Date.now();
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.spawn(() => this.listen());
    this.tick(cx);
  }

  async listen() {
    for (;;) {
      const command = await nextCommand();
      if (typeof command !== "string") return;
      const cut = command.indexOf(":");
      if (cut > 0 && command.slice(0, cut) === "show") this.show(command.slice(cut + 1));
    }
  }

  show(id) {
    const space = spaces().find((one) => one.id === id);
    if (!space) return;
    if (!space.active) run("space.select", { id });
    run("layout.select", { stack: "views", child: "workspace" });
    run("layout.select", { stack: "panel-body", child: "changes" });
    run("layout.show", { id: "panel" });
  }

  tick(cx) {
    if (window()?.visible === false) {
      this.hidden = true;
      return;
    }
    const now = Date.now();
    if (this.hidden) {
      this.hidden = false;
      this.gitAt = 0;
      this.hurry();
    }
    if (this.busy || (now < this.gitAt && now < this.askAt)) return;
    this.busy = true;
    cx.spawn(async () => {
      try {
        await this.look(now);
      } catch {
        this.askAt = Date.now() + WAIT.idle;
      }
      this.busy = false;
    });
  }

  hurry() {
    if (this.remaining == null || this.remaining >= LOW_POINTS) this.askAt = 0;
  }

  folders() {
    const places = readPlaces(shared(PLACES_KEY));
    const all = panes();
    const byMachine = new Map();
    for (const space of spaces()) {
      const folder = placeOf(space, all, places);
      if (!folder) continue;
      const on = space.machine ?? null;
      byMachine.set(on, (byMachine.get(on) ?? new Set()).add(folder));
    }
    return byMachine;
  }

  async read(on, folders) {
    const result = await exec("sh", ["-c", READ_CHECKOUTS, "sh", ...folders], { on }).catch(() => null);
    return result ? parseCheckouts(result.stdout, on) : null;
  }

  async look(now) {
    const byMachine = this.folders();
    const near = byMachine.get(null);
    this.local = near ? ((await this.read(null, near)) ?? this.local) : [];
    this.gitAt = now + GIT_MS;
    const pushes = pushesOf(this.local);
    if (pushes !== this.pushes) {
      if (this.pushes !== null) this.pushedAt = now;
      this.pushes = pushes;
      this.hurry();
    }
    if (now < this.askAt) return;
    const machines = [...byMachine].filter(([on]) => on !== null);
    const far = await Promise.all(machines.map(async ([on, folders]) => (await this.read(on, folders)) ?? this.far.filter((one) => one.on === on)));
    this.far = far.flat();
    await this.ask([...this.local, ...this.far], now);
  }

  async ask(checkouts, now) {
    const targets = targetsOf(checkouts);
    const answer = targets.length ? await askGithub(exec, targets) : { pulls: new Map(), remaining: this.remaining };
    if (!answer) {
      this.askAt = now + WAIT.idle;
      return;
    }
    if (answer.remaining !== undefined) this.remaining = answer.remaining;
    const state = stateOf(checkouts, answer.pulls, answer.problem);
    this.askAt = now + nextWait({ state, remaining: this.remaining, pushedAt: this.pushedAt, now });
    if (JSON.stringify(shared(CHECKS_KEY) ?? {}) !== JSON.stringify(state)) setShared(CHECKS_KEY, state);
    if (now - this.startedAt < SETTLE_MS) this.askAt = Math.min(this.askAt, this.startedAt + SETTLE_MS);
    else this.tell(checkouts, state, now);
  }

  tell(checkouts, state, now) {
    const { news, told, since } = failuresToTell({ checkouts, state, told: this.told, since: this.since, followed: shared(LINES_KEY) ?? {}, now });
    this.since = since;
    if (JSON.stringify(told) !== JSON.stringify(this.told)) {
      this.told = told;
      keepTold(told);
    }
    for (const one of news) {
      const space = this.spaceAt(one.checkout);
      notify({ ...noticeOf(one), level: "error", ...(space ? { action: { name: `${CHECKS.name}.show:${space.id}` } } : {}) });
    }
  }

  spaceAt({ on, root }) {
    const places = readPlaces(shared(PLACES_KEY));
    const all = panes();
    const here = spaces().filter((space) => (space.machine ?? null) === on);
    const inside = (space) => {
      const folder = placeOf(space, all, places) ?? "";
      return folder === root || folder.startsWith(`${root}/`);
    };
    return here.find((space) => placeOf(space, all, places) === root) ?? here.find(inside) ?? null;
  }

  render() {
    return div();
  }
}
