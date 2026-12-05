import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { closeOverlay, notify, panes, run, spaces, theme } from "herdr";
import { TEXT, heading, menuItem } from "../../kit/kit.js";
import { claudeInFront } from "../../lib/claude.js";
import { CODEX_NOTES, NOTES, codexInFront, codexItems, firstEnabled, keepArgs, nextEnabled, readCodex, sessionItems, spaceOf } from "./logic.js";

const COPIED_MS = 2000;

function message(text, t) {
  return div().px(8).py(6).text_size(TEXT.md).text_color(t.muted).child(text);
}

export class SessionPopup {
  constructor(given, io, cx, agent = "claude") {
    this.io = io;
    this.agent = agent;
    this.notes = agent === "codex" ? CODEX_NOTES : NOTES;
    this.overlay = given.overlay ?? null;
    this.terminal = typeof given.terminal === "string" ? given.terminal : null;
    this.pane = typeof given.pane === "string" ? given.pane : null;
    this.items = null;
    this.note = this.notes.loading;
    this.at = 0;
    this.done = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.spawn(async (cx) => {
      await this.load();
      cx.notify();
    });
  }

  async load() {
    if (!this.terminal || this.terminal.includes("/")) {
      this.note = this.terminal ? this.notes.remote : this.notes.gone;
      return;
    }
    const info = await this.io.get(this.terminal);
    if (this.agent === "codex") return this.loadCodex(info);
    if (!info || !claudeInFront(info)) {
      this.note = NOTES.gone;
      return;
    }
    const config = await this.io.config(info.foreground.pid, info.argv);
    const found = await this.io.session(info.foreground.pid, config);
    if (!found) {
      this.note = NOTES.session;
      return;
    }
    const sent = await this.io.transcript(found.session, found.cwd, config);
    this.labels = info.labels ?? {};
    this.found = { ...found, config, sent, args: keepArgs(info.foreground.argv, found.cwd) };
    this.items = sessionItems(this.found, this.io.home());
    this.at = firstEnabled(this.items);
    this.note = null;
  }

  async loadCodex(info) {
    if (!info || !codexInFront(info)) {
      this.note = CODEX_NOTES.gone;
      return;
    }
    const found = await readCodex(this.io, info, this.io.home());
    if (found.note) {
      this.note = found.note;
      return;
    }
    this.labels = info.labels ?? {};
    this.found = found;
    this.items = codexItems(found, this.io.home());
    this.at = firstEnabled(this.items);
    this.note = null;
  }

  shut() {
    this.done = true;
    if (this.overlay) closeOverlay(this.overlay);
  }

  choose(index, cx) {
    const item = this.items?.[index];
    if (!item || item.disabled || this.done) return;
    if (item.copy) {
      cx.write_to_clipboard(item.copy);
      notify({ title: "Copied", body: item.copy, level: "success", timeout: COPIED_MS });
    } else if (item.fork) {
      const space = spaceOf({ pane: this.pane, labels: this.labels }, panes() ?? [], spaces() ?? []);
      run("tab.new", { ...(space ? { space } : {}), folder: this.found.cwd, argv: item.fork });
    }
    this.shut();
  }

  key(name, cx) {
    const items = this.items ?? [];
    if ((name === "down" || name === "up") && items.length > 0) this.at = nextEnabled(items, this.at, name === "down" ? 1 : -1);
    else if (name === "enter") this.choose(this.at, cx);
    else if (name === "escape") this.shut();
    else return false;
    return true;
  }

  render() {
    const t = theme();
    const root = v_flex()
      .id("agent-session")
      .track_focus(this.handle)
      .on_key_down((event, cx) => {
        if (this.key(event.key, cx)) cx.notify();
      })
      .size_full()
      .p(5)
      .gap(2)
      .bg(t.popover)
      .text_size(TEXT.lg)
      .child(heading(this.agent === "codex" ? "Codex session" : "Claude session", t).px(8).pt(4).pb(2));
    if (!this.items) return root.child(message(this.note, t));
    return root.children(
      this.items.map((item, index) =>
        menuItem(`session-${item.id}`, { icon: item.icon, label: item.label, description: item.description, disabled: item.disabled, selected: index === this.at, onClick: (cx) => this.choose(index, cx) }, t),
      ),
    );
  }
}
