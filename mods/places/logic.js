import { placeOf } from "../../lib/checkouts.js";
import { expandHome, folderOf, isWinPath, nameOf, shortFolder } from "../../lib/paths.js";
import { psq } from "../../lib/powershell.js";

export const POPUP = { width: 560, height: 446 };
export const TAB_REQUEST = "places.tab";
export const REQUEST_MS = 3000;
export const KEEP_MS = 1000;
export const INDEX_MS = 10 * 60 * 1000;
export const INDEX_DEPTH = 4;
export const INDEX_LIMIT = 40000;
export const LISTED_LIMIT = 500;
export const SEARCH_LIMIT = 60;
export const SKIPPED = ["node_modules", "vendor", "Library", "Applications", "Pictures", "Music", "Movies", "__pycache__", "venv"];

const TEMP = [/^\/tmp(\/|$)/, /^\/private\/tmp(\/|$)/, /^\/private\/var\/folders(\/|$)/, /^\/var\/folders(\/|$)/];
const PRUNE = ["'.*'", ...SKIPPED.map((name) => `'${name}'`)].map((name) => `-name ${name}`).join(" -o ");

export const INDEX = `find -L "$HOME" -mindepth 1 -maxdepth ${INDEX_DEPTH} \\( ${PRUNE} \\) -prune -o -type d -print 2>/dev/null | head -n ${INDEX_LIMIT}`;
export const LIST = `find -L "$1" -mindepth 1 -maxdepth 1 -type d ! -name '.*' 2>/dev/null | sort | head -n ${LISTED_LIMIT}`;
export const REPOS = `for f in "$@"; do c=$(git -C "$f" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) && printf '%s\\t%s\\n' "$f" "$c"; done; true`;
export const EXISTING = `for f in "$@"; do [ -d "$f" ] && printf '%s\\n' "$f"; done; true`;

export const EXISTING_PS = (paths) =>
  `foreach ($f in @(${paths.map(psq).join(",")})) { if (Test-Path -LiteralPath $f -PathType Container) { $f } }; exit 0`;

export const LIST_PS = (dir) =>
  `Get-ChildItem -LiteralPath ${psq(dir)} -Directory -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -notlike '.*' } | Sort-Object Name | Select-Object -First ${LISTED_LIMIT} -ExpandProperty FullName; exit 0`;

export const REPOS_PS = (paths) =>
  `foreach ($f in @(${paths.map(psq).join(",")})) { $c = git -C $f rev-parse --path-format=absolute --git-common-dir 2>$null; if ($LASTEXITCODE -eq 0 -and $c) { $f + [char]9 + $c } }; exit 0`;

export const INDEX_PS = (home) =>
  `$out=New-Object System.Collections.Generic.List[string];$skip=@(${SKIPPED.map(psq).join(",")});` +
  `function Walk($p,$d){if($d -ge ${INDEX_DEPTH} -or $out.Count -ge ${INDEX_LIMIT}){return};` +
  `foreach($c in Get-ChildItem -LiteralPath $p -Directory -Force -ErrorAction SilentlyContinue){` +
  `if($out.Count -ge ${INDEX_LIMIT}){return};` +
  `if($c.Name.StartsWith('.') -or $skip -contains $c.Name){continue};` +
  `$out.Add($c.FullName);` +
  `if(-not($c.Attributes -band [System.IO.FileAttributes]::ReparsePoint)){Walk $c.FullName ($d+1)}}};` +
  `Walk ${psq(home)} 0;$out;exit 0`;

export const isTemp = (path) => TEMP.some((rule) => rule.test(path));

const lines = (text) =>
  String(text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

export function readRecent(text) {
  try {
    const recent = JSON.parse(text)?.recent;
    if (!Array.isArray(recent)) return [];
    return [...new Set(recent.map((one) => one?.folder).filter((folder) => typeof folder === "string" && (folder.startsWith("/") || isWinPath(folder)) && !isTemp(folder)))];
  } catch {
    return [];
  }
}

export function parseRepos(text) {
  const repos = new Map();
  for (const line of lines(text)) {
    const [folder, common] = line.split("\t");
    if (folder && common?.endsWith("/.git")) repos.set(folder, common.slice(0, -5));
  }
  return repos;
}

const DRIVE_ROOT = /^[A-Za-z]:\\$/;

export const parseFolders = (text) => lines(text).filter((line) => line.startsWith("/") || isWinPath(line) || DRIVE_ROOT.test(line));

export function rowOf(path, home, tag = null) {
  return { path, name: path === "/" ? "/" : nameOf(path), where: shortFolder(path, home), tag };
}

function section(title, rows) {
  return rows.length > 0 ? [{ title, rows }] : [];
}

function sameMachine(space, machine) {
  return (space.machine ?? null) === (machine ?? null);
}

function terminalFolders(space, panes) {
  const tabs = new Set((space.tabs ?? []).map((tab) => tab.id));
  return [...new Set((panes ?? []).filter((pane) => tabs.has(pane.tab) && pane.cwd).map((pane) => pane.cwd))];
}

export function newSpaceSections({ spaces, panes, places, machine = null, focused = null, repos = new Map(), recent = [], home }) {
  const seen = new Set();
  const take = (path) => (path && !seen.has(path) ? (seen.add(path), true) : false);
  const ordered = [...spaces].filter((space) => sameMachine(space, machine)).sort((a, b) => (a.id === focused ? -1 : b.id === focused ? 1 : 0));
  const open = [];
  for (const space of ordered) {
    const path = placeOf(space, panes, places);
    if (take(path)) open.push(rowOf(path, home, space.name && space.name !== nameOf(path) ? space.name : null));
  }
  const repoRows = [];
  for (const row of open) {
    const main = repos.get(row.path);
    if (take(main)) repoRows.push(rowOf(main, home, "main checkout"));
  }
  const recentRows = recent.filter(take).map((path) => rowOf(path, home, "recent"));
  return [...section("Spaces", open), ...section("Repositories", repoRows), ...section("Recent", recentRows)];
}

export function spaceSections({ space, panes, places, repos = new Map(), home }) {
  const now = placeOf(space, panes, places);
  const seen = new Set([now]);
  const terminals = terminalFolders(space, panes).filter((path) => !seen.has(path));
  for (const path of terminals) seen.add(path);
  const repoRows = [];
  for (const path of [now, ...terminals]) {
    const main = repos.get(path);
    if (main && !seen.has(main)) {
      seen.add(main);
      repoRows.push(rowOf(main, home, "main checkout"));
    }
  }
  return [
    ...section("Now", now ? [{ ...rowOf(now, home), now: true }] : []),
    ...section("Terminals", terminals.map((path) => rowOf(path, home))),
    ...section("Repository", repoRows),
  ];
}

export function foldersToAsk(sections) {
  return [...new Set(sections.flatMap((one) => one.rows.map((row) => row.path)))];
}

export function typedPath(text, home) {
  const typed = String(text ?? "").trim();
  if (!/^[~/]/.test(typed) && !isWinPath(typed)) return null;
  const base = String(home).replace(/[\\/]+$/, "");
  const path = typed === "~" ? `${base}${base.includes("\\") ? "\\" : "/"}` : expandHome(typed, home);
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  const dir = cut > 0 ? path.slice(0, cut) : "/";
  return { dir: /^[A-Za-z]:$/.test(dir) ? `${dir}\\` : dir, prefix: path.slice(cut + 1), path };
}

export function browseRows(typed, listed, home) {
  const prefix = typed.prefix.toLowerCase();
  const inside = listed.filter((path) => nameOf(path).toLowerCase().startsWith(prefix)).map((path) => rowOf(path, home));
  return prefix ? inside : [{ ...rowOf(typed.dir, home), tag: "this folder" }, ...inside];
}

const wordsOf = (text) =>
  String(text ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

export function filterSections(sections, text) {
  const words = wordsOf(text);
  if (words.length === 0) return sections;
  return sections
    .map((one) => ({ ...one, rows: one.rows.filter((row) => words.every((word) => `${row.name} ${row.where} ${row.tag ?? ""}`.toLowerCase().includes(word))) }))
    .filter((one) => one.rows.length > 0);
}

export function searchIndex(index, text, home, { except = [], limit = SEARCH_LIMIT } = {}) {
  const words = wordsOf(text);
  if (words.length === 0) return [];
  const skip = new Set(except);
  const found = [];
  for (const path of index) {
    if (skip.has(path)) continue;
    const lower = path.toLowerCase();
    if (!words.every((word) => lower.includes(word))) continue;
    const name = nameOf(lower);
    let score = 0;
    for (const word of words) {
      if (name.includes(word)) score += 10;
      if (name.startsWith(word)) score += 5;
      if (name === word) score += 5;
    }
    found.push({ path, score });
  }
  found.sort((a, b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path));
  return found.slice(0, limit).map((one) => rowOf(one.path, home));
}

export function intoFolder(path, home) {
  const sep = String(path).includes("\\") ? "\\" : "/";
  return `${shortFolder(path, home).replace(/[\\/]+$/, "")}${sep}`;
}

export function upFolder(text, home) {
  const typed = typedPath(text, home);
  if (!typed) return null;
  const from = typed.prefix ? typed.dir : folderOf(typed.dir);
  return from ? intoFolder(from, home) : null;
}

export function indexFresh(entry, now) {
  return Boolean(entry && Array.isArray(entry.folders) && now - entry.at < INDEX_MS);
}

export function freshRequest(request, taken, now) {
  if (!request || typeof request !== "object" || typeof request.at !== "number") return null;
  if (request.at === taken || now - request.at > REQUEST_MS) return null;
  return request;
}

export function tabArgs({ space, folder, request }) {
  return {
    ...(space ? { space } : {}),
    ...(folder ? { folder } : {}),
    ...(typeof request?.name === "string" && request.name ? { name: request.name } : {}),
    ...(Array.isArray(request?.argv) && request.argv.length > 0 ? { argv: request.argv } : {}),
  };
}
