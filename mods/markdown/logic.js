import { folderOf, MARKDOWN_FILE, nameOf, normalPath, shortFolder } from "../../lib/paths.js";

const WEB = /^(https?:|mailto:)/i;
const MARKDOWN = /\.(md|markdown)$/i;
const FENCE = /^(---|\.\.\.)\s*$/;

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]|$)/;
const FENCE_OPEN = /^(`{3,}(?=[^`]*$)|~{3,})/;
const FENCE_CLOSE = /^(`{3,}|~{3,})\s*$/;
const LIST_MARK = /^([-*+]|\d{1,9}[.)])(?=[ \t]|$)/;
const RULE = /^([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const DEEP = /^( {4}|\t)/;
const NO_FRAME = { base: 0, depth: 0 };

function frontMatterEnd(lines) {
  if (lines[0]?.replace(/\r$/, "") !== "---") return 0;
  const end = lines.findIndex((line, index) => index > 0 && FENCE.test(line.replace(/\r$/, "")));
  return end < 0 ? 0 : end + 1;
}

function indentOf(line) {
  let column = 0;
  for (const char of line) {
    if (char === " ") column += 1;
    else if (char === "\t") column += 4 - (column % 4);
    else break;
  }
  return column;
}

function dedent(line, columns) {
  let column = 0;
  let index = 0;
  while (index < line.length && column < columns) {
    if (line[index] === " ") column += 1;
    else if (line[index] === "\t") column += 4 - (column % 4);
    else break;
    index += 1;
  }
  return line.slice(index);
}

function within(open, indent) {
  let depth = 0;
  while (depth < open.length && open[depth] <= indent) depth += 1;
  return { base: depth ? open[depth - 1] : 0, depth };
}

function itemIndent(rest, indent) {
  if (RULE.test(rest)) return null;
  const mark = LIST_MARK.exec(rest);
  if (!mark) return null;
  const after = rest.slice(mark[1].length);
  const gap = indentOf(after);
  return indent + mark[1].length + (!after.trim() || gap > 4 ? 1 : gap);
}

function kindsOf(lines) {
  const kinds = [];
  let open = [];
  let fence = null;
  let previous = "blank";
  lines.forEach((raw, index) => {
    const line = raw.replace(/\r$/, "");
    const indent = indentOf(line);
    const blank = !line.trim();
    if (fence && !blank && indent < fence.base) fence = null;
    if (fence) {
      const close = indent - fence.base <= 3 ? FENCE_CLOSE.exec(line.trimStart()) : null;
      const closing = Boolean(close && close[1][0] === fence.char && close[1].length >= fence.size);
      kinds.push({ kind: "code", from: fence.from, ...(closing ? { close: true } : {}) });
      if (closing) fence = null;
      previous = "code";
      return;
    }
    if (blank) {
      kinds.push({ kind: "blank" });
      previous = "blank";
      return;
    }
    const before = open;
    const here = within(open, indent);
    const rest = line.trimStart();
    const near = indent - here.base <= 3;
    const opening = near ? FENCE_OPEN.exec(rest) : null;
    if (opening) {
      fence = { char: opening[1][0], size: opening[1].length, from: index, base: here.base };
      open = open.slice(0, here.depth);
      kinds.push({ kind: "code", from: index, indent, open: before, base: here.base, depth: here.depth });
      previous = "code";
      return;
    }
    const item = near ? itemIndent(rest, indent) : null;
    const heading = HEADING.test(line);
    const lazy = previous === "text" && item == null && !heading;
    if (!lazy) open = open.slice(0, here.depth);
    if (item != null) open = [...open, item];
    kinds.push({ kind: heading ? "heading" : "text", indent, open: before, lazy });
    previous = heading ? "heading" : "text";
  });
  return kinds;
}

function unitAt(kinds, at) {
  let index = at;
  if (kinds[index].kind === "blank") {
    let other = index;
    while (kinds[other]?.kind === "blank") other += 1;
    if (!kinds[other]) other = index;
    while (kinds[other]?.kind === "blank") other -= 1;
    if (!kinds[other]) return null;
    index = other;
  }
  const { kind, from } = kinds[index];
  const same = (other) => kinds[other]?.kind === kind && (kind !== "code" || kinds[other].from === from);
  if (kind === "heading") return { first: index, last: index };
  let first = index;
  let last = index;
  while (same(first - 1)) first -= 1;
  while (same(last + 1)) last += 1;
  return { first, last };
}

function cutFor(lines, kinds, unit) {
  let cut = unit.first;
  while (kinds[cut].kind === "text" && DEEP.test(lines[cut])) {
    let previous = cut - 1;
    while (previous >= 0 && kinds[previous].kind === "blank") previous -= 1;
    if (previous < 0 || kinds[previous].kind !== "text") return null;
    while (kinds[previous - 1]?.kind === "text") previous -= 1;
    cut = previous;
  }
  return cut;
}

const LANGUAGE_NAMES = {
  ts: "js",
  tsx: "js",
  mts: "js",
  cts: "js",
  jsx: "js",
  mjs: "js",
  cjs: "js",
  typescript: "js",
  javascript: "js",
  node: "js",
  shell: "bash",
  console: "bash",
  shellscript: "bash",
  zsh: "bash",
  toml: "yaml",
  yml: "yaml",
  jsonc: "json",
  json5: "json",
  golang: "go",
  svelte: "html",
  vue: "html",
  htm: "html",
  md: "markdown",
  txt: "text",
  plain: "text",
  plaintext: "text",
};

export function fenceLabel(info) {
  return String(info ?? "").trim().split(/\s+/)[0].replace(/^[{.]+|[}]+$/g, "");
}

export function codeLanguage(info) {
  const name = fenceLabel(info).toLowerCase();
  if (!name) return "text";
  return LANGUAGE_NAMES[name] ?? name;
}

function fencesOf(lines, kinds) {
  const fences = new Map();
  kinds.forEach((kind, index) => {
    if (kind.kind !== "code" || kind.from !== index) return;
    let last = index;
    while (kinds[last + 1]?.kind === "code" && kinds[last + 1].from === index) last += 1;
    const closed = last > index && kinds[last].close === true;
    const inner = lines.slice(index + 1, closed ? last : last + 1).map((one) => dedent(one.replace(/\r$/, ""), kind.indent));
    if (!closed) while (inner.length && !inner.at(-1).trim()) inner.pop();
    const info = lines[index].replace(/\r$/, "").trimStart().replace(/^(`{3,}|~{3,})/, "").trim();
    fences.set(index, { end: last + 1, base: kind.base, depth: kind.depth, code: { info, label: fenceLabel(info), language: codeLanguage(info), text: inner.join("\n") } });
  });
  return fences;
}

function framesOf(kinds, fences) {
  const ends = new Map([...fences.values()].map((fence) => [fence.end, fence]));
  const frames = [];
  const drops = [];
  let frame = NO_FRAME;
  kinds.forEach((kind, index) => {
    const ended = ends.get(index);
    if (ended) frame = ended.depth ? { base: ended.base, depth: ended.depth } : NO_FRAME;
    const starts = kind.kind === "code" ? kind.from === index : kind.kind !== "blank";
    if (frame.base && starts && !kind.lazy && kind.indent < frame.base) {
      frame = within(kind.open, kind.indent);
      drops.push(index);
    }
    frames.push(frame);
  });
  return { frames, drops };
}

export function markdownBlocks(text, line = null) {
  const all = String(text ?? "").split("\n");
  const offset = frontMatterEnd(all);
  const lines = all.slice(offset);
  const kinds = kindsOf(lines);
  const fences = fencesOf(lines, kinds);
  const { frames, drops } = framesOf(kinds, fences);
  const starts = new Set([0, ...drops]);
  kinds.forEach((kind, index) => kind.kind === "heading" && starts.add(index));
  for (const [start, fence] of fences) {
    starts.add(start);
    if (fence.end < lines.length) starts.add(fence.end);
  }
  let unit = null;
  if (Number.isInteger(line) && line > 0) {
    unit = unitAt(kinds, Math.min(Math.max(line - 1 - offset, 0), lines.length - 1));
    const cut = unit && cutFor(lines, kinds, unit);
    if (cut != null) {
      const head = Math.max(...[...starts].filter((start) => start <= cut));
      const body = kinds[head].kind === "heading" ? head + 1 : head;
      if (kinds.slice(body, cut).some((kind) => kind.kind !== "blank")) starts.add(cut);
    }
  }
  const ordered = [...starts].sort((a, b) => a - b);
  const blocks = [];
  let mark = null;
  ordered.forEach((start, index) => {
    const end = ordered[index + 1] ?? lines.length;
    if (kinds.slice(start, end).every((kind) => kind.kind === "blank")) return;
    const fence = fences.get(start);
    const frame = fence ?? frames[start] ?? NO_FRAME;
    const flat = (one) => (frame.base && !fence ? dedent(one, frame.base) : one);
    const part = lines.slice(start, end).map(flat);
    if (unit && unit.first >= start && unit.first < end) {
      const from = part.slice(0, unit.first - start).reduce((sum, one) => sum + one.length + 1, 0);
      const to = from + lines.slice(unit.first, Math.min(unit.last + 1, end)).map(flat).join("\n").length;
      mark = { index: blocks.length, start: from, end: to };
    }
    const level = kinds[start].kind === "heading" ? HEADING.exec(lines[start])[1].length : null;
    blocks.push({ text: part.join("\n"), line: offset + start + 1, ...(level ? { heading: level } : {}), ...(fence ? { code: fence.code } : {}), ...(frame.depth ? { depth: frame.depth } : {}) });
  });
  return { blocks, mark };
}

const decoded = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

function anchorOf(url) {
  const at = String(url ?? "").indexOf("#");
  if (at < 0) return null;
  const anchor = decoded(String(url).slice(at + 1)).trim();
  return anchor === "" ? null : anchor;
}

export function linkTarget(file, url) {
  const raw = String(url ?? "").trim();
  if (WEB.test(raw)) return { kind: "web", url: raw };
  const anchor = anchorOf(raw);
  const spot = anchor ? { anchor } : {};
  let path = raw.replace(/^file:\/\//i, "").replace(/[#?].*$/, "");
  if (!path) return anchor ? { kind: "anchor", anchor } : { kind: "none" };
  path = decoded(path);
  const full = normalPath(path.startsWith("/") ? path : `${folderOf(file)}/${path}`);
  return MARKDOWN.test(full) ? { kind: "markdown", path: full, ...spot } : { kind: "file", path: full };
}

const LINE_ANCHOR = /^L(\d+)(?:-L?\d+)?$/;
const CLOSING = /[ \t]+#+[ \t]*$/;
const LINK = /!?\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])?/g;
const TAG = /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^>]*)?\/?>/g;
const EMPHASIS = /(^|[^\p{L}\p{M}\p{N}_])_+|_+(?=$|[^\p{L}\p{M}\p{N}_])/gu;
const DROPPED = /[^\p{L}\p{M}\p{N} _-]/gu;

export function lineAnchor(anchor) {
  const found = LINE_ANCHOR.exec(String(anchor ?? ""));
  const line = found ? Number(found[1]) : 0;
  return line > 0 ? line : null;
}

export function slug(heading) {
  return String(heading ?? "")
    .normalize("NFC")
    .trim()
    .replace(LINK, "$1")
    .replace(TAG, "")
    .replace(EMPHASIS, "$1")
    .toLowerCase()
    .replace(DROPPED, "")
    .replace(/ /g, "-");
}

export function anchors(text) {
  const all = String(text ?? "").split("\n");
  const offset = frontMatterEnd(all);
  const lines = all.slice(offset);
  const found = new Map();
  kindsOf(lines).forEach((kind, index) => {
    if (kind.kind !== "heading") return;
    const title = lines[index].replace(/\r$/, "").replace(HEADING, "").replace(CLOSING, "").replace(/^#+[ \t]*$/, "");
    const base = slug(title);
    let name = base;
    for (let repeat = 1; found.has(name); repeat++) name = `${base}-${repeat}`;
    found.set(name, offset + index + 1);
  });
  return found;
}

export function noHeading(anchor, file) {
  return { title: `No heading "#${anchor}" in ${nameOf(file)}`, level: "warning", timeout: 3000 };
}

const unixLines = (text) => String(text ?? "").replace(/\r\n/g, "\n");

export const endingOf = (text) => (String(text ?? "").includes("\r\n") ? "\r\n" : "\n");

export const sameText = (one, other) => unixLines(one) === unixLines(other);

export function withEnding(text, ending) {
  const plain = unixLines(text);
  return ending === "\r\n" ? plain.replace(/\n/g, "\r\n") : plain;
}

export function conflictNote(conflict) {
  return conflict?.text == null ? "The file was deleted while you edited it." : "The file changed on disk while you edited it.";
}

export function anchorLine(text, anchor) {
  const line = lineAnchor(anchor);
  if (line) return line;
  const found = anchors(text);
  return found.get(anchor) ?? found.get(slug(anchor)) ?? null;
}

const MENTION = /[^\s`'"<>()[\]{}|│⎿●✻*,;]+?\.(?:md|markdown|mdx)(?![\w-])/giu;
const SCHEME = /^[a-z][\w+.-]*:\/\//i;
const ENDED = /\.(?:md|markdown|mdx)\W*$/i;
const BARE = /^[\p{L}\p{M}\p{N}_.-]+\.(?:md|markdown|mdx)$/iu;
const LISTED = 12;
const PER_NAME = 2;
const FOLDER_CHARS = 36;

function tokens(text) {
  const out = [];
  for (const [match] of String(text).matchAll(MENTION)) {
    let path = match;
    if (SCHEME.test(path)) {
      if (!/^file:\/\//i.test(path)) continue;
      path = path.replace(/^file:\/\//i, "");
    } else if (path.includes(":")) path = path.slice(path.lastIndexOf(":") + 1);
    path = path.replace(/^@/, "");
    try {
      path = decodeURIComponent(path);
    } catch {}
    if (path.length > 3) out.push(path);
  }
  return out;
}

export function mentions(text) {
  const lines = String(text ?? "").split("\n");
  const seen = new Set();
  const out = [];
  const add = (list) => {
    for (const path of list) {
      if (seen.has(path)) continue;
      seen.add(path);
      out.push(path);
    }
  };
  for (let index = lines.length - 1; index >= 0; index--) {
    const tail = lines[index].match(/\S+$/)?.[0];
    const head = lines[index + 1]?.match(/^\s*(\S+)/)?.[1];
    if (tail && head && !ENDED.test(tail)) add(tokens(tail + head));
    add(tokens(lines[index]).reverse());
  }
  return out;
}

export const EXISTING =
  'cd "$1" 2>/dev/null || cd /; shift; for p do a=$p; case $a in "~/"*) a="$HOME/${a#??}";; esac; ' +
  '[ -f "$a" ] && printf "%s\\0%s/%s\\0" "$p" "$(cd "$(dirname "$a")" && pwd)" "$(basename "$a")"; done; :';

export function parseExisting(stdout) {
  const fields = String(stdout ?? "").split("\0");
  const found = new Map();
  for (let index = 0; index + 1 < fields.length; index += 2) {
    if (fields[index]) found.set(fields[index], fields[index + 1]);
  }
  return found;
}

export function missingNames(candidates, found) {
  return [...new Set(candidates.filter((path) => !found.has(path) && BARE.test(path)))].slice(0, LISTED);
}

export const LOOKUP =
  'top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0; cd "$top" || exit 0; printf "%s\\0" "$top"; ' +
  "git ls-files --cached --others --exclude-standard -z";

export function parseLookup(stdout, names) {
  const [top, ...rest] = String(stdout ?? "").split("\0");
  const wanted = new Set(names);
  const byName = new Map();
  if (!top) return byName;
  for (const relative of rest) {
    const name = nameOf(relative);
    const hits = byName.get(name) ?? [];
    if (relative && wanted.has(name) && hits.length < PER_NAME) byName.set(name, [...hits, `${top}/${relative}`]);
  }
  return byName;
}

export function onScreen(candidates, found, byName) {
  const out = [];
  for (const path of candidates) {
    const hits = found.has(path) ? [found.get(path)] : (byName.get(path) ?? []);
    for (const hit of hits) if (!out.includes(hit)) out.push(hit);
  }
  return out;
}

export const REPO_MARKDOWN =
  'top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0; cd "$top" || exit 0; printf "%s\\n" "$top"; ' +
  "git ls-files --cached --others --exclude-standard -z -- '*.md' '*.markdown' '*.mdx' | xargs -0 ls -t -- 2>/dev/null | head -n 1000";

export function parseRepoMarkdown(stdout) {
  const [top, ...rest] = String(stdout ?? "").split("\n");
  if (!top) return { top: null, files: [] };
  return { top, files: rest.filter((relative) => MARKDOWN_FILE.test(relative)).map((relative) => `${top}/${relative}`) };
}

export function where(path, top, home) {
  const folder = folderOf(path);
  let shown;
  if (top && folder === top) shown = nameOf(top);
  else if (top && folder.startsWith(`${top}/`)) shown = folder.slice(top.length + 1);
  else shown = shortFolder(folder, home);
  if (shown.length <= FOLDER_CHARS) return shown;
  const parts = shown.split("/");
  let kept = parts.at(-1);
  for (let index = parts.length - 2; index >= 0 && `…/${parts[index]}/${kept}`.length <= FOLDER_CHARS; index--) kept = `${parts[index]}/${kept}`;
  return `…/${kept}`;
}

export function pickerRows(screen, repo, filter, { top, home, limit = 200 } = {}) {
  const query = String(filter ?? "").trim().toLowerCase();
  const fits = (path) => !query || (top && path.startsWith(`${top}/`) ? path.slice(top.length + 1) : shortFolder(path, home)).toLowerCase().includes(query);
  const byName = (a, b) => Number(!nameOf(a).toLowerCase().includes(query)) - Number(!nameOf(b).toLowerCase().includes(query));
  const row = (path) => ({ path, name: nameOf(path), where: where(path, top, home) });
  const shownScreen = screen.filter(fits);
  const taken = new Set(shownScreen);
  const shownRepo = repo.filter((path) => !taken.has(path) && fits(path));
  if (query) shownRepo.sort(byName);
  return { screen: shownScreen.map(row), repo: shownRepo.slice(0, limit).map(row) };
}

export function sourceOf(given, list, now) {
  const local = (terminal) => (terminal && !terminal.includes("/") ? terminal : null);
  if (given?.terminal) {
    const pane = list.find((candidate) => candidate.pane === given.pane) ?? list.find((candidate) => candidate.terminal === given.terminal) ?? null;
    return { terminal: local(given.terminal), pane: pane?.pane ?? null, cwd: pane?.cwd ?? null };
  }
  const focusedPane = now?.pane ? list.find((candidate) => candidate.pane === now.pane) : null;
  const pane = focusedPane?.terminal ? focusedPane : list.find((candidate) => candidate.tab === now?.tab && candidate.terminal) ?? null;
  if (pane) return { terminal: local(pane.terminal), pane: pane.pane, cwd: pane.cwd ?? null };
  return { terminal: local(now?.terminal ?? null), pane: null, cwd: now?.cwd ?? null };
}
