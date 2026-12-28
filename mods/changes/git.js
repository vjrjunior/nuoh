import { MAX_BYTES, MAX_LINES } from "./diff.js";
import { parseRepoState, REPO_STATE } from "../../lib/repo-base.js";

export const COMMIT_MS = 600000;
export const MOST_FILES = 1000;

const READ = 'g() { git --no-optional-locks --literal-pathspecs -c core.fsmonitor=false -c diff.autoRefreshIndex=false "$@"; }; ';
const DIFF = "diff --no-ext-diff --no-textconv --no-color --no-renames --src-prefix=a/ --dst-prefix=b/ --inter-hunk-context=0 -U3";
const LIST = "diff --no-ext-diff --no-renames --no-abbrev --raw --numstat -z";
const PART = "\u0001";
const part = (name) => `printf '\\001${name}\\001'; `;

export const STATE = `${READ}${part("status")}g status --porcelain=v1 -z --no-renames --untracked-files=all || exit 1; if [ -n "$1" ]; then ${part("branch")}g ${LIST} "$1" || exit 1; else ${part("staged")}g ${LIST} --cached || exit 1; ${part("work")}g ${LIST} || exit 1; fi; ${part("end")}`;
export const HASHES = 'for f in "$@"; do if [ -L "$f" ] || [ ! -f "$f" ]; then echo -; else git hash-object -- "$f" 2>/dev/null || echo -; fi; done';
const HASH = 'if [ -f "$2" ] && [ ! -L "$2" ]; then git hash-object -- "$2" 2>/dev/null || echo -; else echo -; fi; ';
const CUT = `head -n ${MAX_LINES + 100} | head -c ${MAX_BYTES}`;
export const FILE_DIFF = `${READ}${HASH}case "$1" in staged) g ${DIFF} --cached -- "$2";; work) g ${DIFF} -- "$2";; fresh) g ${DIFF} --no-index -- /dev/null "$2";; *) g ${DIFF} "$3" -- "$2";; esac | ${CUT}`;
export const STAGE_HUNK = 'printf "%s" "$1" | git -c apply.whitespace=nowarn apply --cached -';
export const UNSTAGE_HUNK = 'printf "%s" "$1" | git -c apply.whitespace=nowarn apply --cached --reverse -';

const ZERO = /^0+$/;

function parseList(text) {
  const files = new Map();
  const fields = text.split("\0");
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    if (field.startsWith(":")) {
      const [oldMode, newMode, before, after, letter] = field.slice(1).split(" ");
      const path = fields[++i];
      if (path && !files.has(path)) files.set(path, { before: ZERO.test(before) ? "new" : `${oldMode}:${before}`, after: ZERO.test(after) ? null : `${newMode}:${after}`, mode: newMode, letter: letter[0], add: null, del: null, binary: false });
      continue;
    }
    const [add, del, ...rest] = field.split("\t");
    const file = rest.length ? files.get(rest.join("\t")) : null;
    if (file) Object.assign(file, { add: Number(add) || 0, del: Number(del) || 0, binary: add === "-" });
  }
  return files;
}

export function parseState(stdout) {
  const fields = stdout.split(PART);
  const parts = {};
  for (let i = 1; i + 1 < fields.length; i += 2) parts[fields[i]] = fields[i + 1];
  if (parts.end == null) return null;
  const fresh = [];
  const conflicts = new Set();
  for (const entry of parts.status.split("\0")) {
    if (!entry) continue;
    const mark = entry.slice(0, 2);
    const path = entry.slice(3);
    if (mark === "??") fresh.push(path);
    else if (mark.includes("U") || mark === "AA" || mark === "DD") conflicts.add(path);
  }
  const from = (group) =>
    [...parseList(parts[group] ?? "")].filter(([path, file]) => file.add !== null || conflicts.has(path)).map(([path, file]) => ({
      group,
      path,
      letter: conflicts.has(path) ? "U" : file.letter === "T" ? "M" : file.letter,
      add: file.add ?? 0,
      del: file.del ?? 0,
      binary: file.binary,
      conflict: conflicts.has(path),
      fresh: false,
      before: file.before,
      mode: file.mode,
      after: file.letter === "D" ? "gone" : file.after,
    }));
  const late = (group) => fresh.map((path) => ({ group, path, letter: "A", add: 0, del: 0, binary: false, conflict: false, fresh: true, before: "new", mode: "100644", after: null }));
  const inOrder = (files) => files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (parts.branch != null) return inOrder([...from("branch"), ...late("branch")]);
  const staged = from("staged").filter((file) => !file.conflict);
  return [...inOrder(staged), ...inOrder([...from("work"), ...late("work")])];
}

export const signatureOf = (file, hash) => {
  const after = file.after ?? (hash && hash !== "-" ? `${file.mode}:${hash}` : null);
  return after ? `${file.before} ${after}` : null;
};

const failure = (result) => (result.stderr || result.stdout || "git failed").trim().split("\n").filter(Boolean).at(-1) ?? "git failed";

export function repository(io) {
  const sh = (script, args = [], options) => io.exec("sh", ["-c", script, "sh", ...args], options);
  const git = async (args, options) => {
    const result = await io.exec("git", ["--literal-pathspecs", ...args], options);
    if (result.code !== 0) throw new Error(failure(result));
    return result.stdout;
  };
  return {
    async base() {
      const result = await sh(REPO_STATE);
      return result.code === 0 ? parseRepoState(result.stdout) : null;
    },
    async files(mergeBase) {
      const result = await sh(STATE, [mergeBase ?? ""]);
      const files = result.code === 0 ? parseState(result.stdout) : null;
      if (!files) throw new Error(failure(result));
      return { files: files.slice(0, MOST_FILES), limited: files.length > MOST_FILES };
    },
    async hashes(paths) {
      if (!paths.length) return {};
      const result = await sh(HASHES, paths);
      const lines = result.stdout.split("\n");
      return Object.fromEntries(paths.map((path, at) => [path, lines[at] || "-"]));
    },
    async diff(file, mergeBase) {
      const result = await sh(FILE_DIFF, [file.fresh ? "fresh" : file.group, file.path, mergeBase ?? ""]);
      const cut = result.stdout.indexOf("\n");
      if (cut < 0) throw new Error(failure(result));
      return { hash: result.stdout.slice(0, cut), text: result.stdout.slice(cut + 1) };
    },
    async lines(file) {
      const text = file.group === "staged" ? await git(["show", `:${file.path}`]) : await io.read(file.path);
      return text.replace(/\r?\n$/, "").split(/\r?\n/);
    },
    async now(path) {
      const text = await io.read(path).catch(() => null);
      return text == null ? null : text.replace(/\n$/, "").split("\n").map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
    },
    async top(folder) {
      const result = await io.exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder }).catch(() => null);
      return result?.code === 0 ? result.stdout.trim() : null;
    },
    stage: (paths) => git(["add", "-A", "--", ...paths]),
    unstage: (paths) => git(["reset", "-q", "--", ...paths]),
    async hunk(text, staged) {
      const result = await sh(staged ? UNSTAGE_HUNK : STAGE_HUNK, [text]);
      return result.code === 0;
    },
    async commit(message, stagedOnly) {
      if (!stagedOnly) await git(["add", "-A"]);
      await git(["commit", "-m", message], { timeout: COMMIT_MS });
    },
  };
}
