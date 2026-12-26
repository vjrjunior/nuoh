import { CANVAS_FILE, folderOf, MARKDOWN_FILE, nameOf, nativePath } from "../../lib/paths.js";
import { IS_LINK_PS, psq } from "../../lib/powershell.js";

export const PER_FOLDER = 500;
export const TOTAL = 5000;
export const MATCHES = 200;
export const PER_FILE = 20;
const FOUND = 20000;
const SEARCH_BYTES = 1048576;
const BEFORE_MATCH = 24;
const AFTER_MATCH = 200;
const PREVIEW_CHARS = 400000;

const IGNORED_MARK = ":ignored:";
export const DONE_MARK = ":done:";
export const REFRESH_MS = 10000;
const POLL_MAX = 60000;
const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|heic|tiff?)$/i;
const DOCUMENT = /\.(pdf|docx?|xlsx?|pptx?|key|numbers|pages|zip|tar|gz|tgz|dmg|mp3|mp4|mov|wav)$/i;
const LANGUAGES = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", jsonc: "json", toml: "yaml", yml: "yaml", svelte: "html", vue: "html", htm: "html", sh: "bash", zsh: "bash" };
const SEVERITY = { added: 1, deleted: 2, modified: 3, conflict: 4 };
const LETTER = { added: "A", deleted: "D", modified: "M", conflict: "C" };

const SYSTEM_NAMES = [".DS_Store", ".Spotlight-V100", ".Trashes", ".fseventsd", ".TemporaryItems", ".DocumentRevisions-V100", ".apdisk", ".localized", "Icon\r"];
const SYSTEM_PREFIX = "._";
const SYSTEM_ANY_CASE = ["thumbs.db", "desktop.ini"];

const anyCase = (name) => name.replace(/[a-z]/g, (letter) => `[${letter}${letter.toUpperCase()}]`);
const SKIP_CASE = [".git", ...SYSTEM_NAMES.map((name) => `"${name}"`), `${SYSTEM_PREFIX}*`, ...SYSTEM_ANY_CASE.map(anyCase)].join("|");
const SKIP_FIND = [".git", "node_modules", ...SYSTEM_NAMES.map((name) => `"${name}"`), `"${SYSTEM_PREFIX}*"`]
  .map((name) => `-name ${name}`)
  .concat(SYSTEM_ANY_CASE.map((name) => `-iname "${name}"`))
  .join(" -o ");

export function isSystemFile(name) {
  return SYSTEM_NAMES.includes(name) || name.startsWith(SYSTEM_PREFIX) || SYSTEM_ANY_CASE.includes(name.toLowerCase());
}

const inSystemFile = (path) => path.split("/").some(isSystemFile);

export const LIST =
  'cd "$1" 2>/dev/null || exit 1; for f in .[!.]* ..?* *; do ' +
  `{ [ -e "$f" ] || [ -L "$f" ]; } || continue; case "$f" in ${SKIP_CASE}) continue;; esac; ` +
  'if [ -d "$f" ]; then printf "d\\0%s\\0" "$f"; else printf "f\\0%s\\0" "$f"; fi; done; ' +
  `printf "${DONE_MARK}\\0"`;

export const GIT_STATE =
  'top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0; cd "$top" || exit 0; printf "%s\\0" "$top"; ' +
  "git --no-optional-locks -c core.fsmonitor=false status --porcelain=v1 -z --no-renames --untracked-files=all 2>/dev/null; " +
  `printf "${IGNORED_MARK}\\0"; ` +
  "git --no-optional-locks ls-files --others --ignored --exclude-standard --directory -z 2>/dev/null; " +
  `printf "${DONE_MARK}\\0"`;

const FIND_FILES =
  `find . -maxdepth 6 \\( ${SKIP_FIND} \\) -prune -o -type f -print0 2>/dev/null | ` +
  `LC_ALL=C tr "\\n\\0" "\\0\\n" | head -n ${FOUND} | LC_ALL=C tr "\\n\\0" "\\0\\n"`;

export const ALL_FILES =
  'top=$(git rev-parse --show-toplevel 2>/dev/null); if [ -n "$top" ]; then cd "$top" || exit 1; printf "%s\\0" "$top"; ' +
  "git --no-optional-locks ls-files --cached --others --exclude-standard -z; " +
  `else printf "%s\\0" "$(pwd)"; ${FIND_FILES}; fi`;

const CUT = `head -n ${MATCHES} | head -c ${SEARCH_BYTES}`;

export const SEARCH =
  'top=$(git rev-parse --show-toplevel 2>/dev/null); if [ -n "$top" ]; then cd "$top" || exit 1; printf "%s\\0" "$top"; ' +
  `git --no-optional-locks -c core.fsmonitor=false grep -n -I -i -F -z --untracked -m ${PER_FILE} -e "$1" 2>/dev/null | ${CUT}; ` +
  `else printf "%s\\0" "$(pwd)"; ${FIND_FILES} | xargs -0 grep -H -n -I -i -F --null -m ${PER_FILE} -e "$1" -- 2>/dev/null | ${CUT}; fi; :`;

export const CHANGE_KEY = "files.change";

const TAKEN_CHECK = 'if [ -e "$1" ] || [ -L "$1" ]; then printf taken; exit 0; fi; ';

export const MAKE_FOLDER = `${TAKEN_CHECK}mkdir -p "$1" && printf ok`;

export const MAKE_ROOM = `${TAKEN_CHECK}mkdir -p "$(dirname "$1")" && printf ok`;

export const MOVE = 'if { [ -e "$2" ] || [ -L "$2" ]; } && ! [ "$1" -ef "$2" ]; then printf taken; exit 0; fi; mv "$1" "$2" && printf ok';

export const DUPLICATE =
  'n=1; while :; do if [ "$n" -eq 1 ]; then t="$2/$3 copy$4"; else t="$2/$3 copy $n$4"; fi; ' +
  '{ [ -e "$t" ] || [ -L "$t" ]; } || break; n=$((n + 1)); done; cp -R "$1" "$t" && printf "ok\\0%s" "$t"';

export const TRASH =
  "if [ -x /usr/bin/trash ]; then /usr/bin/trash -s \"$1\" >/dev/null 2>&1; " +
  "else osascript -e 'on run argv' -e 'tell application \"Finder\" to delete (POSIX file (item 1 of argv))' -e 'end run' \"$1\" >/dev/null 2>&1; fi; " +
  'if [ -e "$1" ] || [ -L "$1" ]; then printf failed; else printf ok; fi';

const skipped = (names) => `$skip=@(${names.map((name) => (name.endsWith("\r") ? `(${psq(name.slice(0, -1))}+[char]13)` : psq(name))).join(",")});`;
const SKIP_LISTED = skipped([".git", ...SYSTEM_NAMES, ...SYSTEM_ANY_CASE]);
const SKIP_FOUND = skipped([".git", "node_modules", ...SYSTEM_NAMES, ...SYSTEM_ANY_CASE]);
const IS_SKIPPED = `$skip -contains $f.Name -or $f.Name.StartsWith('${SYSTEM_PREFIX}')`;
const write = (value) => `[Console]::Out.Write(${value})`;

const TO_TOP_PS = "$top=git rev-parse --show-toplevel 2>$null;if($top){Set-Location -LiteralPath $top};";

const FIND_FILES_PS =
  `$base=(Get-Location).ProviderPath;$found=New-Object System.Collections.Generic.List[string];${SKIP_FOUND}` +
  "function Walk($folder,$inside,$depth){" +
  "foreach($f in Get-ChildItem -LiteralPath $folder -Force -ErrorAction SilentlyContinue){" +
  `if($found.Count -ge ${FOUND}){return};` +
  `if(${IS_SKIPPED}){continue};` +
  "if(-not $f.PSIsContainer){$found.Add($inside+$f.Name)}" +
  `elseif($depth -lt 6 -and -not(${IS_LINK_PS})){Walk $f.FullName ($inside+$f.Name+'/') ($depth+1)}` +
  "}};Walk $base '' 1;";

export const LIST_PS = (folder) =>
  `try{$items=@(Get-ChildItem -LiteralPath ${psq(folder)} -Force -ErrorAction Stop)}catch{exit 1};` +
  `$o=New-Object System.Text.StringBuilder;${SKIP_LISTED}` +
  `foreach($f in $items){if(${IS_SKIPPED}){continue};` +
  "[void]$o.Append($(if($f.PSIsContainer){'d'}else{'f'})).Append([char]0).Append($f.Name).Append([char]0)};" +
  `${write(`$o.ToString()+'${DONE_MARK}'+[char]0`)};exit 0`;

export const GIT_STATE_PS =
  `${TO_TOP_PS}if(-not $top){exit 0};` +
  "$state=git --no-optional-locks -c core.fsmonitor=false status --porcelain=v1 -z --no-renames --untracked-files=all 2>$null;" +
  "$ignored=git --no-optional-locks ls-files --others --ignored --exclude-standard --directory -z 2>$null;" +
  `${write(`$top+[char]0+$state+'${IGNORED_MARK}'+[char]0+$ignored+'${DONE_MARK}'+[char]0`)};exit 0`;

export const ALL_FILES_PS =
  `${TO_TOP_PS}if($top){$listed=git --no-optional-locks ls-files --cached --others --exclude-standard -z;${write("$top+[char]0+$listed")};exit 0};` +
  `${FIND_FILES_PS}${write("$base+[char]0+($found -join [char]0)+[char]0")};exit 0`;

const HAS_NUL_PS =
  "function HasNul($file){$s=[IO.File]::OpenRead($file);" +
  "try{$b=New-Object byte[] 8192;$n=$s.Read($b,0,8192);return ($n -gt 0 -and [Array]::IndexOf($b,[byte]0,0,$n) -ge 0)}finally{$s.Dispose()}};";

export const SEARCH_PS = (query) =>
  `$q=${psq(query)};${TO_TOP_PS}` +
  "if($top){$base=$top;" +
  `$lines=@($q | git --no-optional-locks -c core.fsmonitor=false grep -n -I -i -F -z --untracked -m ${PER_FILE} -f - 2>$null | Select-Object -First ${MATCHES})` +
  `}else{${FIND_FILES_PS}${HAS_NUL_PS}` +
  "$lines=New-Object System.Collections.Generic.List[string];" +
  `foreach($name in $found){if($lines.Count -ge ${MATCHES}){break};` +
  "try{$file=[IO.Path]::Combine($base,$name);if(HasNul $file){continue};$at=0;$hits=0;" +
  "foreach($line in [IO.File]::ReadLines($file)){$at++;" +
  "if($line.IndexOf($q,[StringComparison]::OrdinalIgnoreCase) -lt 0){continue};" +
  `$lines.Add($name+[char]0+$at+':'+$line);$hits++;if($hits -ge ${PER_FILE} -or $lines.Count -ge ${MATCHES}){break}}` +
  "}catch{}}};" +
  `$text=$lines -join [char]10;if($text.Length -gt ${SEARCH_BYTES}){$text=$text.Substring(0,${SEARCH_BYTES})};` +
  `${write("$base+[char]0+$text")};exit 0`;

const TAKEN_PS = (path) => `if(Test-Path -LiteralPath ${psq(path)}){${write("'taken'")};exit 0};`;
const TRY_PS = (work) => `try{${work}}catch{exit 1};${write("'ok'")};exit 0`;

export const MAKE_FOLDER_PS = (path) => TAKEN_PS(path) + TRY_PS(`[void][IO.Directory]::CreateDirectory(${psq(path)})`);

export const MAKE_ROOM_PS = (path) => TAKEN_PS(path) + TRY_PS(`[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName(${psq(path)}))`);

export const MOVE_PS = (from, to) =>
  `$a=${psq(from)};$b=${psq(to)};$same=$a -eq $b;if(-not $same){${TAKEN_PS(to)}};` +
  TRY_PS(
    "if(-not [IO.Directory]::Exists($a)){[IO.File]::Move($a,$b)}elseif(-not $same){[IO.Directory]::Move($a,$b)}else{" +
      "$between=$a+'.'+[guid]::NewGuid().ToString('N');[IO.Directory]::Move($a,$between);" +
      "try{[IO.Directory]::Move($between,$b)}catch{[IO.Directory]::Move($between,$a);throw}}",
  );

export const DUPLICATE_PS = (path, dir, stem, extension) =>
  `$stem=${psq(`${dir.replace(/[\\/]+$/, "")}/${stem} copy`)};$ext=${psq(extension)};$t=$stem+$ext;$n=2;` +
  "while(Test-Path -LiteralPath $t){$t=$stem+' '+$n+$ext;$n++};" +
  `try{Copy-Item -LiteralPath ${psq(path)} -Destination $t -Recurse -Force -ErrorAction Stop}catch{exit 1};` +
  `${write("'ok'+[char]0+$t")};exit 0`;

export const TRASH_PS = (path) =>
  `$p=${psq(path)};` +
  "try{Add-Type -AssemblyName Microsoft.VisualBasic;" +
  "if([IO.Directory]::Exists($p)){[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p,'OnlyErrorDialogs','SendToRecycleBin')}" +
  "else{[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p,'OnlyErrorDialogs','SendToRecycleBin')}}catch{};" +
  `if(Test-Path -LiteralPath $p){${write("'failed'")}}else{${write("'ok'")}};exit 0`;

export const OPEN_PS = (path) => `Invoke-Item -LiteralPath ${psq(path)}`;

export const OPEN_IN_PS = (argv, path) => `& ${[...argv, path].map(psq).join(" ")}`;

export const REVEAL_PS = (path) => `Start-Process explorer.exe -ArgumentList ('/select,"'+${psq(nativePath(path))}+'"')`;

export function changeResult(result) {
  if (!result || result.code !== 0) return { error: true };
  const [mark, path] = String(result.stdout ?? "").split("\0");
  if (mark === "ok") return { ok: true, path: path || null };
  if (mark === "taken") return { taken: true };
  return { error: true };
}

export function nameProblem(name, { nested = false, windows = false } = {}) {
  const text = String(name ?? "").trim();
  if (!text) return "Type a name";
  if (!nested && text.includes("/")) return 'A name can\'t hold "/"';
  if (windows && /[<>:"|?*]/.test(text)) return 'A name can\'t hold < > : " | ? *';
  const parts = text.replace(/\/+$/, "").split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) return 'Use names apart from "." and "..", split by "/"';
  return null;
}

export function cleanName(name) {
  return String(name ?? "").trim().replace(/\/+$/, "");
}

export function stemRange(name, dir) {
  const dot = dir ? -1 : name.lastIndexOf(".");
  return { start: 0, end: dot > 0 ? dot : name.length };
}

export function copyParts(name, dir) {
  const dot = dir ? -1 : name.lastIndexOf(".");
  return dot > 0 ? { stem: name.slice(0, dot), extension: name.slice(dot) } : { stem: name, extension: "" };
}

export function relativeTo(root, path) {
  if (!root || path == null) return null;
  if (path === root) return "";
  return path.startsWith(`${root.replace(/\/+$/, "")}/`) ? path.slice(root.replace(/\/+$/, "").length + 1) : null;
}

export function movedPath(path, from, to) {
  if (path === from) return to;
  if (from !== "" && path.startsWith(`${from}/`)) return to == null ? null : `${to}${path.slice(from.length)}`;
  return path;
}

export function canDrop(from, folder) {
  if (from == null || folder == null || from === "" || from === folder) return false;
  if (folder.startsWith(`${from}/`)) return false;
  return folderOf(from) !== folder;
}

export function join(root, relative) {
  return relative ? `${root.replace(/\/+$/, "")}/${relative}` : root;
}

const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

export function parseListing(stdout) {
  const fields = String(stdout ?? "").split("\0");
  for (let index = 0; index < fields.length; index += 2) {
    if (fields[index] === DONE_MARK) return parseEntries(fields.slice(0, index).join("\0"));
  }
  return null;
}

export const finished = (stdout) => String(stdout ?? "").endsWith(`${DONE_MARK}\0`);

export function nextPoll(done, took) {
  const wait = took * 5;
  return wait <= REFRESH_MS ? 0 : done + Math.min(POLL_MAX, wait);
}

export const placeKey = (machine, path) => JSON.stringify([machine ?? null, path]);

export function parseEntries(stdout) {
  const fields = String(stdout ?? "").split("\0");
  const entries = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    if (fields[index + 1]) entries.push({ name: fields[index + 1], dir: fields[index] === "d" });
  }
  return entries.sort((a, b) => Number(b.dir) - Number(a.dir) || byName(a.name, b.name));
}

function kindOfStatus(xy) {
  if (xy === "??") return "added";
  if (xy.includes("U") || xy === "AA" || xy === "DD") return "conflict";
  if (xy.includes("D")) return "deleted";
  if (xy.includes("A")) return "added";
  return "modified";
}

export function parseGitState(stdout) {
  const fields = String(stdout ?? "").split("\0");
  const top = fields[0] || null;
  const marks = new Map();
  const ignored = new Set();
  let inIgnored = false;
  for (const field of fields.slice(1)) {
    if (!field) continue;
    if (field === DONE_MARK) break;
    if (field === IGNORED_MARK) {
      inIgnored = true;
      continue;
    }
    if (inIgnored) ignored.add(field.replace(/\/+$/, ""));
    else if (field.length > 3 && !inSystemFile(field.slice(3))) marks.set(field.slice(3), kindOfStatus(field.slice(0, 2)));
  }
  return { top, marks, ignored, folders: rollUp(marks) };
}

export function rollUp(marks) {
  const folders = new Map();
  for (const [path, kind] of marks) {
    let folder = folderOf(path);
    while (folder && folder !== "/") {
      const current = folders.get(folder);
      if (!current || SEVERITY[kind] > SEVERITY[current]) folders.set(folder, kind);
      folder = folderOf(folder);
    }
  }
  return folders;
}

export function statusOf(relative, dir, git) {
  if (!git) return null;
  return (dir ? git.folders.get(relative) : git.marks.get(relative)) ?? null;
}

export function letterOf(kind) {
  return LETTER[kind] ?? "";
}

export function isIgnored(relative, git) {
  if (!git || git.ignored.size === 0) return false;
  let path = relative;
  while (path) {
    if (git.ignored.has(path)) return true;
    path = folderOf(path);
  }
  return false;
}

export function kindOfFile(name) {
  if (MARKDOWN_FILE.test(name)) return "markdown";
  if (CANVAS_FILE.test(name)) return "canvas";
  if (IMAGE.test(name)) return "image";
  if (DOCUMENT.test(name)) return "document";
  return "text";
}

export function languageOf(name) {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return "text";
  const extension = name.slice(dot + 1).toLowerCase();
  return LANGUAGES[extension] ?? extension;
}

export function previewText(text) {
  if (text.includes("\0")) return null;
  return text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}\n… (file truncated)` : text;
}

export function treeRows(entries, open) {
  const rows = [];
  let limited = false;
  const walk = (folder, depth) => {
    for (const entry of entries.get(folder) ?? []) {
      if (rows.length >= TOTAL) {
        limited = true;
        return;
      }
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      const isOpen = entry.dir && open.has(path);
      rows.push({ path, name: entry.name, dir: entry.dir, depth, open: isOpen });
      if (isOpen) walk(path, depth + 1);
    }
  };
  walk("", 0);
  return { rows, limited };
}

export function changedRows(git) {
  if (!git) return [];
  const children = new Map();
  const add = (folder, entry) => {
    const list = children.get(folder) ?? [];
    if (!list.some((item) => item.name === entry.name)) list.push(entry);
    children.set(folder, list);
  };
  for (const path of git.marks.keys()) {
    add(folderOf(path), { name: nameOf(path), dir: false });
    let folder = folderOf(path);
    while (folder && folder !== "/") {
      add(folderOf(folder), { name: nameOf(folder), dir: true });
      folder = folderOf(folder);
    }
  }
  for (const list of children.values()) list.sort((a, b) => Number(b.dir) - Number(a.dir) || byName(a.name, b.name));
  return treeRows(children, new Set(git.folders.keys())).rows;
}

export function parseAllFiles(stdout) {
  const [root, ...rest] = String(stdout ?? "").split("\0");
  return { root: root || null, files: rest.map((path) => path.replace(/^\.\//, "")).filter((path) => path && !inSystemFile(path)) };
}

export function matches(files, query, limit = MATCHES) {
  const words = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const ranked = [];
  for (const path of files) {
    const lower = path.toLowerCase();
    if (!words.every((word) => lower.includes(word))) continue;
    const name = nameOf(lower);
    const first = words[0];
    const rank = name.startsWith(first) ? 0 : name.includes(first) ? 1 : 2;
    ranked.push({ path, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank || a.path.length - b.path.length || byName(a.path, b.path));
  return ranked.slice(0, limit).map(({ path }) => path);
}

export function parseSearch(stdout) {
  const text = String(stdout ?? "");
  const cut = text.indexOf("\0");
  if (cut === -1) return { root: null, lines: [] };
  const lines = [];
  for (const record of text.slice(cut + 1).split("\n")) {
    const at = record.indexOf("\0");
    if (at <= 0) continue;
    const path = record.slice(0, at).replace(/^\.\//, "");
    const found = /^(\d+)[\0:]([^]*)$/.exec(record.slice(at + 1));
    if (!found || inSystemFile(path)) continue;
    lines.push({ path, line: Number(found[1]), text: found[2].replace(/\r$/, "") });
  }
  return { root: text.slice(0, cut) || null, lines };
}

export function hitRows(lines) {
  const files = new Map();
  for (const hit of lines) files.set(hit.path, [...(files.get(hit.path) ?? []), hit]);
  let index = 0;
  return [...files].flatMap(([path, hits]) => [{ kind: "file", path, count: hits.length }, ...hits.map((hit) => ({ ...hit, kind: "line", index: index++ }))]);
}

export function snippet(text, query) {
  const line = String(text ?? "").replace(/\t/g, "  ");
  const lead = line.length - line.trimStart().length;
  const word = String(query ?? "").trim();
  const at = word ? line.toLowerCase().indexOf(word.toLowerCase(), lead) : -1;
  if (at === -1) return { before: line.slice(lead, lead + AFTER_MATCH), match: "", after: "" };
  const from = Math.max(lead, at - BEFORE_MATCH);
  const end = at + word.length;
  return { before: `${from > lead ? "…" : ""}${line.slice(from, at)}`, match: line.slice(at, end), after: line.slice(end, end + AFTER_MATCH) };
}

export function lineRange(text, line) {
  const value = String(text ?? "");
  let start = 0;
  for (let at = 1; at < line; at += 1) {
    const next = value.indexOf("\n", start);
    if (next === -1) return { start: value.length, end: value.length };
    start = next + 1;
  }
  const end = value.indexOf("\n", start);
  return { start, end: end === -1 ? value.length : end };
}

export function clampEntries(entries, used) {
  const room = Math.max(0, Math.min(PER_FOLDER, TOTAL - used));
  return { kept: entries.slice(0, room), limited: entries.length > room };
}

export function menuItems({ dir, markdown, canvas = false, editor, root = false, remote = false, windows = false }) {
  const items = [];
  if (remote) {
    if (markdown) items.push({ id: "open", label: "Open beside", icon: "file-text" });
    if (dir) items.push({ id: "terminal", label: "New terminal here", icon: "terminal" });
    items.push({ id: "copy", label: "Copy path", icon: "copy" });
    if (!root) items.push({ id: "copy-relative", label: "Copy relative path", icon: "copy" });
    return items;
  }
  if (markdown) items.push({ id: "open", label: "Open beside", icon: "file-text" });
  if (canvas) items.push({ id: "canvas", label: "Open in Canvas", icon: "shapes" });
  items.push({ id: "editor", label: editor ? `Open in ${editor}` : "Open with default app", icon: "external-link" });
  if (dir) items.push({ id: "terminal", label: "New terminal here", icon: "terminal" });
  items.push({ id: "reveal", label: windows ? "Reveal in Explorer" : "Reveal in Finder", icon: "folder-open" });
  items.push({ id: "copy", label: "Copy path", icon: "copy" });
  if (!root) items.push({ id: "copy-relative", label: "Copy relative path", icon: "copy" });
  items.push({ id: "new-file", label: "New file…", icon: "file-plus" });
  items.push({ id: "new-folder", label: "New folder…", icon: "folder-plus" });
  if (root) return items;
  items.push({ id: "rename", label: "Rename…", icon: "file-pen" });
  items.push({ id: "duplicate", label: "Duplicate", icon: "copy-plus" });
  items.push({ id: "trash", label: "Move to Trash", icon: "trash-2", danger: true });
  return items;
}

export const TRASH_ARMED = "Click again to move to Trash";
