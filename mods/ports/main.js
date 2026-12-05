import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, exec, home, layout, panes, run, spaces, terminals, theme, window } from "herdr";
import { ICON_SIZE, RADIUS, TEXT, confirmButton, emptyState, icon, iconButton } from "../../kit/kit.js";
import { shortFolder } from "../../lib/paths.js";
import { shortAgo } from "../../lib/time.js";
import { BLOCK, POLL_MS, SIGNALS, afterSignal, armedNote, blockShown, keepStops, portsText, scan, shownRows, signal } from "./logic.js";

const EXEC_MS = 8000;
const PORTS_WIDTH = 150;

const io = (cx) => ({
  run: (command, args) => exec(command, args, { timeout: EXEC_MS }),
  sleep: (ms) => cx.sleep(ms),
});

export default class Ports extends View {
  init(_given, cx) {
    this.found = null;
    this.error = null;
    this.scanning = false;
    this.again = false;
    this.live = false;
    this.armed = null;
    this.stops = {};
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => {
      if (this.watching()) this.refresh(cx);
    });
  }

  watching() {
    return window()?.visible !== false && blockShown(layout(), BLOCK);
  }

  refresh(cx) {
    if (this.scanning) {
      this.again = true;
      return;
    }
    this.scanning = true;
    cx.spawn(async (cx) => {
      try {
        this.found = await scan(io(cx), terminals(), Date.now());
        this.error = null;
      } catch (error) {
        this.error = String(error?.message ?? error);
      } finally {
        this.scanning = false;
      }
      this.stops = keepStops(this.stops, this.found);
      cx.notify();
      if (this.again) {
        this.again = false;
        this.refresh(cx);
      }
    });
  }

  stop(row, name, cx) {
    this.armed = null;
    this.stops[row.key] = { ...(this.stops[row.key] ?? {}), busy: true, note: null };
    cx.notify();
    cx.spawn(async (cx) => {
      let next = null;
      try {
        next = afterSignal(name, await signal(io(cx), row, name));
      } catch (error) {
        next = { signal: name, note: `Couldn't send SIG${name}: ${error?.message ?? error}` };
      }
      if (next) this.stops[row.key] = next;
      else delete this.stops[row.key];
      cx.notify();
      this.refresh(cx);
    });
  }

  render(cx) {
    const live = !checking() && this.watching();
    if (live && !this.live) this.refresh(cx);
    this.live = live;
    const t = theme();
    const rows = this.found ? shownRows(this.found, { terminals: terminals(), panes: panes(), spaces: spaces() }) : null;
    return v_flex()
      .id("ports")
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .rounded(RADIUS.panel)
      .bg(t.background)
      .border_1()
      .border_color(t.border)
      .text_color(t.foreground)
      .text_size(TEXT.lg)
      .child(this.header(rows, t))
      .child(this.body(rows, t));
  }

  header(rows, t) {
    return h_flex()
      .id("ports-head")
      .flex_none()
      .h(36)
      .pl(12)
      .pr(6)
      .gap(8)
      .items_center()
      .border_b_1()
      .border_color(t.border)
      .child(div().flex_none().font_semibold().child("Ports"))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_size(TEXT.sm)
          .text_color(t.dim)
          .when(rows != null, (el) => el.child(`${rows.length} listening`)),
      )
      .child(iconButton("ports-refresh", { icon: "refresh-cw", tooltip: "Read the ports again", size: "sm", onClick: (cx) => this.refresh(cx) }, t));
  }

  body(rows, t) {
    if (!rows && this.error) return emptyState({ icon: "circle-alert", title: "Couldn't read the ports", detail: this.error }, t);
    if (!rows) return div().p(12).text_size(TEXT.base).text_color(t.dim).child("Reading the ports…");
    if (rows.length === 0 && !this.error) return emptyState({ icon: "radio", title: "Nothing listens", detail: "No program on this computer listens on a TCP port." }, t);
    return v_flex()
      .id("ports-list")
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .py(4)
      .when(Boolean(this.error), (el) => el.child(div().px(12).py(6).text_size(TEXT.sm).text_color(t.blocked).child(`Couldn't read the ports: ${this.error}`)))
      .children(rows.map((row) => this.row(row, t)));
  }

  row(row, t) {
    const stop = this.stops[row.key] ?? null;
    const name = stop?.signal ?? "TERM";
    const look = SIGNALS[name];
    const armed = this.armed?.key === row.key ? this.armed.token : null;
    const note = armed ? { text: armedNote(row, name), color: t.blocked } : stop?.note ? { text: stop.note, color: t.working } : null;
    const age = row.since != null ? shortAgo(row.since, Date.now()) : null;
    const folder = row.folder ? shortFolder(row.folder, home()) : null;
    const reachable = Boolean(row.pane);
    return h_flex()
      .id(`ports-row-${row.pid}`)
      .mx(4)
      .px(8)
      .py(6)
      .gap(10)
      .items_center()
      .flex_none()
      .rounded(RADIUS.control)
      .when(reachable, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => run("pane.focus", { pane: row.pane })))
      .when(Boolean(row.command), (el) => el.tooltip(row.command))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(div().flex_none().max_w(PORTS_WIDTH).truncate().font_semibold().child(portsText(row.ports)))
              .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(row.name || `pid ${row.pid}`))
              .when(age != null, (el) => el.child(div().flex_none().text_size(TEXT.sm).text_color(t.dim).child(age))),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .text_size(TEXT.base)
              .child(icon("terminal", { size: ICON_SIZE.md, color: reachable ? t.muted : t.dim }))
              .child(div().flex_1().min_w(0).truncate().text_color(reachable ? t.foreground : t.dim).child(row.where)),
          )
          .when(folder != null, (el) => el.child(div().min_w(0).truncate().text_size(TEXT.sm).text_color(t.dim).child(folder)))
          .when(note != null, (el) => el.child(div().min_w(0).text_size(TEXT.sm).text_color(note.color).child(note.text))),
      )
      .child(
        confirmButton(
          `ports-stop-${row.pid}`,
          {
            label: look.label,
            armedLabel: look.armed,
            icon: look.icon,
            armed,
            loading: Boolean(stop?.busy),
            onArm: (cx, token) => {
              this.armed = { key: row.key, token };
              cx.notify();
            },
            onDisarm: (cx, token) => {
              if (this.armed?.token !== token) return;
              this.armed = null;
              cx.notify();
            },
            onConfirm: (cx) => this.stop(row, name, cx),
          },
          t,
        ),
      );
  }
}
