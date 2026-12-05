import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, closeOverlay, focused, notify, props, run, settings, terminalRows, terminals, theme } from "herdr";
import { chip, keyHint } from "../../kit/kit.js";
import { HINTS, clampTo, keyOf, move, selection } from "./logic.js";

export default class CopyMode extends View {
  init(_given, cx) {
    this.terminal = props()?.terminal ?? focused()?.terminal ?? null;
    this.anchor = null;
    this.mode = "cell";
    this.pos = null;
    this.done = false;
    this.handle = cx.focus_handle();
    if (checking() || !this.terminal) return;
    run("terminal.select", { terminal: this.terminal, at: "cursor" });
    this.handle.focus();
    cx.timer.after(300, () => this.handle.focus());
  }

  current() {
    return this.pos ?? terminals().find((terminal) => terminal.address === this.terminal)?.selection?.end ?? null;
  }

  total() {
    return terminalRows(this.terminal, 0, 1)?.total ?? 0;
  }

  leave() {
    closeOverlay(props()?.overlay);
  }

  select() {
    const pick = selection({ anchor: this.anchor, mode: this.mode, pos: this.pos });
    run("terminal.select", { terminal: this.terminal, at: pick.at, to: pick.to, mode: pick.mode });
  }

  press(key) {
    if (key === "escape") return this.leave();
    if (key === "y") {
      run("terminal.copy", {});
      this.done = true;
      notify({ title: "Copied", level: "info", timeout: 1500 });
      return this.leave();
    }
    if (key === "/") {
      this.done = true;
      this.leave();
      return run("terminal.search", {});
    }
    const pos = this.current();
    if (!pos) return;
    if (key === "v" || key === "V") {
      const mode = key === "V" ? "line" : "cell";
      if (this.anchor && this.mode === mode) this.anchor = null;
      else this.anchor = this.anchor ?? pos;
      this.mode = mode;
      this.pos = pos;
      return this.select();
    }
    const total = this.total();
    if (total === 0) return;
    const next = move(pos, key, { total, line: (row) => terminalRows(this.terminal, row, 1)?.rows?.[0] ?? null });
    if (!next) return;
    this.pos = clampTo(next, total);
    this.select();
  }

  async close() {
    if (this.terminal && !this.done) run("terminal.clear_selection", { terminal: this.terminal });
  }

  render() {
    const t = theme();
    const font = settings()?.font ?? null;
    return h_flex()
      .id("copy-mode")
      .track_focus(this.handle)
      .on_key_down((event, cx) => {
        cx.stop_propagation();
        this.press(keyOf(event));
        cx.notify();
      })
      .size_full()
      .px(12)
      .gap(14)
      .items_center()
      .bg(t.popover)
      .child(chip(this.anchor ? (this.mode === "line" ? "Lines" : "Select") : "Copy", { tone: "accent" }, t))
      .when(!this.terminal, (el) => el.child(div().text_size(12).text_color(t.dim).child("Focus a terminal first.")))
      .children(this.terminal ? HINTS.map((hint) => keyHint({ ...hint, font }, t)) : []);
  }
}
