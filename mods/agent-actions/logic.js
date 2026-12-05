import { LOADS_CODE, OPTIONS, SESSION, configPrefix, keepOptions, quote, resumeCommand, shellInFront, varPrefix, withConfig } from "../../lib/claude.js";
import { readEnv, varFolder, withVar } from "../../lib/environ.js";
import { nameOf, shortFolder } from "../../lib/paths.js";

export const ALLOWED = { ...OPTIONS, ...LOADS_CODE };
export const SEND_FIRST = "Send it a message first";
export const NO_PROMPTS = "No permission prompts, like this one";
export const UNTYPABLE = { folder: "Its folder can't be typed in a shell", config: "Its config folder can't be typed in a shell", codex: "Its Codex home can't be typed in a shell" };
export const DESCRIPTION = 40;

export const NOTES = {
  loading: "Reading the session…",
  gone: "Claude isn't running in this terminal anymore.",
  remote: "Claude on another machine isn't supported yet.",
  session: "Couldn't find this Claude's session file.",
};

export function clip(text, size = DESCRIPTION) {
  const value = String(text ?? "");
  return value.length > size ? `${value.slice(0, size - 1)}…` : value;
}

export function folderTail(folder, size = DESCRIPTION) {
  const value = String(folder ?? "");
  if (value.length <= size) return value;
  const parts = value.split("/");
  let kept = parts.at(-1);
  for (let index = parts.length - 2; index >= 0 && `…/${parts[index]}/${kept}`.length <= size; index--) kept = `${parts[index]}/${kept}`;
  return `…/${kept}`;
}

export const keepArgs = (argv, cwd) => keepOptions(argv ?? [], ALLOWED, cwd);

export function withoutName(args) {
  const out = [];
  for (let index = 0; index < args.length; index++) {
    if (args[index] === "--name") {
      index += 1;
      continue;
    }
    if (args[index].startsWith("--name=")) continue;
    out.push(args[index]);
  }
  return out;
}

export function skipsPrompts(args) {
  return args.some((arg, index) => arg === "--dangerously-skip-permissions" || arg === "--permission-mode=bypassPermissions" || (arg === "--permission-mode" && args[index + 1] === "bypassPermissions"));
}

export function forkArgv(found) {
  return withConfig(["claude", "--resume", found.session, "--fork-session", ...withoutName(found.args)], found.config);
}

export function sessionItems(found, home) {
  const sent = found.sent === true;
  const command = resumeCommand({ cwd: found.cwd, session: found.session, args: found.args, config: found.config });
  const shown = [`claude --resume ${found.session}`, ...found.args.map(quote)].join(" ");
  return [
    { id: "copy-id", icon: "copy", label: "Copy session ID", description: found.session, copy: found.session },
    sent && command
      ? { id: "copy-resume", icon: "terminal", label: "Copy resume command", description: clip(shown), copy: command }
      : { id: "copy-resume", icon: "terminal", label: "Copy resume command", description: sent ? (quote(found.cwd) !== null && configPrefix(found.config) === null ? UNTYPABLE.config : UNTYPABLE.folder) : SEND_FIRST, disabled: true },
    sent && SESSION.test(found.session)
      ? { id: "fork", icon: "git-fork", label: "Fork into new tab", description: skipsPrompts(found.args) ? NO_PROMPTS : `In ${folderTail(shortFolder(found.cwd, home), DESCRIPTION - 3)}`, fork: forkArgv(found) }
      : { id: "fork", icon: "git-fork", label: "Fork into new tab", description: SEND_FIRST, disabled: true },
  ];
}

export function nextEnabled(items, at, step) {
  const count = items.length;
  for (let moved = 1; moved <= count; moved++) {
    const index = (((at + step * moved) % count) + count) % count;
    if (!items[index].disabled) return index;
  }
  return at;
}

export function firstEnabled(items) {
  const index = items.findIndex((item) => !item.disabled);
  return index < 0 ? 0 : index;
}

export function spaceOf({ pane, labels }, panes, spaces) {
  const tab = panes.find((candidate) => candidate.pane === pane)?.tab;
  const space = tab ? spaces.find((candidate) => (candidate.tabs ?? []).some((one) => one.id === tab)) : null;
  return space?.id ?? labels?.["herdr.space"] ?? null;
}

export const REVIEW_NOTES = {
  loading: "Reading the branch…",
  repo: "Nothing to review: this tab isn't in a git repository.",
  agents: "Couldn't check the installed agents.",
  none: "No agent is installed.",
};
export const ALREADY = "Already in this tab";
const BASES = ["origin/main", "origin/master", "main", "master"];

export const REPO_STATE =
  'git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0; ' +
  'printf "branch %s\\n" "$(git rev-parse --abbrev-ref HEAD 2>/dev/null)"; ' +
  'printf "head %s\\n" "$(git rev-parse HEAD 2>/dev/null)"; ' +
  'printf "changes %s\\n" "$(git status --porcelain 2>/dev/null | wc -l | tr -d " ")"; ' +
  `for c in $(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null) ${BASES.join(" ")}; do ` +
  'git rev-parse --verify --quiet "$c^{commit}" >/dev/null || continue; ' +
  'printf "base %s %s\\n" "$c" "$(git merge-base "$c" HEAD 2>/dev/null)"; done';

export function parseRepoState(stdout) {
  const state = { branch: null, head: null, changes: 0, bases: [] };
  let seen = false;
  for (const line of String(stdout ?? "").split("\n")) {
    const [key, ...rest] = line.trim().split(" ");
    if (key === "branch") state.branch = rest[0] || null;
    else if (key === "head") state.head = rest[0] || null;
    else if (key === "changes") state.changes = Number(rest[0]) || 0;
    else if (key === "base" && rest[0] && !state.bases.some((base) => base.name === rest[0])) state.bases.push({ name: rest[0], mergeBase: rest[1] || null });
    else continue;
    seen = true;
  }
  return seen ? state : null;
}

export function chooseBase(state) {
  const ahead = state.bases.find((base) => base.mergeBase && base.mergeBase !== state.head);
  const base = ahead ?? state.bases[0] ?? null;
  return { base: base?.name ?? null, commits: Boolean(ahead) };
}

export function branchName(state) {
  if (state.branch && state.branch !== "HEAD") return state.branch;
  return state.head ? state.head.slice(0, 7) : "HEAD";
}

export function reviewOf(state) {
  if (!state) return { note: REVIEW_NOTES.repo };
  const { base, commits } = chooseBase(state);
  const branch = branchName(state);
  if (!base) return { note: "Nothing to review: no main or master to compare with." };
  if (!commits && state.changes === 0) return { note: `Nothing to review against ${base}` };
  return { branch, base };
}

export function reviewTask({ branch, base }) {
  return `Review the changes on ${branch} against ${base}: git diff ${base}...HEAD, plus the uncommitted changes in git status. Don't change any file. List the problems you find, most severe first, each with its file and line.`;
}

export function reviewRows(known, review, inTab) {
  return known
    .filter((agent) => agent.installed && Array.isArray(agent.run) && agent.run.length > 0)
    .map((agent) => ({ id: agent.key, label: agent.name, program: agent, description: inTab.has(agent.key) ? ALREADY : clip(`Review ${review.branch} against ${review.base}`), argv: agent.run }));
}

export function tabFolder(tab, panes, space) {
  const inTab = panes.filter((pane) => pane.tab === tab && pane.terminal && pane.cwd);
  return (inTab.find((pane) => pane.focused) ?? inTab[0])?.cwd ?? space?.folder ?? null;
}

export function programsIn(tab, panes) {
  return new Set(panes.filter((pane) => pane.tab === tab && pane.program?.key).map((pane) => pane.program.key));
}

export const CODEX_HOME = "CODEX_HOME";
export const CODEX_OPTIONS = {
  "-m": 1,
  "--model": 1,
  "-p": 1,
  "--profile": 1,
  "-s": 1,
  "--sandbox": 1,
  "-a": 1,
  "--ask-for-approval": 1,
  "-c": 1,
  "--config": 1,
  "--enable": 1,
  "--disable": 1,
  "--add-dir": 1,
  "--search": 0,
  "--oss": 0,
  "--local-provider": 1,
  "--approve-for-me": 0,
  "--dangerously-bypass-approvals-and-sandbox": 0,
  "--no-alt-screen": 0,
};
export const CODEX_NOTES = {
  loading: "Reading the session…",
  gone: "Codex isn't running in this terminal anymore.",
  remote: "Codex on another machine isn't supported yet.",
  empty: "This Codex has no session yet. Send it a message first.",
  unsure: "Couldn't tell which session this Codex is on.",
};
const ROLLOUT = /\/sessions\/(?:.*\/)?rollout-[^/]*\.jsonl$/;
const CANDIDATES = 20;

export function codexInFront(terminal) {
  const front = terminal?.foreground;
  if (!front || shellInFront(terminal)) return false;
  const [program, script] = front.argv ?? [];
  if (/^codex(?:-|$)/.test(nameOf(program ?? ""))) return true;
  if (/^codex(?:\.[cm]?js)?$/.test(nameOf(script ?? ""))) return true;
  return (terminal.app ?? terminal.status?.app) === "codex";
}

export function codexFolder(own, home) {
  return own ?? `${home}/.codex`;
}

export function codexHomeOf({ env, argv, home }) {
  return varFolder({ env, argv, name: CODEX_HOME, home, standard: codexFolder(null, home) });
}

export function treeFrom(text, root) {
  const children = new Map();
  for (const line of String(text ?? "").split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
    if (!match) continue;
    const [, pid, parent] = match.map(Number);
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(pid);
  }
  const seen = [root];
  for (let index = 0; index < seen.length; index++) for (const child of children.get(seen[index]) ?? []) if (!seen.includes(child)) seen.push(child);
  return seen;
}

export function openFiles(text) {
  const files = new Map();
  let pid = null;
  for (const line of String(text ?? "").split("\n")) {
    if (line.startsWith("p")) {
      pid = Number(line.slice(1));
      if (!files.has(pid)) files.set(pid, []);
    } else if (line.startsWith("n") && pid !== null) files.get(pid).push(line.slice(1));
  }
  return files;
}

export function parseMeta(line) {
  try {
    const data = JSON.parse(line);
    const payload = data?.type === "session_meta" ? data.payload : null;
    if (!payload || typeof payload.id !== "string") return null;
    const session = typeof payload.session_id === "string" ? payload.session_id : payload.id;
    if (!SESSION.test(session)) return null;
    const source = payload.source;
    return {
      session,
      cwd: typeof payload.cwd === "string" ? payload.cwd : null,
      main: session === payload.id,
      shown: source !== "exec" && (typeof source !== "object" || source === null) && payload.originator !== "codex_exec",
    };
  } catch {
    return null;
  }
}

export function etimeSeconds(text) {
  const match = /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/.exec(text ?? "");
  if (!match) return null;
  const [, days = "0", hours = "0", minutes, seconds] = match;
  return ((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds);
}

export function entryTime(line) {
  try {
    const time = Date.parse(JSON.parse(line)?.timestamp);
    return Number.isFinite(time) ? time : null;
  } catch {
    return null;
  }
}

async function metasOf(io, paths) {
  const metas = [];
  for (const path of paths) {
    const meta = parseMeta(await io.firstLine(path));
    if (meta) metas.push({ ...meta, path });
  }
  return metas;
}

function oneSession(metas) {
  const sessions = [...new Set(metas.map((meta) => meta.session))];
  if (sessions.length !== 1) return null;
  const main = metas.find((meta) => meta.main) ?? metas[0];
  return { session: sessions[0], cwd: main.cwd, path: main.path };
}

async function heldElsewhere(io, path, tree) {
  const holders = openFiles(await io.lsof(["-w", "-Fn", "--", path]));
  return [...holders.keys()].some((pid) => !tree.includes(pid));
}

export async function findCodexSession(io, { pid, folder, home, own, now }) {
  const tree = treeFrom(await io.processes(), pid);
  const listed = await io.lsof(["-w", "-Fn", "-p", tree.join(",")]);
  const open = openFiles(listed);
  const read = open.has(pid);
  const rollouts = [...new Set([...open.values()].flat().filter((path) => ROLLOUT.test(path)))];
  if (rollouts.length > 0) {
    const one = oneSession(await metasOf(io, rollouts));
    return one ? { session: one.session, cwd: one.cwd } : { note: CODEX_NOTES.unsure };
  }
  const age = etimeSeconds(await io.elapsed(pid));
  if (age === null) return { note: CODEX_NOTES.unsure };
  const started = now - (age + 1) * 1000;
  const recent = String((await io.recent(`${codexFolder(own, home)}/sessions`, Math.ceil(age / 60) + 1)) ?? "")
    .split("\n")
    .filter((path) => ROLLOUT.test(path))
    .sort()
    .reverse()
    .slice(0, CANDIDATES);
  const mine = [];
  for (const meta of folder ? await metasOf(io, recent) : []) {
    if (meta.main && meta.shown && meta.cwd === folder && (entryTime(await io.lastLine(meta.path)) ?? 0) >= started) mine.push(meta);
  }
  const one = oneSession(mine);
  if (!one) return { note: mine.length === 0 && read ? CODEX_NOTES.empty : CODEX_NOTES.unsure };
  if (read && (await heldElsewhere(io, one.path, tree))) return { note: CODEX_NOTES.unsure };
  return { session: one.session, cwd: one.cwd };
}

export async function readCodex(io, info, home) {
  const pid = info.foreground.pid;
  const folder = info.foreground.cwd ?? info.cwd ?? null;
  const own = codexHomeOf({ env: await readEnv(io, pid), argv: info.argv, home });
  const found = await findCodexSession(io, { pid, folder, home, own, now: io.now() });
  if (found.note) return found;
  const cwd = folder ?? found.cwd;
  if (!cwd) return { note: CODEX_NOTES.unsure };
  return { session: found.session, cwd, own, args: keepCodexArgs(info.foreground.argv, cwd) };
}

export const keepCodexArgs = (argv, cwd) => keepOptions(argv ?? [], CODEX_OPTIONS, cwd);

export function skipsCodexPrompts(args) {
  return args.some((arg, index) => arg === "--dangerously-bypass-approvals-and-sandbox" || arg === "--ask-for-approval=never" || ((arg === "-a" || arg === "--ask-for-approval") && args[index + 1] === "never"));
}

export function codexArgv(command, found) {
  return withVar(["codex", command, "--no-daemon", ...found.args, found.session], CODEX_HOME, found.own);
}

export function codexResumeCommand(found) {
  const folder = quote(found.cwd);
  const prefix = varPrefix(CODEX_HOME, found.own);
  if (folder === null || prefix === null || !SESSION.test(found.session)) return null;
  return [`cd ${folder} && ${prefix}codex resume --no-daemon`, ...found.args.map(quote), found.session].join(" ");
}

export function codexItems(found, home) {
  const command = codexResumeCommand(found);
  const untypable = quote(found.cwd) === null ? UNTYPABLE.folder : UNTYPABLE.codex;
  return [
    { id: "copy-id", icon: "copy", label: "Copy session ID", description: found.session, copy: found.session },
    command
      ? { id: "copy-resume", icon: "terminal", label: "Copy resume command", description: clip(`codex resume ${found.session}`), copy: command }
      : { id: "copy-resume", icon: "terminal", label: "Copy resume command", description: untypable, disabled: true },
    { id: "fork", icon: "git-fork", label: "Fork into new tab", description: skipsCodexPrompts(found.args) ? NO_PROMPTS : `In ${folderTail(shortFolder(found.cwd, home), DESCRIPTION - 3)}`, fork: codexArgv("fork", found) },
  ];
}
