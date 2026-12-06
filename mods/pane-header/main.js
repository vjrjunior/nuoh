import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { home, panes, props, run, settings, theme } from "herdr";
import { iconButton, paneHeader, paneTile, programIcon, statusChip, zoomChip } from "../../kit/kit.js";
import { inkOn } from "../../lib/ink.js";
import { isNarrow, paneTitle, placeLabel, showsZoom, zoomCount } from "./logic.js";

const PROGRAM_ICON = 14;

export default class PaneHeader extends View {
  init() {
    this.hovered = false;
    this.width = null;
  }

  button(id, glyph, tooltip, command, args, t) {
    return iconButton(id, { icon: glyph, tooltip, stop: true, color: t.muted, onClick: () => run(command, args) }, t);
  }

  buttons(me, all, t) {
    const pane = me.pane;
    return [
      this.button(`split-right-${pane}`, "columns-2", "Split right", "pane.split", { direction: "right", pane }, t),
      this.button(`split-down-${pane}`, "rows-2", "Split down", "pane.split", { direction: "down", pane }, t),
      ...(showsZoom(me, all) ? [this.button(`zoom-${pane}`, me.zoomed ? "minimize-2" : "maximize-2", me.zoomed ? "Unzoom" : "Zoom", "pane.zoom", { pane }, t)] : []),
      this.button(`close-${pane}`, "x", "Close pane", "pane.close", { pane }, t),
    ];
  }

  render() {
    const all = panes();
    const me = all.find((p) => p.pane === props()?.pane);
    if (!me) return div().id("pane-header").size_full();
    const t = inkOn(me.program_background, theme());
    const chip = statusChip(me.status, t);
    const hidden = zoomCount(me, all);
    const place = isNarrow(this.width, settings()?.zoom) ? "" : placeLabel(me, home());
    const badges = [chip, hidden > 1 ? zoomChip(`unzoom-${me.pane}`, { count: hidden, onClick: () => run("pane.zoom", { pane: me.pane }) }, t) : null].filter(Boolean);
    return paneHeader(
      "pane-header",
      {
        tile: paneTile(programIcon(me.program, { size: PROGRAM_ICON, color: t.muted, fallback: "terminal" }, t), t),
        title: paneTitle(me),
        muted: !me.focused,
        chip: badges.length === 0 ? null : badges.length === 1 ? badges[0] : h_flex().flex_none().gap(8).items_center().children(badges),
        place,
        actions: this.hovered ? this.buttons(me, all, t) : [],
      },
      t,
    )
      .size_full()
      .on_size_change((size, cx) => {
        if (size.width === this.width) return;
        this.width = size.width;
        cx.notify();
      })
      .on_hover((hovered, cx) => {
        this.hovered = hovered;
        cx.notify();
      })
      .on_click(() => run("pane.focus", { pane: me.pane }));
  }
}
