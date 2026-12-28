const QUOTED = 40;
const OLD = "old";

export const sideOf = (line) => (line.mark === "-" ? OLD : "new");
export const numberOf = (line, side) => (side === OLD ? line.old : line.next);

export function spanOf(lines, { side, from, to }) {
  const byNumber = new Map();
  for (const line of lines) {
    if (side === OLD ? line.mark !== "+" : line.mark !== "-") byNumber.set(numberOf(line, side), line.text);
  }
  const code = [];
  for (let at = from; at <= to && byNumber.has(at); at++) code.push(byNumber.get(at));
  return { side, from, to: from + code.length - 1, code, before: byNumber.get(from - 1) ?? null, after: byNumber.get(from + code.length) ?? null };
}

export function findNote(lines, note) {
  const places = [];
  const first = lines.length ? lines[0].no : 0;
  const textAt = (no) => lines[no - first]?.text;
  for (const { no, text } of lines) {
    if (text === note.code[0] && note.code.every((line, at) => textAt(no + at) === line)) places.push(no);
  }
  if (places.length < 2) return places[0] ?? null;
  const near = places.filter((no) => (note.before == null || textAt(no - 1) === note.before) && (note.after == null || textAt(no + note.code.length) === note.after));
  if (near.length === 1) return near[0];
  return near.includes(note.from) ? note.from : null;
}

export const numbered = (texts, first = 1) => texts.map((text, at) => ({ no: first + at, text }));

export function oldLines(patch) {
  return patch.hunks.map((hunk) => hunk.lines.filter((line) => line.mark !== "+").map((line) => ({ no: line.old, text: line.text })));
}

export function findOld(patches, note) {
  const found = new Set(patches.flatMap(oldLines).map((lines) => findNote(lines, note)).filter((no) => no != null));
  if (found.size === 1) return [...found][0];
  return found.has(note.from) ? note.from : null;
}

export function linesLabel(from, count, side = "new") {
  return `${side === OLD ? "Removed line" : "Line"}${count > 1 ? `s ${from}–${from + count - 1}` : ` ${from}`}`;
}

function fenceFor(code) {
  const longest = code.reduce((most, line) => Math.max(most, ...(line.match(/`+/g) ?? [""]).map((run) => run.length)), 0);
  return "`".repeat(Math.max(3, longest + 1));
}

export function messageOf(notes, { branch }) {
  const items = notes.map(({ path, side, from, code, text, line }, index) => {
    const at = line ?? from;
    const end = code.length > 1 ? `-${at + code.length - 1}` : "";
    const facts = [side === OLD ? "removed code" : null, line == null ? "outdated: this code is no longer in the file as quoted" : null].filter(Boolean);
    const fence = fenceFor(code);
    const quoted = code.length > QUOTED ? [...code.slice(0, QUOTED), `… ${code.length - QUOTED} more lines`] : code;
    return [`${index + 1}. ${path}:${at}${end}${facts.length ? ` (${facts.join("; ")})` : ""}`, fence, ...quoted, fence, text].join("\n");
  });
  return [`Review notes on ${branch ?? "this repository"}: ${notes.length} ${notes.length === 1 ? "note" : "notes"}.`, ...items].join("\n\n");
}

export function wrapText(text, columns) {
  const out = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (let word of paragraph.split(" ")) {
      if (line && line.length + 1 + word.length > columns) {
        out.push(line);
        line = "";
      }
      while (word.length > columns) {
        out.push(word.slice(0, columns));
        word = word.slice(columns);
      }
      line = line ? `${line} ${word}` : word;
    }
    out.push(line);
  }
  return out;
}
