import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, layoutOptions } from "herdr";
import { LETTER, paint } from "../../lib/space-colors.js";
import { railTip, rowsOf } from "./tree.js";
import { folderTail } from "./folders.js";
import { icon, spaceMark, statusDot } from "../../kit/kit.js";

const COMPACT = 26;
const MARK = 18;

export const withRail = (Base) =>
  class extends Base {
    tile(color, size, glyph) {
      return h_flex()
        .size(size)
        .flex_none()
        .rounded(6)
        .bg(color)
        .items_center()
        .justify_center()
        .child(icon("folder", { size: glyph, color: LETTER }));
    }

    compactFolder(folder, entries, t) {
      const tail = folder.folded ? folderTail(entries, agents()) : null;
      const needs = tail?.status === "blocked" || tail?.status === "done";
      return h_flex()
        .id(`compact-folder-${folder.id}`)
        .h(COMPACT)
        .flex_none()
        .justify_center()
        .items_center()
        .gap(4)
        .hover((s) => s.bg(t.hover))
        .on_click(() => this.toggleFolder(folder.id))
        .on_mouse_down("right", () => this.folderMenu(folder))
        .child(this.tile(paint(folder.color, t), 16, 10))
        .when(needs, (el) => el.child(statusDot(t[tail.status], { size: 5 })));
    }

    compactRows({ pinned, folders, loose }, t) {
      const numbered = (entries) => this.compactSpaces(entries, t);
      return [...numbered(pinned), ...folders.flatMap(({ folder, entries }) => [this.compactFolder(folder, entries, t), ...(folder.folded ? [] : numbered(entries))]), ...numbered(loose)];
    }

    compactSpaces(entries, t) {
      const kind = layoutOptions()?.space_marks;
      const rows = entries.flatMap((entry) => rowsOf(entry).filter((row) => row.space).map((row) => ({ entry, row })));
      return rows.map(({ entry, row }) => {
        const active = Boolean(row.space.active);
        const loud = row.status === "blocked" || row.status === "done" || row.status === "working";
        return h_flex()
          .id(`compact-${row.key}`)
          .h(COMPACT)
          .flex_none()
          .justify_center()
          .items_center()
          .when(active, (el) => el.bg(t.raised))
          .hover((s) => s.bg(t.hover))
          .tooltip(railTip(row.name, row.status))
          .on_mouse_down("left", () => this.endDrag())
          .on_mouse_down("right", () => this.menu(row.space, entry))
          .on_click(() => this.open(row))
          .child(
            div()
              .relative()
              .child(spaceMark(row.name, { fill: this.fill(row.space, t), letter: LETTER }, { kind, size: MARK, radius: 5, textSize: 10 }))
              .when(loud, (el) => el.child(statusDot(t[row.status], { size: 6 }).absolute().top(-2).right(-2).border(1.5).border_color(t.surface))),
          );
      });
    }
  };
