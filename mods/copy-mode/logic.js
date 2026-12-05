export const PAGE = 20;

const SHIFTED = { g: "G", v: "V", 4: "$" };

export function keyOf(event) {
  const key = event?.key ?? "";
  if (event?.modifiers?.shift && SHIFTED[key]) return SHIFTED[key];
  return key;
}

const WORD = /[\p{L}\p{N}_]/u;

export const HINTS = [
  { keys: "hjkl", label: "move" },
  { keys: "w b", label: "word" },
  { keys: "0 $", label: "line" },
  { keys: "v V", label: "select" },
  { keys: "y", label: "copy", tone: "accent" },
  { keys: "/", label: "find" },
  { keys: "esc", label: "", tone: "dim" },
];

export function lineText(row) {
  return (row?.cells ?? []).flatMap((cell) => (cell.wide ? [cell.text || " ", ""] : [cell.text || " "]));
}

export function lastCol(cells) {
  let end = cells.length - 1;
  while (end > 0 && cells[end] === " ") end -= 1;
  return Math.max(0, end);
}

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

function wordStart(cells, col) {
  return WORD.test(cells[col] ?? "") && !WORD.test(cells[col - 1] ?? "");
}

export function move(pos, key, { total, line }) {
  const last = Math.max(0, total - 1);
  const at = (row) => lineText(line(row));
  const cells = at(pos.row);
  switch (key) {
    case "h":
    case "left":
      return { row: pos.row, col: Math.max(0, pos.col - 1) };
    case "l":
    case "right":
      return { row: pos.row, col: Math.min(lastCol(cells), pos.col + 1) };
    case "k":
    case "up":
      return { row: Math.max(0, pos.row - 1), col: pos.col };
    case "j":
    case "down":
      return { row: Math.min(last, pos.row + 1), col: pos.col };
    case "u":
      return { row: Math.max(0, pos.row - PAGE), col: pos.col };
    case "d":
      return { row: Math.min(last, pos.row + PAGE), col: pos.col };
    case "0":
      return { row: pos.row, col: 0 };
    case "$":
      return { row: pos.row, col: lastCol(cells) };
    case "g":
      return { row: 0, col: 0 };
    case "G":
      return { row: last, col: 0 };
    case "w": {
      for (let row = pos.row; row <= last; row += 1) {
        const text = row === pos.row ? cells : at(row);
        for (let col = row === pos.row ? pos.col + 1 : 0; col < text.length; col += 1) if (wordStart(text, col)) return { row, col };
      }
      return pos;
    }
    case "b": {
      for (let row = pos.row; row >= 0; row -= 1) {
        const text = row === pos.row ? cells : at(row);
        for (let col = (row === pos.row ? pos.col : text.length) - 1; col >= 0; col -= 1) if (wordStart(text, col)) return { row, col };
      }
      return { row: 0, col: 0 };
    }
    default:
      return null;
  }
}

export function selection({ anchor, mode, pos }) {
  if (!anchor) return { at: pos, to: pos, mode: "cell" };
  return { at: anchor, to: pos, mode: mode === "line" ? "line" : "cell" };
}

export const clampTo = (pos, total) => ({ row: clamp(pos.row, 0, Math.max(0, total - 1)), col: Math.max(0, pos.col) });
