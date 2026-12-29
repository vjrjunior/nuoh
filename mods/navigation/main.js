import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, focused, keys, layout, nextCommand, openOverlay, panes, props, run, setShared, shared, spaces, theme, window } from "herdr";
import { MENU_ITEM, TEXT, iconButton, menuItem } from "../../kit/kit.js";
import { tabTitle } from "../../lib/agent-title.js";
import { hint, keyFor } from "../../lib/key-label.js";
import { VIEWS, WORKSPACE, activeView, findNode, viewIds } from "../../lib/layout-tree.js";
import { spaceColor } from "../../lib/space-colors.js";
import { HOLD_MS, PANEL_MS, SHOWN_RECENT, exists, follow, load, placeKey, placeLabel, placeNow, save, stateOf, step, visit } from "./history.js";

const NAVIGATION = { name: "navigation" };
const STATE = "navigation.state";
const STORE = "steps";
const MENU = { width: 320, pad: 5 };
const NONE = { back: false, forward: false, recent: [] };

const readSteps = () => {
  try {
    return load(localStorage.getItem(STORE));
  } catch {
    return load(null);
  }
};

const railViews = (root) => findNode(root, "rail")?.content?.props?.views ?? [];

export default class Navigation extends View {
  init(given, cx) {
    const own = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    this.role = own.role === "worker" || own.role === "buttons" ? own.role : "recent";
    if (this.role === "recent") {
      this.overlay = own.overlay;
      this.handle = cx.focus_handle();
      this.handle.focus();
      this.at = null;
      return;
    }
    if (this.role === "buttons" || checking()) return;
    this.history = readSteps();
    this.due = false;
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (typeof command !== "string") return;
        if (command === "back") this.go(-1, cx);
        else if (command === "forward") this.go(1, cx);
        else if (command.startsWith("visit:")) this.visit(command.slice("visit:".length), cx);
      }
    });
  }

  there() {
    const all = spaces();
    const views = viewIds(layout());
    return (place) => exists(place, all, views);
  }

  track() {
    const moved = follow(this.history, placeNow(layout(), focused(), spaces()), Date.now());
    if (moved) this.keep();
    this.publish();
  }

  keep() {
    try {
      localStorage.setItem(STORE, save(this.history));
    } catch {}
  }

  publish() {
    const state = stateOf(this.history, this.there());
    if (JSON.stringify(state) !== JSON.stringify(shared(STATE) ?? null)) setShared(STATE, state);
  }

  go(by, cx) {
    this.track();
    this.show(step(this.history, by, this.there(), Date.now()), cx);
  }

  visit(key, cx) {
    this.track();
    this.show(visit(this.history, key, this.there(), Date.now()), cx);
  }

  show(place, cx) {
    if (!place) return;
    this.keep();
    this.publish();
    if (activeView(layout()) !== place.view) run("layout.select", { stack: VIEWS, child: place.view });
    cx.timer.after(HOLD_MS + 50, () => this.track());
    if (place.view !== WORKSPACE) return;
    run("tab.select", { id: place.tab });
    if (place.pane && (panes() ?? []).some((pane) => pane.pane === place.pane && pane.tab === place.tab)) run("pane.focus", { pane: place.pane });
    if (place.panel !== undefined) cx.timer.after(PANEL_MS, () => this.showPanel(place));
  }

  showPanel(place) {
    const root = layout();
    const now = placeNow(root, focused(), spaces());
    if (!now || placeKey(now) !== placeKey(place) || now.panel === undefined || now.panel === place.panel) return;
    if (place.panel === null) run("layout.hide", { id: "panel" });
    else if (findNode(findNode(root, "panel-body"), place.panel)) {
      run("layout.select", { stack: "panel-body", child: place.panel });
      run("layout.show", { id: "panel" });
    }
  }

  worker(cx) {
    if (!this.history) return div();
    const now = placeNow(layout(), focused(), spaces());
    const seen = JSON.stringify([now, spaces()?.map((space) => space.tabs?.map((tab) => tab.id)), viewIds(layout())]);
    if (seen !== this.seen && !this.due) {
      this.seen = seen;
      this.due = true;
      cx.timer.after(0, () => {
        this.due = false;
        this.track();
      });
    }
    return div()
      .id("navigation-worker")
      .on_window_mouse_up("back", (_event, cx) => this.go(-1, cx))
      .on_window_mouse_up("forward", (_event, cx) => this.go(1, cx));
  }

  openRecent(cx) {
    this.rightAt = Date.now();
    cx.stop_propagation();
    const count = (shared(STATE) ?? NONE).recent.length;
    openOverlay({ mod: "navigation", kind: "popup", width: MENU.width, height: MENU.pad * 2 + Math.max(1, count) * MENU_ITEM, props: { role: "recent" } });
  }

  arrow(id, { icon, label, on }, t) {
    const press = () => {
      const right = Date.now() - (this.rightAt ?? 0) < 600;
      this.rightAt = 0;
      if (!right && on) run(`${NAVIGATION.name}.${id}`);
    };
    const tooltip = hint(label, keyFor(keys(), [`${NAVIGATION.name}.${id}`]), window()?.platform);
    return div()
      .flex_none()
      .opacity(on ? 1 : 0.4)
      .on_mouse_down("right", (_event, cx) => this.openRecent(cx))
      .child(iconButton(`navigation-${id}`, { icon, tooltip, color: on ? t.muted : t.dim, stop: true, onClick: press }, t));
  }

  buttons(t) {
    const { back, forward } = shared(STATE) ?? NONE;
    return h_flex()
      .id("navigation")
      .size_full()
      .gap(2)
      .items_center()
      .child(this.arrow("back", { icon: "arrow-left", label: "Back", on: back }, t))
      .child(this.arrow("forward", { icon: "arrow-right", label: "Forward", on: forward }, t));
  }

  pick(row) {
    closeOverlay(this.overlay);
    if (!row.current) run(`${NAVIGATION.name}.visit:${row.key}`);
  }

  rows() {
    const root = layout();
    const all = spaces() ?? [];
    const now = placeNow(root, focused(), all);
    const views = railViews(root);
    return (shared(STATE) ?? NONE).recent
      .slice(0, SHOWN_RECENT)
      .map((place) => ({ key: placeKey(place), current: now != null && placeKey(now) === placeKey(place), ...placeLabel(place, { spaces: all, views, title: (tab) => tabTitle(tab, panes()) }) }))
      .filter((row) => row.label);
  }

  recent(t) {
    const rows = this.rows();
    if (this.at == null) this.at = Math.max(0, rows.findIndex((row) => !row.current));
    this.at = Math.max(0, Math.min(this.at, rows.length - 1));
    const colors = shared("space.colors");
    return v_flex()
      .id("navigation-recent")
      .size_full()
      .p(MENU.pad)
      .bg(t.popover)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_key_down((event, cx) => {
        if (event.key === "escape") return closeOverlay(this.overlay);
        if (rows.length === 0) return;
        if (event.key === "enter") return this.pick(rows[this.at]);
        if (event.key === "down") this.at = (this.at + 1) % rows.length;
        else if (event.key === "up") this.at = (this.at + rows.length - 1) % rows.length;
        cx.notify();
      })
      .when(rows.length === 0, (el) => el.child(div().px(8).py(6).text_size(TEXT.base).text_color(t.dim).child("The places you go to show here.")))
      .children(
        rows.map((row, index) =>
          menuItem(
            `navigation-recent-${index}`,
            { icon: row.icon, dot: row.space ? spaceColor(row.space, colors, t) : null, label: row.label, detail: row.machine, check: row.current, selected: index === this.at, onClick: () => this.pick(row) },
            t,
          ),
        ),
      );
  }

  render(cx) {
    if (this.role === "worker") return this.worker(cx);
    const t = theme();
    return this.role === "buttons" ? this.buttons(t) : this.recent(t);
  }
}
