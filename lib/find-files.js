import { byName } from "./paths.js";

export const MATCHES = 200;
const FOUND = 20000;
const WORD_START = 8;
const IN_A_ROW = 5;
const IN_NAME = 12;
const SPREAD_MAX = 4;
const LONGEST = 100000;
const SORTED_BY_NAME = 300;

export const SYSTEM_NAMES = [".DS_Store", ".Spotlight-V100", ".Trashes", ".fseventsd", ".TemporaryItems", ".DocumentRevisions-V100", ".apdisk", ".localized", "Icon\r"];
export const SYSTEM_PREFIX = "._";
export const SYSTEM_ANY_CASE = ["thumbs.db", "desktop.ini"];

export const anyCase = (name) => name.replace(/[a-z]/g, (letter) => `[${letter}${letter.toUpperCase()}]`);
const SKIP_FIND = [".git", "node_modules", ...SYSTEM_NAMES.map((name) => `"${name}"`), `"${SYSTEM_PREFIX}*"`]
  .map((name) => `-name ${name}`)
  .concat(SYSTEM_ANY_CASE.map((name) => `-iname "${name}"`))
  .join(" -o ");

export function isSystemFile(name) {
  return SYSTEM_NAMES.includes(name) || name.startsWith(SYSTEM_PREFIX) || SYSTEM_ANY_CASE.includes(name.toLowerCase());
}

export const inSystemFile = (path) => path.split("/").some(isSystemFile);

export const FIND_FILES =
  `find . -maxdepth 6 \\( ${SKIP_FIND} \\) -prune -o -type f -print0 2>/dev/null | ` +
  `LC_ALL=C tr "\\n\\0" "\\0\\n" | head -n ${FOUND} | LC_ALL=C tr "\\n\\0" "\\0\\n"`;

export const ALL_FILES =
  'top=$(git rev-parse --show-toplevel 2>/dev/null); if [ -n "$top" ]; then cd "$top" || exit 1; printf "%s\\0" "$top"; ' +
  "git --no-optional-locks ls-files --cached --others --exclude-standard -z; " +
  `else printf "%s\\0" "$(pwd)"; ${FIND_FILES}; fi`;

export function parseAllFiles(stdout) {
  const [root, ...rest] = String(stdout ?? "").split("\0");
  return { root: root || null, files: rest.map((path) => path.replace(/^\.\//, "")).filter((path) => path && !inSystemFile(path)) };
}

export const placeKey = (machine, path) => JSON.stringify([machine ?? null, path]);

export function locate(now, list, active) {
  if (now && now.pane === null && now.terminal) {
    const cut = now.terminal.indexOf("/");
    return { cwd: now.cwd ?? null, machine: cut > 0 ? now.terminal.slice(0, cut) : null, pane: null };
  }
  let pane = now?.pane ? list.find((candidate) => candidate.pane === now.pane) : null;
  if (!pane?.cwd) pane = list.find((candidate) => candidate.tab === now?.tab && candidate.cwd) ?? pane;
  return { cwd: pane?.cwd ?? now?.cwd ?? active?.folder ?? null, machine: active?.machine ?? null, pane: pane?.pane ?? null };
}

export function readTarget(query) {
  const [, text, line, column] = /^(.*?)(?::(\d+))?(?::(\d+))?:?$/s.exec(String(query ?? "").trim());
  const at = Number(line) || null;
  return { text, line: at, column: at && (Number(column) || null) };
}

const isStart = (text, at) => at === 0 || !/[a-z0-9]/.test(text[at - 1]);

function startOf(text, letter, from) {
  let at = text.indexOf(letter, from);
  while (at !== -1 && !isStart(text, at)) at = text.indexOf(letter, at + 1);
  return at;
}

function lettersIn(text, word, from, byStarts) {
  const first = startOf(text, word[0], from);
  if (first === -1) return null;
  let score = WORD_START;
  let at = first;
  for (const letter of word.slice(1)) {
    let next = text.indexOf(letter, at + 1);
    if (next === -1) return null;
    if (next === at + 1) score += IN_A_ROW;
    else {
      const start = byStarts ? startOf(text, letter, next) : -1;
      if (start !== -1) next = start;
      if (isStart(text, next)) score += WORD_START;
    }
    at = next;
  }
  const spread = at - first + 1 - word.length;
  return spread > word.length * SPREAD_MAX ? null : score - spread;
}

const lettersOf = (text, word, from) => lettersIn(text, word, from, true) ?? lettersIn(text, word, from, false);

function closeness(lower, words) {
  const nameAt = lower.lastIndexOf("/") + 1;
  let total = 0;
  for (const word of words) {
    const inName = lettersOf(lower, word, nameAt);
    const score = inName === null ? lettersOf(lower, word, 0) : inName + IN_NAME;
    if (score === null) return null;
    total += score;
  }
  return total;
}

const literal = (letter) => (/[\p{L}\p{N}]/u.test(letter) ? letter : `\\${letter}`);

function inOrder(word) {
  const [first, ...others] = [...word].map(literal);
  return new RegExp(`(?:^|[^a-z0-9])${first}${others.map((letter) => `[^${letter}]*${letter}`).join("")}`);
}

function closest(groups, limit) {
  const found = [];
  for (const key of [...groups.keys()].sort((a, b) => a - b)) {
    const group = groups.get(key);
    found.push(...(group.length > SORTED_BY_NAME ? group.sort() : group.sort(byName)).slice(0, limit - found.length));
    if (found.length >= limit) break;
  }
  return found;
}

function addTo(groups, key, path) {
  const group = groups.get(key);
  if (group) group.push(path);
  else groups.set(key, [path]);
}

const wordsOf = (query) => String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
const holds = (lower, words) => words.every((word) => lower.includes(word));

export function holding(files, query) {
  const words = wordsOf(query);
  return files.filter((path) => holds(path.toLowerCase(), words));
}

export function matches(files, query, limit = MATCHES) {
  const words = wordsOf(query);
  if (words.length === 0) return [];
  const [first] = words;
  const held = new Map();
  const rest = [];
  for (const path of files) {
    const lower = path.toLowerCase();
    if (!holds(lower, words)) {
      rest.push(path);
      continue;
    }
    const nameAt = lower.lastIndexOf("/") + 1;
    const at = lower.indexOf(first, nameAt);
    const rank = at === -1 ? 2 : at === nameAt ? 0 : 1;
    addTo(held, rank * LONGEST + path.length, path);
  }
  const found = closest(held, limit);
  if (found.length >= limit) return found;
  const close = new Map();
  const orders = words.map(inOrder);
  for (const path of rest) {
    const lower = path.toLowerCase();
    if (!orders.every((order) => order.test(lower))) continue;
    const score = closeness(lower, words);
    if (score !== null) addTo(close, path.length - score * LONGEST, path);
  }
  return [...found, ...closest(close, limit - found.length)];
}
