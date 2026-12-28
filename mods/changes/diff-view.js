import { div } from "gpui-kit";
import { Scrollbar, VirtualListScrollHandle, v_virtual_list } from "gpui-base";
import { diffLine, diffMetrics, HUNK_ACTION, hunkGap, hunkHead, NOTE_DELETE, noteCard, noteColumns, noteHeight, TEXT } from "../../kit/kit.js";
import { changedPart, shown, splitRows, unifiedRows } from "./diff.js";
import { linesLabel, numberOf, sideOf, spanOf, wrapText } from "./notes.js";
import { isNarrow, languageOf, linesNeeded, piecesOf, tonesIn, wrapPieces } from "./syntax.js";

const MARK_WIDTH = 12;
const EDGE = 14;
const FEWEST_COLUMNS = 12;
const COLOR_MS = 12;
const AHEAD = 40;

export function rowAt(tops, y) {
  let low = 0;
  let high = tops.length - 2;
  if (high < 0 || y < 0 || y >= tops[high + 1]) return -1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (tops[middle] <= y) low = middle;
    else high = middle - 1;
  }
  return low;
}

export class DiffView {
  constructor(id, { onHunk, onGap, onLines, onNote, onDelete }) {
    this.id = id;
    this.onHunk = onHunk;
    this.onGap = onGap;
    this.onLines = onLines;
    this.onNote = onNote;
    this.onDelete = onDelete;
    this.scroll = VirtualListScrollHandle.new();
    this.width = 0;
    this.size = TEXT.xl;
    this.split = false;
    this.clear();
  }

  clear() {
    this.patch = null;
    this.language = null;
    this.opened = new Map();
    this.hunk = 0;
    this.notes = [];
    this.marked = null;
    this.marking = null;
    this.press = null;
    this.rows = [];
    this.heights = [];
    this.tops = [0];
  }

  show(patch, path, { keep = false } = {}) {
    const { hunk } = this;
    this.clear();
    this.patch = patch;
    this.language = languageOf(path);
    if (keep) this.hunk = Math.min(hunk, Math.max(0, patch.hunks.length - 1));
    this.arrange();
    if (!keep) this.scroll.scroll_to_item(0);
  }

  setNotes(notes) {
    if (!notes.length && !this.notes.length) return;
    this.notes = notes;
    this.arrange();
  }

  open(index, lines) {
    this.opened.set(index, lines);
    this.arrange();
  }

  resize(width) {
    if (width === this.width) return false;
    this.width = width;
    this.arrange();
    return true;
  }

  setSplit(split) {
    if (split === this.split) return;
    this.split = split;
    this.arrange();
  }

  setSize(size) {
    if (size === this.size) return;
    this.size = size;
    this.arrange();
  }

  arrange() {
    if (!this.patch) return;
    const { size } = this;
    const metrics = diffMetrics(size);
    const { patch } = this;
    this.rows = this.split ? splitRows(patch, this.opened) : unifiedRows(patch, this.opened);
    this.placeNotes();
    const last = patch.hunks.reduce((most, hunk) => Math.max(most, hunk.old + hunk.oldCount, hunk.next + hunk.nextCount), 0);
    const gutter = Math.ceil(Math.max(3, String(last).length) * metrics.column) + 10;
    const room = this.split ? (this.width - 1) / 2 - gutter : this.width - gutter * 2;
    this.columns = Math.max(FEWEST_COLUMNS, Math.floor((room - MARK_WIDTH - EDGE) / metrics.column));
    this.metrics = { ...metrics, gutter };
    this.looks = new Map();
    this.heights = this.rows.map((row) => this.heightOf(row));
    this.tops = [0];
    for (const height of this.heights) this.tops.push(this.tops.at(-1) + height);
  }

  placeNotes() {
    if (!this.notes.length) return;
    const under = new Map();
    const at = { old: new Map(), new: new Map() };
    this.rows.forEach((row, index) => {
      if (row.kind === "line" || row.kind === "pair") {
        for (const line of row.kind === "line" ? [row.line] : [row.left, row.right]) {
          if (line && line.mark !== "+") at.old.set(line.old, index);
          if (line && line.mark !== "-") at.new.set(line.next, index);
        }
      }
    });
    const top = [];
    for (const placed of this.notes) {
      const { note, line } = placed;
      const end = line == null ? null : line + note.code.length - 1;
      const spot = end == null ? undefined : at[note.side].get(end);
      const row = { kind: "note", ...placed };
      if (spot === undefined) top.push(row);
      else under.set(spot, [...(under.get(spot) ?? []), row]);
    }
    this.rows = [...top, ...this.rows.flatMap((row, index) => [row, ...(under.get(index) ?? [])])];
  }

  linesIn(row) {
    if (row.kind === "line") return [row.line];
    return row.kind === "pair" ? [row.left, row.right].filter(Boolean) : [];
  }

  need(line) {
    if (!line) return 1;
    if (line.show == null) {
      line.show = shown(line.text);
      line.narrow = isNarrow(line.show);
    }
    return linesNeeded(line.show, this.columns, line.narrow);
  }

  heightOf(row) {
    const { head, row: line } = this.metrics;
    if (row.kind === "line") return this.need(row.line) * line;
    if (row.kind === "pair") return (row.left === row.right ? this.need(row.left) : Math.max(this.need(row.left), this.need(row.right))) * line;
    if (row.kind === "note") {
      row.lines = wrapText(row.note.text, noteColumns(this.width));
      return noteHeight(row.lines.length);
    }
    return head;
  }

  cellsOf(row, colored) {
    const cell = (line, numbers, other) => {
      if (!line) return { empty: true };
      const text = line.show;
      const pieces = colored ? piecesOf(text, tonesIn(text, this.language), line.mark === " " ? null : changedPart(text, other == null ? null : shown(other))) : [{ text, tone: null, changed: false }];
      return { mark: line.mark, numbers, lines: wrapPieces(pieces, this.columns) };
    };
    if (row.kind === "line") return [cell(row.line, [row.line.old, row.line.next], row.pair)];
    return [cell(row.left, [row.left?.old], row.right?.text), cell(row.right, [row.right?.next], row.left?.text)];
  }

  color(index) {
    const row = this.rows[index];
    if (row && (row.kind === "line" || row.kind === "pair") && !this.looks.has(index)) this.looks.set(index, this.cellsOf(row, true));
  }

  colorLater(range, cx) {
    if (this.coloring === this.looks) return;
    const { looks } = this;
    this.coloring = looks;
    cx.spawn(async (cx) => {
      let index = Math.max(0, range.start - AHEAD);
      const end = Math.min(this.rows.length, range.end + AHEAD);
      while (index < end && this.looks === looks) {
        const started = Date.now();
        while (index < end && Date.now() - started < COLOR_MS) this.color(index++);
        await cx.sleep(1);
      }
      if (this.coloring === looks) this.coloring = null;
      cx.notify();
    });
  }

  drawRows(range, action, t, cx) {
    const started = Date.now();
    let late = false;
    const out = [];
    for (let index = range.start; index < range.end; index++) {
      if (Date.now() - started < COLOR_MS) this.color(index);
      else if (!this.looks.has(index)) late = true;
      out.push(this.drawRow(index, action, t));
    }
    if (late) this.colorLater(range, cx);
    return out;
  }

  drawRow(index, action, t) {
    const row = this.rows[index];
    if (row.kind === "gap") return hunkGap({ count: row.count }, this.metrics, t);
    if (row.kind === "hunk") return hunkHead({ range: `Line ${row.next || row.old}`, note: row.note, action, current: row.hunk === this.hunk && this.patch.hunks.length > 1 }, this.metrics, t);
    if (row.kind === "note") return noteCard({ place: linesLabel(row.line ?? row.note.from, row.note.code.length, row.note.side), state: row.state, lines: row.lines }, t);
    const cells = this.looks.get(index) ?? this.cellsOf(row, false);
    return diffLine(this.marked ? this.marksOn(row, cells) : cells, this.metrics, t);
  }

  marksOn(row, cells) {
    const { side, from, to } = this.marked;
    const holds = (line) => {
      if (!line || (side === "old" ? line.mark === "+" : line.mark === "-")) return false;
      const no = numberOf(line, side);
      return no >= from && no <= to;
    };
    const lines = row.kind === "line" ? [row.line] : [row.left, row.right];
    return cells.map((cell, at) => (holds(lines[at]) ? { ...cell, selected: true } : cell));
  }

  mark(marked) {
    this.marked = marked;
  }

  lineAt(spot, side = null) {
    if (!spot) return null;
    const { row, x } = spot;
    let line = null;
    if (row.kind === "line") line = row.line;
    else if (row.kind === "pair") line = side === "old" ? row.left : side === "new" ? row.right : x < this.width / 2 ? (row.left ?? row.right) : (row.right ?? row.left);
    if (!line) return null;
    const own = side ?? sideOf(line);
    const no = numberOf(line, own);
    return no == null ? null : { side: own, no };
  }

  dragged(event, zoom, cx) {
    if (!this.marking) return;
    if (event.pressed_button !== "left") {
      this.marking = null;
      return;
    }
    const at = this.lineAt(this.spotOf(event, zoom), this.marking.side);
    if (!at || at.no === this.marking.at) return;
    const { start, side } = this.marking;
    this.marking.at = at.no;
    this.marked = { side, from: Math.min(start, at.no), to: Math.max(start, at.no) };
    cx.notify();
  }

  spotOf(event, zoom) {
    const at = event.local_position;
    if (!at) return null;
    const x = at.x / zoom;
    const index = rowAt(this.tops, at.y / zoom + this.scroll.offset().y);
    return index < 0 ? null : { index, x, row: this.rows[index] };
  }

  pressed(event, zoom) {
    this.press = this.spotOf(event, zoom);
    const line = this.lineAt(this.press);
    this.marking = line && { side: line.side, start: line.no, at: line.no };
  }

  released(event, zoom, cx) {
    const { press, marking } = this;
    this.press = null;
    this.marking = null;
    if (marking) {
      const lines = this.rows.flatMap((row) => this.linesIn(row));
      const span = spanOf(lines, { side: marking.side, from: Math.min(marking.start, marking.at), to: Math.max(marking.start, marking.at) });
      if (span.code.length) this.onLines(span, cx);
      return;
    }
    const spot = this.spotOf(event, zoom);
    if (!press || !spot || spot.index !== press.index || spot.row !== press.row) return;
    const { row, x } = spot;
    if (row.kind === "note") return x >= this.width - NOTE_DELETE ? this.onDelete(row.note, cx) : this.onNote(row.note, cx);
    if (row.kind === "gap") this.onGap(row, cx);
    else if (row.kind === "hunk") {
      this.hunk = row.hunk;
      if (x >= this.width - HUNK_ACTION) this.onHunk(row.hunk, cx);
      cx.notify();
    }
  }

  step(by) {
    const count = this.patch?.hunks.length ?? 0;
    if (!count) return;
    this.hunk = Math.min(count - 1, Math.max(0, this.hunk + by));
    this.reveal(this.rows.findIndex((row) => row.kind === "hunk" && row.hunk === this.hunk));
  }

  reveal(index) {
    if (index >= 0) this.scroll.scroll_to_item(index, "top");
  }

  draw({ zoom, font, action }, t) {
    return div()
      .id(`${this.id}-area`)
      .flex_1()
      .min_h(0)
      .min_w(0)
      .relative()
      .font_family(font)
      .on_size_change((area, cx) => {
        if (this.resize(Math.round(area.width / zoom))) cx.notify();
      })
      .on_mouse_down("left", (event) => this.pressed(event, zoom))
      .on_mouse_move((event, cx) => this.dragged(event, zoom, cx))
      .on_mouse_up("left", (event, cx) => this.released(event, zoom, cx))
      .child(
        v_virtual_list(this.id, this.rows.length, this.heights, (index) => String(index), (range, cx) => this.drawRows(range, action, t, cx))
          .track_scroll(this.scroll)
          .size_full(),
      )
      .child(Scrollbar.vertical(this.id).viewport_from_layout().absolute().inset_0());
  }
}
