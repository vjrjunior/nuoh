import { settled } from "../../lib/agent-since.js";
import { RANK, URGENCY, mostUrgent } from "../../lib/urgency.js";

export const SORTS = [
  { id: "priority", label: "Priority", icon: "list" },
  { id: "grouped", label: "Grouped by space", icon: "layers" },
];
export const SORT_KEY = "agents.sort";

export function sortOf(value) {
  return SORTS.find((sort) => sort.id === value) ?? SORTS[0];
}

export function machineOf(address) {
  const at = (address ?? "").indexOf("/");
  return at > 0 ? address.slice(0, at) : null;
}

export function kidStatus(kid, listed) {
  if (listed.has(kid.address)) return listed.get(kid.address);
  if (kid.status === "error") return "blocked";
  return settled(kid.status);
}

export function subTree(terminals, address, lead = []) {
  const kids = terminals.filter((kid) => kid.parent === address && kid.state === "live");
  return kids.flatMap((kid, index) => {
    const last = index === kids.length - 1;
    return [{ terminal: kid, lines: [...lead, last ? "└" : "├"] }, ...subTree(terminals, kid.address, [...lead, last ? "" : "│"])];
  });
}

function urgencyOf(agent, kids, listed) {
  const own = RANK[agent.status] ?? 0;
  return Math.max(own, ...kids.map((kid) => RANK[settled(kidStatus(kid.terminal, listed))] ?? 0));
}

export function arrange(agents, terminals, { sort, since, narrow = false }) {
  const listed = new Map(agents.map((agent) => [agent.address, agent.status]));
  const trees = new Map(agents.map((agent) => [agent.address, narrow ? [] : subTree(terminals, agent.address)]));
  const nested = new Set([...trees.values()].flat().map((kid) => kid.terminal.address));
  const shown = agents.filter((agent) => agent.pinned || !nested.has(agent.address));
  const urgency = new Map(shown.map((agent) => [agent.address, urgencyOf(agent, trees.get(agent.address), listed)]));
  const ordered =
    sortOf(sort).id === "priority"
      ? [...shown].sort((a, b) => urgency.get(b.address) - urgency.get(a.address) || since(b) - since(a) || b.seq - a.seq)
      : shown;
  const rows = [...ordered.filter((agent) => agent.pinned), ...ordered.filter((agent) => !agent.pinned)];
  return { rows, trees, listed, urgency };
}

export function needsYou(rows, urgency) {
  return rows.filter((agent) => urgency.get(agent.address) === RANK.blocked).length;
}

export const SECTIONS = [
  { id: "pinned", label: "Pinned" },
  { id: "blocked", label: "Needs you", alert: true },
  { id: "done", label: "Done" },
  { id: "working", label: "Working" },
  { id: "idle", label: "Idle" },
];

const BY_RANK = Object.fromEntries(URGENCY.map((status) => [RANK[status], status]));

export const statusOf = (agent, urgency) => BY_RANK[urgency.get(agent.address)] ?? "idle";

export function sectionsOf(rows, urgency) {
  const of = (agent) => (agent.pinned ? "pinned" : statusOf(agent, urgency));
  return SECTIONS.map((section) => ({ ...section, rows: rows.filter((agent) => of(agent) === section.id) })).filter((section) => section.rows.length > 0);
}

export function groupsOf(rows, urgency) {
  const groups = new Map();
  for (const agent of rows) {
    if (agent.pinned) continue;
    if (!groups.has(agent.space)) groups.set(agent.space, { space: agent.space, name: agent.space_name || agent.space, rows: [] });
    groups.get(agent.space).rows.push(agent);
  }
  return [...groups.values()].map((group) => ({ ...group, urgent: mostUrgent(group.rows.map((agent) => statusOf(agent, urgency))) }));
}

export const HELPERS = { shown: "shown", folded: "folded" };
export const FOLDS = "helpers.folded";
export const IDLE_OPEN = "idle.open";
export const PENDING_PINS = "pins.pending";
const KEEP_MS = 30 * 86400000;

export function helpersFolded(address, folds, start) {
  const own = folds[address];
  return own ? own.folded : start === HELPERS.folded;
}

export function needsHelp(kids, listed) {
  return kids.some((kid) => kidStatus(kid.terminal, listed) === "blocked");
}

export function keepFold(folds, address, folded, now) {
  return { ...folds, [address]: { folded, at: now } };
}

export function pruneFolds(folds, listed, now) {
  const next = { ...folds };
  let dirty = false;
  for (const [address, fold] of Object.entries(next)) {
    if (listed.has(address)) {
      if (now - (fold.at ?? 0) > KEEP_MS / 2) {
        next[address] = { ...fold, at: now };
        dirty = true;
      }
      continue;
    }
    if (now - (fold.at ?? 0) <= KEEP_MS) continue;
    delete next[address];
    dirty = true;
  }
  return dirty ? next : folds;
}

export function settlePins(pending, agents) {
  const byAddress = new Map(agents.map((agent) => [agent.address, agent]));
  const next = {};
  for (const [address, wanted] of Object.entries(pending)) {
    const agent = byAddress.get(address);
    if (agent && agent.pinned !== wanted) next[address] = wanted;
  }
  return Object.keys(next).length === Object.keys(pending).length ? pending : next;
}

export function withPending(agents, pending) {
  return agents.map((agent) => (Object.hasOwn(pending, agent.address) ? { ...agent, pinned: pending[agent.address] } : agent));
}

export function rowTip({ space, title, machine }) {
  return [space, title, machine].filter(Boolean).join(" · ");
}

export function readStore(storage, key, fallback) {
  try {
    const value = JSON.parse((storage ?? localStorage).getItem(key) ?? "null");
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeStore(storage, key, value) {
  try {
    (storage ?? localStorage).setItem(key, JSON.stringify(value));
  } catch {}
}

export function crowdedTabs(agents) {
  const count = new Map();
  for (const agent of agents) count.set(agent.tab, (count.get(agent.tab) ?? 0) + 1);
  return new Set([...count].filter(([, n]) => n > 1).map(([tab]) => tab));
}

export const QUIET_MS = 3 * 60000;
export const STUCK_MS = 15 * 60000;
const STEPS = "steps";
const FORGET_MS = 86400000;

export function stepOf(terminal) {
  const msg = terminal?.report?.msg;
  if (typeof msg !== "string") return null;
  const line = msg.replace(/\s+/g, " ").trim();
  return line || null;
}

export function trackSteps(steps, list, now) {
  const next = { ...steps };
  let dirty = false;
  for (const agent of list) {
    const key = `${agent.status}|${agent.step ?? ""}`;
    if (next[agent.address]?.k === key) continue;
    next[agent.address] = { k: key, at: now };
    dirty = true;
  }
  const listed = new Set(list.map((agent) => agent.address));
  for (const [address, stamp] of Object.entries(next)) {
    if (listed.has(address) || now - stamp.at <= FORGET_MS) continue;
    delete next[address];
    dirty = true;
  }
  return dirty ? { steps: next, dirty } : { steps, dirty };
}

const BUSY = new Set(["working", "blocked"]);

export function waitsOnHelpers(terminals, address, listed = new Map()) {
  return subTree(terminals, address).some(({ terminal }) => BUSY.has(kidStatus(terminal, listed)));
}

export const READ_MS = 60000;
const GLYPH = /^\s*[·•✢✳✶✻✽*⏺●◯○◐◓◑◒◴◵◶◷|/\\\-⠀-⣿](?=\s|$)/u;
const VERB = /^\s*[\p{L}'’-]+…/u;
const DURATION = /(^|[^\w.])\d+(?:\.\d+)?[hms](?:\s?\d+(?:\.\d+)?[hms])*(?!\w)(?!\s*tokens)/g;
const CLOCK = /(^|[^\w:.])\d{1,2}:\d{2}(?::\d{2})?(?![\w:])/g;

function screenLine(line) {
  const glyph = GLYPH.exec(line);
  const rest = glyph ? line.slice(glyph[0].length).replace(VERB, "") : line;
  return rest.replace(DURATION, "$1").replace(CLOCK, "$1").replace(/\s+/g, " ").trim();
}

export function screenPrint(text) {
  if (typeof text !== "string") return null;
  const lines = text.split(/\r?\n/).map(screenLine).filter(Boolean);
  return lines.length > 0 ? lines.join("\n") : null;
}

export function noteScreen(screen, print, since, now) {
  const own = screen?.since === since ? screen : null;
  if (print == null) return { since, print: own?.print ?? null, from: own?.from ?? null, seen: own?.seen ?? null, read: now };
  if (own?.print === print) return { ...own, seen: now, read: now };
  return { since, print, from: now, seen: now, read: now };
}

export function screenStuck(screen, since) {
  return screen != null && screen.since === since && screen.print != null && screen.seen - screen.from >= STUCK_MS;
}

export function screenPlan(agents, terminals, steps, screens, now) {
  const listed = new Map(agents.map((agent) => [agent.address, agent.status]));
  const reports = new Map(terminals.map((terminal) => [terminal.address, stepOf(terminal)]));
  const kept = {};
  const due = [];
  for (const agent of agents) {
    const at = steps[agent.address]?.at;
    if (agent.status !== "working" || reports.get(agent.address) || at == null || now - at < QUIET_MS) continue;
    if (waitsOnHelpers(terminals, agent.address, listed)) continue;
    if (screens[agent.address]?.since === at) kept[agent.address] = screens[agent.address];
    const read = kept[agent.address]?.read;
    if (read == null || now - read >= READ_MS) due.push({ address: agent.address, at });
  }
  return { screens: kept, due };
}

export async function readScreens(screens, due, read, now) {
  const next = { ...screens };
  for (const { address, at } of due) {
    let text = null;
    try {
      text = await read(address);
    } catch {}
    next[address] = noteScreen(next[address], screenPrint(text), at, now);
  }
  return next;
}

export function activity({ status, step, at, now, waiting = false, screen = null }) {
  if (status !== "working") return null;
  if (!step) return !waiting && screenStuck(screen, at) ? { line: null, at: at ?? now, tone: "stuck" } : null;
  const quiet = Math.max(0, now - (at ?? now));
  return { line: step, at: at ?? now, tone: quiet >= STUCK_MS && !waiting ? "stuck" : quiet >= QUIET_MS ? "quiet" : "fresh" };
}

export function loadSteps(storage) {
  try {
    const value = JSON.parse((storage ?? localStorage).getItem(STEPS) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function saveSteps(steps, storage) {
  try {
    (storage ?? localStorage).setItem(STEPS, JSON.stringify(steps));
  } catch {}
}
