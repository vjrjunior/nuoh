import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, exec, notify, setShared, settings, shared } from "herdr";
import { button, checkStrip, chipButton, failedCheckRow } from "../../kit/kit.js";
import { failureMessage, logPath, MOST_JOBS, READ_LOG, readLog } from "../../lib/check-log.js";
import { CHECKS_KEY } from "../../lib/checks.js";
import { sendTo } from "../../lib/send-to-agent.js";

export const SENT_KEY = "changes.checks-sent";
const MOST_SENT = 50;
const SHOWN_LINES = 14;
const ROWS_SHARE = 0.4;
const PROBLEMS = { signin: "Sign in with gh auth login to see the checks", missing: "Install gh, GitHub's command line, to see the checks" };

const plural = (count, one) => `${count} ${one}${count === 1 ? "" : "s"}`;

export function stripLabel(pull) {
  if (pull.state === "failing") return `${plural(pull.failed.length, "check")} failing${pull.running ? `, ${pull.running} running` : ""}`;
  if (pull.state === "running") return `${pull.running} of ${plural(pull.total, "check")} running`;
  return { passed: "Checks passed", cancelled: "Checks cancelled" }[pull.state] ?? "No checks";
}

function openPage(url) {
  if (/^https?:\/\//.test(url ?? "")) exec("open", [url]).catch(() => {});
}

export class PullChecks {
  constructor(view) {
    this.view = view;
    this.folded = null;
    this.open = new Set();
    this.logs = new Map();
    this.sending = false;
  }

  found() {
    const { view } = this;
    const found = view.root ? shared(CHECKS_KEY)?.[view.place] : null;
    return found && (found.problem || found.branch === view.branch) ? found : null;
  }

  failing() {
    return this.found()?.state === "failing";
  }

  sent(pull) {
    return shared(SENT_KEY)?.[this.view.place] === pull.sha;
  }

  keyOf(pull, check) {
    return `${pull.repo}:${check.job}`;
  }

  readLog(pull, check) {
    const key = this.keyOf(pull, check);
    const known = this.logs.get(key);
    if (known && !known.done?.problem) return known.work;
    const entry = { done: null, work: null };
    entry.work = exec("sh", ["-c", READ_LOG, "sh", logPath(pull.repo, check.job)])
      .then(readLog, () => ({ step: null, lines: [], problem: "Couldn't read the log" }))
      .then((log) => (entry.done = log));
    this.logs.set(key, entry);
    return entry.work;
  }

  toggle(pull, check, cx) {
    const key = this.keyOf(pull, check);
    if (this.open.delete(key)) return cx.notify();
    this.open.add(key);
    cx.spawn(async (cx) => {
      await this.readLog(pull, check);
      cx.notify();
    });
    cx.notify();
  }

  send(pull, agent, cx) {
    if (this.sending) return;
    this.sending = true;
    const { place } = this.view;
    cx.spawn(async (cx) => {
      try {
        if (agent.status === "blocked") await sendTo(agent, "", "error");
        const logs = await Promise.all(pull.failed.slice(0, MOST_JOBS).map((check) => (check.job ? this.readLog(pull, check) : null)));
        const now = agents().find((one) => one.address === agent.address) ?? agent;
        await sendTo(now, failureMessage(pull, logs), "error");
        const others = Object.entries(shared(SENT_KEY) ?? {}).filter(([key]) => key !== place);
        setShared(SENT_KEY, Object.fromEntries([...others, [place, pull.sha]].slice(-MOST_SENT)));
      } catch (error) {
        notify({ title: `Couldn't send the error to ${this.view.titleOf(agent)}`, body: error.message, level: "error" });
      }
      this.sending = false;
      cx.notify();
    });
    cx.notify();
  }

  row(pull, check, index, t) {
    const id = `changes-check-${index}`;
    const onOpenPage = check.url ? () => openPage(check.url) : null;
    if (!check.job) return failedCheckRow(id, { name: check.name, onOpenPage }, t);
    const key = this.keyOf(pull, check);
    const log = this.logs.get(key)?.done ?? null;
    const open = this.open.has(key);
    const note = log ? (log.problem ?? (log.lines.length ? null : "The log shows no error")) : "Reading the log…";
    return failedCheckRow(id, { name: check.name, step: log?.step, open, loading: open && !log, note, lines: log?.lines.slice(-SHOWN_LINES) ?? [], font: settings().font_family ?? "JetBrains Mono", onToggle: (cx) => this.toggle(pull, check, cx), onOpenPage }, t);
  }

  actions(pull, t) {
    const bar = h_flex().flex_none().w_full().px(8).py(6).gap(8).items_center();
    if (pull.failed.every((check) => !check.job)) {
      const url = pull.failed.find((check) => check.url)?.url ?? pull.url;
      return bar.child(div().flex_1()).child(button("changes-checks-open", { label: "Open", icon: "arrow-up-right", size: "sm", onClick: () => openPage(url) }, t));
    }
    const { view } = this;
    const list = view.candidates();
    const agent = view.agent(list);
    const sent = this.sent(pull);
    return bar
      .when(agent != null, (el) => el.child(chipButton("changes-checks-agent", { text: view.titleOf(agent).slice(0, 32), size: "md", tone: agent.status === "blocked" ? "blocked" : "neutral", tooltip: "Choose the agent", onClick: () => view.chooseAgent(list, agent) }, t)))
      .child(div().flex_1().min_w(0).truncate().px(4).text_color(t.dim).child(agent ? "" : "No agent works in this repository"))
      .when(agent != null, (el) =>
        el.child(button("changes-checks-send", { label: sent ? "Sent" : "Send to agent", icon: sent ? "check" : "message-square", size: "sm", variant: sent ? "ghost" : "primary", loading: this.sending, disabled: sent || this.sending, onClick: (cx) => !sent && this.send(pull, agent, cx) }, t)),
      );
  }

  render(t) {
    const pull = this.found();
    if (!pull) return null;
    const frame = v_flex().id("changes-checks").flex_none().w_full().bg(t.surface).border_t_1().border_color(t.foreground + "0F");
    if (pull.problem) return frame.child(checkStrip("changes-checks-strip", { state: "problem", label: PROBLEMS[pull.problem] ?? PROBLEMS.signin }, t));
    const failing = pull.state === "failing";
    const folded = failing && this.folded === pull.sha;
    const strip = checkStrip(
      "changes-checks-strip",
      {
        number: pull.number,
        state: pull.state === "cancelled" ? "none" : pull.state,
        label: stripLabel(pull),
        open: failing ? !folded : null,
        onToggle: (cx) => {
          this.folded = folded ? null : pull.sha;
          cx.notify();
        },
        onOpenPage: () => openPage(pull.url),
      },
      t,
    );
    if (!failing || folded) return frame.child(strip);
    const rows = v_flex()
      .id("changes-checks-rows")
      .flex_none()
      .max_h(Math.max(84, Math.round((this.view.height || 600) * ROWS_SHARE)))
      .overflow_y_scroll()
      .children(pull.failed.map((check, index) => this.row(pull, check, index, t)));
    return frame.child(strip).child(rows).child(this.actions(pull, t));
  }
}
