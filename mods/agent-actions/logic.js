import { LOADS_CODE, OPTIONS, SESSION, keepOptions, quote, resumeCommand } from "../../lib/claude.js";
import { shortFolder } from "../../lib/paths.js";

export const ALLOWED = { ...OPTIONS, ...LOADS_CODE };
export const SEND_FIRST = "Send it a message first";
export const NO_PROMPTS = "No permission prompts, like this one";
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
  return ["claude", "--resume", found.session, "--fork-session", ...withoutName(found.args)];
}

export function sessionItems(found, home) {
  const sent = found.sent === true;
  const command = resumeCommand({ cwd: found.cwd, session: found.session, args: found.args });
  const shown = [`claude --resume ${found.session}`, ...found.args.map(quote)].join(" ");
  return [
    { id: "copy-id", icon: "copy", label: "Copy session ID", description: found.session, copy: found.session },
    sent && command
      ? { id: "copy-resume", icon: "terminal", label: "Copy resume command", description: clip(shown), copy: command }
      : { id: "copy-resume", icon: "terminal", label: "Copy resume command", description: sent ? "Its folder can't be typed in a shell" : SEND_FIRST, disabled: true },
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
