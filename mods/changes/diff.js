export const MAX_LINES = 3000;
export const MAX_BYTES = 2000000;
export const LONG_LINE = 2000;
export const GAP_STEP = 100;
const PATCH_LIMIT = 200000;
const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;
const NO_NEWLINE = "\\ No newline at end of file";
const PLAIN_MODES = new Set(["100644", "100755"]);
const KEPT_SHARE = 0.3;

const withoutReturn = (line) => (line.endsWith("\r") ? line.slice(0, -1) : line);

export function shown(text) {
  const cut = text.length > LONG_LINE ? `${text.slice(0, LONG_LINE)}…` : text;
  if (!cut.includes("\t")) return cut;
  let out = "";
  for (const char of cut) out += char === "\t" ? " ".repeat(4 - (out.length % 4)) : char;
  return out;
}

export function parsePatch(text) {
  const patch = { header: [], hunks: [], binary: false, conflict: false, cut: false };
  if (!text) return patch;
  const whole = text.endsWith("\n");
  const lines = (whole ? text.slice(0, -1) : text).split("\n");
  if (!whole) {
    patch.cut = true;
    lines.pop();
  }
  let hunk = null;
  let old = 0;
  let next = 0;
  let seen = 0;
  for (const raw of lines) {
    if (raw.startsWith("@@@")) {
      patch.conflict = true;
      hunk = null;
      continue;
    }
    const start = raw.startsWith("@@ ") ? HUNK.exec(withoutReturn(raw)) : null;
    if (start) {
      hunk = { old: Number(start[1]), oldCount: Number(start[2] ?? 1), next: Number(start[3]), nextCount: Number(start[4] ?? 1), note: start[5], lines: [], raw: [raw] };
      old = hunk.old;
      next = hunk.next;
      patch.hunks.push(hunk);
      continue;
    }
    if (!hunk) {
      if (raw.startsWith("Binary files ") || raw === "GIT binary patch") patch.binary = true;
      patch.header.push(raw);
      continue;
    }
    if (raw === NO_NEWLINE) {
      hunk.raw.push(raw);
      continue;
    }
    const mark = raw[0];
    if (mark !== " " && mark !== "+" && mark !== "-") continue;
    if (seen === MAX_LINES) {
      patch.cut = true;
      break;
    }
    seen += 1;
    hunk.raw.push(raw);
    const line = { mark, old: mark === "+" ? null : old++, next: mark === "-" ? null : next++, text: withoutReturn(raw.slice(1)) };
    hunk.lines.push(line);
  }
  return patch;
}

export function countsOf(patch) {
  let add = 0;
  let del = 0;
  for (const hunk of patch.hunks) {
    for (const line of hunk.lines) {
      if (line.mark === "+") add += 1;
      else if (line.mark === "-") del += 1;
    }
  }
  return { add, del };
}

export function hunkPatch(patch, index) {
  const hunk = patch.hunks[index];
  if (!hunk || patch.cut || patch.binary || patch.conflict) return null;
  const { header } = patch;
  if (!header[0]?.startsWith("diff --git ") || header.some((line) => /^(new file|deleted file|rename|copy) /.test(line))) return null;
  const mode = header.map((line) => /^index [0-9a-f]+\.\.[0-9a-f]+ (\d{6})$/.exec(line)?.[1] ?? /^new mode (\d{6})$/.exec(line)?.[1]).find(Boolean);
  if (!PLAIN_MODES.has(mode)) return null;
  const paths = header.filter((line) => line.startsWith("--- ") || line.startsWith("+++ "));
  if (paths.length !== 2) return null;
  const text = `${[header[0], ...paths, ...hunk.raw].join("\n")}\n`;
  return text.length > PATCH_LIMIT || /[\0\ufffd]/.test(text) ? null : text;
}

export function gapBefore(hunks, index) {
  const hunk = hunks[index];
  const before = hunks[index - 1];
  const after = (start, count) => start + (count || 1);
  const old = before ? after(before.old, before.oldCount) : 1;
  const next = before ? after(before.next, before.nextCount) : 1;
  const end = hunk.next + (hunk.nextCount === 0 ? 1 : 0);
  return end > next ? { old, next, count: end - next } : null;
}

function blocks(hunk) {
  const out = [];
  let block = null;
  for (const line of hunk.lines) {
    if (line.mark === " ") {
      out.push({ same: line });
      block = null;
      continue;
    }
    if (!block || (line.mark === "-" && block.add.length)) {
      block = { del: [], add: [] };
      out.push(block);
    }
    (line.mark === "-" ? block.del : block.add).push(line);
  }
  return out;
}

function leading(hunks, index, opened, sameRow) {
  const rows = [];
  const gap = gapBefore(hunks, index);
  if (gap) {
    const lines = (opened?.get(index) ?? []).slice(-gap.count);
    const hidden = gap.count - lines.length;
    if (hidden > 0) rows.push({ kind: "gap", hunk: index, count: hidden, next: gap.next, all: gap.count });
    lines.forEach((text, at) => rows.push(sameRow({ mark: " ", old: gap.old + hidden + at, next: gap.next + hidden + at, text }, -1)));
  }
  rows.push({ kind: "hunk", hunk: index, old: hunks[index].old, next: hunks[index].next, note: hunks[index].note });
  return rows;
}

export function unifiedRows(patch, opened) {
  const row = (line, hunk, pair = null) => ({ kind: "line", hunk, line, pair });
  return patch.hunks.flatMap((hunk, index) => [
    ...leading(patch.hunks, index, opened, row),
    ...blocks(hunk).flatMap((block) =>
      block.same ? [row(block.same, index)] : [...block.del.map((line, at) => row(line, index, block.add[at]?.text ?? null)), ...block.add.map((line, at) => row(line, index, block.del[at]?.text ?? null))],
    ),
  ]);
}

export function splitRows(patch, opened) {
  const same = (line, hunk) => ({ kind: "pair", hunk, left: line, right: line });
  return patch.hunks.flatMap((hunk, index) => [
    ...leading(patch.hunks, index, opened, same),
    ...blocks(hunk).flatMap((block) =>
      block.same ? [same(block.same, index)] : Array.from({ length: Math.max(block.del.length, block.add.length) }, (_, at) => ({ kind: "pair", hunk: index, left: block.del[at] ?? null, right: block.add[at] ?? null })),
    ),
  ]);
}

const wordsIn = (text) => text.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) ?? [];

export function changedPart(text, other) {
  if (other == null || text === other) return null;
  const mine = wordsIn(text);
  const theirs = wordsIn(other);
  const most = Math.min(mine.length, theirs.length);
  let head = 0;
  while (head < most && mine[head] === theirs[head]) head += 1;
  let tail = 0;
  while (tail < most - head && mine[mine.length - 1 - tail] === theirs[theirs.length - 1 - tail]) tail += 1;
  const lengthOf = (words) => words.join("").length;
  const start = lengthOf(mine.slice(0, head));
  const end = text.length - lengthOf(mine.slice(mine.length - tail));
  const solid = (part) => part.replace(/\s+/g, "").length;
  const total = solid(text);
  if (!total || (total - solid(text.slice(start, end))) / total < KEPT_SHARE) return null;
  return end > start ? { start, end } : null;
}
