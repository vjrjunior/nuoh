import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { agents, closeOverlay, focused, keys, layout, layoutOptions, nextCommand, notify, openOverlay, panes, props, run, shared, theme, updates, window } from "herdr";
import { MENU_ITEM, menuItem, railTile } from "../../kit/kit.js";
import { hint, keyFor } from "../../lib/key-label.js";
import { VIEWS, WORKSPACE } from "../../lib/layout-tree.js";
import { ageOf, loadChanged, saveChanged, track } from "../../lib/agent-since.js";
import { placeOf, POPUP, popupSize, programsOf, railTip, USAGE_KEY, worstTone } from "../../lib/usage.js";
import { nextWaiting } from "../../lib/waiting.js";
import { RIGHT_CLICK_MS, badgeOf, focusOf, followFocus, settingsItems, settingsLabel, shownView, updateReady, viewsOf } from "./logic.js";

const PALETTE = { name: "palette" };
const INSET = 7;
const NOBODY = { title: "Nobody is waiting", level: "info", timeout: 2000 };
const MENU = { width: 240, pad: 5 };
const menuHeight = (count) => MENU.pad * 2 + count * MENU_ITEM;

export default class Rail extends View {
  init(given, cx) {
    const start = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    if (start.role === "settings-menu") {
      this.menu = { overlay: start.overlay, items: settingsItems(updateReady(updates())), at: 0 };
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    this.last = null;
    this.rightAt = 0;
    this.changed = loadChanged();
    cx.spawn(async () => {
      for (;;) {
        if ((await nextCommand()) === "waiting") this.waiting();
      }
    });
  }

  stamp(list) {
    const next = track(this.changed, list, Date.now());
    if (!next.dirty) return;
    this.changed = next.changed;
    saveChanged(this.changed);
  }

  waiting() {
    const list = agents() ?? [];
    this.stamp(list);
    const current = focused()?.terminal ?? list.find((agent) => agent.focused)?.address ?? null;
    const next = nextWaiting(list, { since: (agent) => ageOf(agent, this.changed), current });
    if (!next) {
      notify(NOBODY);
      return;
    }
    if (shownView(layout(), viewsOf(props())) !== WORKSPACE) run("layout.select", { stack: VIEWS, child: WORKSPACE });
    if (next.pane) run("pane.focus", { pane: next.pane });
    else run("terminal.peek", { terminal: next.address });
  }

  select(id) {
    this.last = focusOf(focused());
    run("layout.select", { stack: VIEWS, child: id });
  }

  follow(shown) {
    const next = followFocus(this.last, focusOf(focused()), { shown, paneIds: (panes() ?? []).map((pane) => pane.pane) });
    this.last = next.last;
    if (next.back) run("layout.select", { stack: VIEWS, child: WORKSPACE });
  }

  tile(id, { glyph, label, selected = false, badge = null, onClick, onMenu }, t) {
    return railTile(`rail-${id}`, { icon: glyph, tooltip: label, selected, badge: badge == null ? null : t[badge], onClick: () => onClick(), onMenu }, t);
  }

  settingsMenu() {
    this.rightAt = Date.now();
    const count = settingsItems(updateReady(updates())).length;
    openOverlay({ mod: "rail", kind: "popup", width: MENU.width, height: menuHeight(count), props: { role: "settings-menu" } });
  }

  openSettings(ready) {
    const right = Date.now() - this.rightAt < RIGHT_CLICK_MS;
    this.rightAt = 0;
    if (right) return;
    if (ready) run("app.settings", { section: "updates" });
    else run("app.settings");
  }

  pick(item) {
    closeOverlay(this.menu.overlay);
    run(item.command, item.args);
  }

  renderMenu(t) {
    const { items } = this.menu;
    return v_flex()
      .id("rail-settings-menu")
      .size_full()
      .p(MENU.pad)
      .bg(t.popover)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_key_down((event, cx) => {
        const count = items.length;
        if (event.key === "escape") return closeOverlay(this.menu.overlay);
        if (event.key === "enter") return this.pick(items[this.menu.at]);
        if (event.key === "down") this.menu.at = (this.menu.at + 1) % count;
        else if (event.key === "up") this.menu.at = (this.menu.at + count - 1) % count;
        cx.notify();
      })
      .children(items.map((item, index) => menuItem(`rail-menu-${item.id}`, { icon: item.icon, label: item.label, selected: index === this.menu.at, onClick: () => this.pick(item) }, t)));
  }

  render() {
    const t = theme();
    if (this.menu) return this.renderMenu(t);
    const views = viewsOf(props());
    const shown = shownView(layout(), views);
    this.follow(shown);
    const platform = window()?.platform;
    const bindings = keys();
    const list = agents() ?? [];
    this.stamp(list);
    const badge = badgeOf(list);
    const ready = updateReady(updates());
    const usage = placeOf(layoutOptions()) === "rail" ? programsOf(shared(USAGE_KEY), Date.now()) : [];
    return v_flex()
      .id("rail")
      .size_full()
      .items_center()
      .py(INSET)
      .gap(6)
      .child(
        this.tile("search", { glyph: "search", label: hint("Search", keyFor(bindings, [`mod.open:${PALETTE.name}`, "app.palette"]), platform), onClick: () => run("mod.open", PALETTE) }, t),
      )
      .child(div().w(24).h(1).my(4).flex_none().bg(t.border))
      .children(
        views.map((view) =>
          this.tile(
            view.id,
            {
              glyph: view.icon,
              label: hint(view.label, view.key, platform),
              selected: view.id === shown,
              badge: view.id === WORKSPACE ? badge : null,
              onClick: () => this.select(view.id),
            },
            t,
          ),
        ),
      )
      .child(div().flex_1())
      .when(usage.length > 0, (el) =>
        el.child(
          this.tile(
            "usage",
            { glyph: "gauge", label: railTip(usage), badge: worstTone(usage), onClick: () => openOverlay({ mod: "usage", kind: "popup", ...popupSize(usage), props: { role: POPUP.role } }) },
            t,
          ),
        ),
      )
      .child(
        this.tile(
          "settings",
          {
            glyph: "settings",
            label: hint(settingsLabel(ready), keyFor(bindings, ["app.settings"]), platform),
            badge: ready ? "accent" : null,
            onClick: () => this.openSettings(ready),
            onMenu: () => this.settingsMenu(),
          },
          t,
        ),
      );
  }
}
