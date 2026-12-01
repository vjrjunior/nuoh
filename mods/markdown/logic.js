import { folderOf, MARKDOWN_FILE, nameOf, normalPath, shortFolder } from "../../lib/paths.js";

const WEB = /^(https?:|mailto:)/i;
const MARKDOWN = /\.(md|markdown)$/i;
const FENCE = /^(---|\.\.\.)\s*$/;

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]|$)/;
const CODE_FENCE = /^ {0,3}(`{3,}|~{3,})/;
const CODE_CLOSE = /^ {0,3}(`{3,}|~{3,})\s*$/;
const DEEP = /^( {4}|\t)/;

function frontMatterEnd(lines) {
  if (lines[0]?.replace(/\r$/, "") !== "---") return 0;
  const end = lines.findIndex((line, index) => index > 0 && FENCE.test(line.replace(/\r$/, "")));
  return end < 0 ? 0 : end + 1;
}

function kindsOf(lines) {
  const kinds = [];
  let fence = null;
  lines.forEach((raw, index) => {
    const line = raw.replace(/\r$/, "");
    if (fence) {
      kinds.push({ kind: "code", from: fence.from });
      const close = CODE_CLOSE.exec(line);
      if (close && close[1][0] === fence.char && close[1].length >= fence.size) fence = null;
      return;
    }
    const open = CODE_FENCE.exec(line);
    if (open) {
      fence = { char: open[1][0], size: open[1].length, from: index };
      kinds.push({ kind: "code", from: index });
    } else kinds.push({ kind: HEADING.test(line) ? "heading" : line.trim() ? "text" : "blank" });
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

export function markdownBlocks(text, line = null) {
  const all = String(text ?? "").split("\n");
  const offset = frontMatterEnd(all);
  const lines = all.slice(offset);
  const kinds = kindsOf(lines);
  const starts = new Set([0]);
  kinds.forEach((kind, index) => kind.kind === "heading" && starts.add(index));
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
    const part = lines.slice(start, end);
    if (unit && unit.first >= start && unit.first < end) {
      const from = part.slice(0, unit.first - start).reduce((sum, one) => sum + one.length + 1, 0);
      const to = from + lines.slice(unit.first, unit.last + 1).join("\n").length;
      mark = { index: blocks.length, start: from, end: to };
    }
    const level = kinds[start].kind === "heading" ? HEADING.exec(lines[start])[1].length : null;
    blocks.push({ text: part.join("\n"), line: offset + start + 1, ...(level ? { heading: level } : {}) });
  });
  return { blocks, mark };
}

export function linkTarget(file, url) {
  const raw = String(url ?? "").trim();
  if (WEB.test(raw)) return { kind: "web", url: raw };
  let path = raw.replace(/^file:\/\//i, "").replace(/[#?].*$/, "");
  if (!path) return { kind: "none" };
  try {
    path = decodeURIComponent(path);
  } catch {}
  const full = normalPath(path.startsWith("/") ? path : `${folderOf(file)}/${path}`);
  return MARKDOWN.test(full) ? { kind: "markdown", path: full } : { kind: "file", path: full };
}

const MENTION = /[^\s`'"<>()[\]{}|│⎿●✻*,;]+?\.(?:md|markdown|mdx)(?![\w-])/giu;
const SCHEME = /^[a-z][\w+.-]*:\/\//i;
const ENDED = /\.(?:md|markdown|mdx)\W*$/i;
const BARE = /^[\w.-]+\.(?:md|markdown|mdx)$/i;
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
  'top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0; cd "$top" || exit 0; printf "%s\\n" "$top"; ' +
  'git ls-files --cached --others --exclude-standard | awk -F/ \'BEGIN { for (i = 1; i < ARGC; i++) want[ARGV[i]] = 1; ARGC = 1 } want[$NF] && seen[$NF]++ < ' +
  PER_NAME +
  "' \"$@\"";

export function parseLookup(stdout) {
  const [top, ...rest] = String(stdout ?? "").split("\n");
  const byName = new Map();
  if (!top) return byName;
  for (const relative of rest.filter(Boolean)) {
    const name = nameOf(relative);
    byName.set(name, [...(byName.get(name) ?? []), `${top}/${relative}`]);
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
