import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, agents, layoutOptions, run, shared } from "herdr";
import { LETTER, paint, spaceColor } from "../../lib/space-colors.js";
import { branchLabel, foldedTail, holdsActive, isFolded } from "./tree.js";
import { CHECKS_KEY, failingMark } from "../../lib/checks.js";
import { placeKey } from "../../lib/find-files.js";
import { folderOf, folderOrder, folderTail } from "./folders.js";
import { readState } from "./popups.js";
import { markLook } from "./merged.js";
import { folderBand, iconButton, spaceRow, withAlpha, worktreeRow } from "../../kit/kit.js";

const CARD = 4;
const TONES = new Set(["blocked", "working", "done", "accent"]);
const faded = (color) => withAlpha(color, "55");

export const withRows = (Base) =>
  class extends Base {
    fill(space, t) {
      return spaceColor(space, shared("space.colors"), t);
    }

    band(folder, entries, t) {
      const tail = folder.folded ? folderTail(entries, agents()) : null;
      const alert = tail?.needs ? { text: `${tail.needs} ${tail.needs === 1 ? "needs" : "need"} you`, color: t[tail.status] ?? t.blocked } : null;
      return folderBand(`folder-${folder.id}`, { color: paint(folder.color, t), name: folder.name, count: entries.length, alert, folded: folder.folded, pinned: folder.pinned }, t)
        .on_hover((on, cx) => {
          this.overFolderRow(folder, on, cx);
          if (!on) this.leaveFolder(folder, cx);
        })
        .on_mouse_move((_e, cx) => {
          this.overFolderRow(folder, true, cx);
          this.overFolderMove(folder, cx);
        })
        .on_mouse_down("left", () => this.pressFolder(folder))
        .on_mouse_up("left", (_e, cx) => {
          if (this.dropOnFolder(folder) || this.foldOnRelease(folder)) cx.notify();
        })
        .on_mouse_down("right", () => this.folderMenu(folder));
    }

    folderSection({ folder, entries }, t, draw, blocks) {
      const state = readState();
      const dropping = this.overFolder === folder.id && this.dragUnit != null && !this.pinned(this.dragUnit) && folderOf(state, this.dragUnit) !== folder.id;
      const active = folder.folded && entries.some(holdsActive);
      const order = folderOrder(state).map((known) => known.id);
      const from = order.indexOf(this.movingFolder);
      const at = order.indexOf(folder.id);
      const aimed = from >= 0 && from !== at && this.overMove === folder.id;
      return v_flex()
        .id(`folder-card-${folder.id}`)
        .relative()
        .flex_none()
        .mb(6)
        .p(CARD)
        .rounded(10)
        .bg(t.surface)
        .border_1()
        .border_color(dropping ? t.accent : active ? t.dim : t.border)
        .when(this.movingFolder === folder.id && this.overMove !== folder.id, (el) => el.opacity(0.5))
        .child(this.band(folder, entries, t))
        .when(!folder.folded && entries.length > 0, (el) =>
          el.child(
            v_flex()
              .id(`folder-body-${folder.id}`)
              .flex_none()
              .px(CARD)
              .pt(blocks ? 6 : 2)
              .children(entries.map((entry, index) => draw(entry, true, index === entries.length - 1))),
          ),
        )
        .when(aimed, (el) => el.child(this.dropLine(t, from < at)));
    }

    dropLine(t, below) {
      return div()
        .absolute()
        .left(0)
        .w_full()
        .h(2)
        .bg(t.accent)
        .when(below, (line) => line.bottom(0))
        .when(!below, (line) => line.top(0));
    }

    frame(color) {
      return div().absolute().left(0).right(0).top(0).bottom(0).rounded(8).border_1().border_color(color);
    }

    iconButton(id, name, tooltip, action, t) {
      return iconButton(id, { icon: name, tooltip, color: t.dim, size: "xs", stop: true, onPress: () => this.endDrag(), onClick: action }, t);
    }

    rowMark(entry, row) {
      const failing = row.path ? failingMark((shared(CHECKS_KEY) ?? {})[placeKey(null, row.path)]) : null;
      if (failing && !(shared("spaces-tree.lines") ?? {})[row.path]?.text) return failing;
      return markLook(this.markOf(entry.key, row), this.repos[entry.key]?.base);
    }

    lane(row, t) {
      const found = row.path ? (shared("spaces-tree.lines") ?? {})[row.path] : null;
      if (!found?.text) return null;
      return { text: found.text, color: TONES.has(found.tone) ? t[found.tone] : t.muted, why: found.why || null };
    }

    headRow(entry, row, t, rail, flat = false) {
      const repo = entry.kind === "repo";
      const folded = isFolded(this.folded(), entry);
      const selected = Boolean(row.space?.active) || (folded && holdsActive(entry));
      const adding = repo && this.hovered === entry.key;
      const summary = folded ? foldedTail(entry) : null;
      const all = spaces();
      const index = row.space ? all.findIndex((space) => space.id === row.space.id) : -1;
      const el = spaceRow(
        `head-${entry.key}`,
        {
          avatar: { name: row.name, fill: this.fill(row.space, t), letter: LETTER, kind: layoutOptions()?.space_marks },
          name: row.name,
          open: row.open,
          branch: summary ? "" : branchLabel(row),
          pinned: this.pinned(entry.key),
          extra: adding ? this.iconButton(`add-${entry.key}`, "plus", "New worktree", () => this.newWorktree(entry), t) : null,
          ahead: summary ? 0 : (row.ahead ?? 0),
          behind: summary ? 0 : (row.behind ?? 0),
          note: summary ? String(summary.count) : null,
          status: summary ? summary.status : row.status,
          chevron:
            repo && entry.kids.length > 0 ? this.iconButton(`fold-${entry.key}`, folded ? "chevron-right" : "chevron-down", folded ? "Unfold" : "Fold", () => this.toggleFold(entry.key), t) : null,
          selected,
          flat,
          rail,
        },
        t,
      )
        .when(index < 0, (el) => el.on_click(() => this.open(row)))
        .when(index >= 0, (el) => this.draggable(el, index, t))
        .when(Boolean(row.space), (el) => el.on_mouse_down("right", () => this.menu(row.space, entry)));
      const reorder = index >= 0 ? this.reorder(entry, row, index, all) : {};
      const events = {
        hover: (on, cx) => this.hover(entry.key, on, cx),
        down: () => {
          this.dragUnit = entry.key;
          reorder.down?.();
        },
        move: reorder.move,
        up: (cx) => {
          this.dropOnEntry(entry);
          reorder.up?.(cx);
        },
      };
      return this.pointer(el, row, this.dropFor(entry, row), t, events);
    }

    draggable(el, index, t) {
      return el
        .when(this.pressed === index && this.over !== index, (el) => el.opacity(0.5))
        .when(this.pressed !== null && this.over === index && this.pressed !== index, (el) => el.child(this.dropLine(t, this.pressed < index)));
    }

    reorder(entry, row, index, all) {
      return {
        down: () => {
          this.pressed = index;
          this.over = index;
        },
        move: (cx) => {
          const source = all[this.pressed];
          const shelf = this.pinned(this.dragUnit) === this.pinned(entry.key);
          const over = source && shelf && (source.machine ?? null) === (row.space.machine ?? null) ? index : null;
          if (this.pressed !== null && this.over !== over) {
            this.over = over;
            cx.notify();
          }
        },
        up: (cx) => {
          const from = this.pressed;
          const over = this.over;
          this.pressed = null;
          this.over = null;
          if (from !== null && over === index && from !== index) run("space.move", { id: spaces()[from].id, index: index + 1 });
          else if (from === index) this.open(row);
          cx.notify();
        },
      };
    }

    graphKid(entry, row, t, color, last, above, ground) {
      const selected = Boolean(row.space?.active);
      const el = worktreeRow(
        `kid-${row.key}`,
        {
          name: row.name,
          node: selected ? "active" : row.open ? "open" : "closed",
          color,
          status: row.status,
          ground,
          above,
          last,
          lane: this.lane(row, t),
          mark: this.rowMark(entry, row),
          ahead: row.ahead ?? 0,
          behind: row.behind ?? 0,
          hovered: !selected && this.kidHover === row.key,
        },
        t,
      )
        .on_click(() => this.open(row))
        .when(Boolean(row.space), (el) => el.on_mouse_down("right", () => this.menu(row.space, entry)));
      return this.pointer(el, row, this.dropFor(entry, row), t, { hover: (on, cx) => this.hoverKid(row.key, on, cx) });
    }

    graphEntry(entry, t, inFolder = false) {
      const kids = entry.kind === "repo" && !isFolded(this.folded(), entry) ? entry.kids : [];
      const ground = inFolder ? t.selected : t.raised;
      const rows = entry.kind === "plain" ? [this.headRow(entry, entry.row, t, null)] : this.repoRows(entry, kids, t, ground);
      return v_flex()
        .id(`group-${entry.key}`)
        .relative()
        .flex_none()
        .when(holdsActive(entry), (el) => el.bg(ground).rounded(8).when(kids.length > 0, (el) => el.pb(6)))
        .children(rows)
        .when(holdsActive(entry), (el) => el.child(this.frame(t.dim)));
    }

    repoRows(entry, kids, t, ground) {
      const color = this.fill(entry.main.space, t);
      const active = kids.findIndex((row) => row.space?.active);
      const rail = active >= 0 ? color : faded(color);
      return [this.headRow(entry, entry.main, t, kids.length ? rail : null), ...kids.map((row, index) => this.graphKid(entry, row, t, color, index === kids.length - 1, index < active, ground))];
    }

    blockKid(entry, row, t) {
      const selected = Boolean(row.space?.active);
      const el = worktreeRow(
        `kid-${row.key}`,
        {
          name: row.name,
          node: selected ? "active" : row.open ? "open" : "closed",
          status: row.status,
          lane: this.lane(row, t),
          mark: this.rowMark(entry, row),
          ahead: row.ahead ?? 0,
          behind: row.behind ?? 0,
          hovered: !selected && this.kidHover === row.key,
          blocks: true,
        },
        t,
      )
        .on_click(() => this.open(row))
        .when(Boolean(row.space), (el) => el.on_mouse_down("right", () => this.menu(row.space, entry)));
      return this.pointer(el, row, this.dropFor(entry, row), t, { hover: (on, cx) => this.hoverKid(row.key, on, cx) });
    }

    blockEntry(entry, t, inFolder = false, last = false) {
      const row = entry.kind === "repo" ? entry.main : entry.row;
      const kids = entry.kind === "repo" && !isFolded(this.folded(), entry) ? entry.kids : [];
      return v_flex()
        .id(`block-${entry.key}`)
        .flex_none()
        .mb(inFolder && last ? 2 : 6)
        .overflow_hidden()
        .bg(holdsActive(entry) ? t.raised : inFolder ? t.chrome : t.surface)
        .border_1()
        .border_color(holdsActive(entry) ? t.dim : t.border)
        .rounded(10)
        .child(this.headRow(entry, row, t, null, true))
        .when(kids.length > 0, (el) => el.child(div().h(1).flex_none().bg(t.border)))
        .children(kids.map((kid) => this.blockKid(entry, kid, t)));
    }
  };
