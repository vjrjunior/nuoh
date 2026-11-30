import { settled } from "../../lib/agent-since.js";
import { RANK } from "../../lib/urgency.js";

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

export function activity({ status, step, at, now }) {
  if (status !== "working" || !step) return null;
  const quiet = Math.max(0, now - (at ?? now));
  return { line: step, at: at ?? now, tone: quiet >= STUCK_MS ? "stuck" : quiet >= QUIET_MS ? "quiet" : "fresh" };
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
