import { LOADS_CODE, OPTIONS, SESSION, configPrefix, keepOptions, quote, resumeCommand, withConfig } from "../../lib/claude.js";
import { shortFolder } from "../../lib/paths.js";

export const ALLOWED = { ...OPTIONS, ...LOADS_CODE };
export const SEND_FIRST = "Send it a message first";
export const NO_PROMPTS = "No permission prompts, like this one";
export const UNTYPABLE = { folder: "Its folder can't be typed in a shell", config: "Its config folder can't be typed in a shell" };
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
