import { waitingOrder } from "../../lib/waiting.js";

export const HEIGHT = { head: 26, agent: 54, item: 30 };
const SECTIONS = [
  { id: "blocked", label: "Needs you" },
  { id: "done", label: "Done" },
  { id: "working", label: "Working" },
  { id: "tabs", label: "Tabs" },
  { id: "idle", label: "Idle" },
];

export function helpersOf(terminals, agents) {
  const listed = new Map((agents ?? []).map((agent) => [agent.address, agent]));
  const live = new Map((terminals ?? []).filter((one) => one.state === "live").map((one) => [one.address, one]));
  const found = [];
  for (const terminal of live.values()) {
    if (terminal.status !== "blocked" || listed.has(terminal.address)) continue;
    const seen = new Set();
    let up = terminal.parent;
    while (up && !listed.has(up) && !seen.has(up)) {
      seen.add(up);
      up = live.get(up)?.parent;
    }
    const parent = listed.get(up);
    if (!parent) continue;
    found.push({
      address: terminal.address,
      pane: null,
      space: parent.space,
      space_name: parent.space_name,
      tab: parent.tab,
      status: "blocked",
      since: typeof terminal.status_ms === "number" ? terminal.status_ms : null,
      program: terminal.program,
      title: terminal.title ?? "",
      pane_name: terminal.name ?? null,
    });
  }
  return found;
}

const holds = (words, parts) => {
  const text = parts.filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
};

export function rowsOf({ agents, terminals, spaces, machines, since, titleOf, tabTitleOf, filter = "", idleOpen = false }) {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const bySpace = new Map((spaces ?? []).map((space) => [space.id, space]));
  const all = [...(agents ?? []), ...helpersOf(terminals, agents)];
  const waiting = waitingOrder(all, since);
  const agentRow = (agent) => {
    const space = bySpace.get(agent.space) ?? null;
    const tab = space?.tabs.find((one) => one.id === agent.tab) ?? null;
    return { kind: "agent", key: `agent ${agent.address}`, height: HEIGHT.agent, agent, tab: agent.pane ? agent.tab : null, space, title: titleOf(agent, tab), tabName: tab?.name ?? null };
  };
  const taken = new Set((agents ?? []).map((agent) => agent.tab));
  const members = {
    blocked: waiting.filter((agent) => agent.status === "blocked").map(agentRow),
    done: waiting.filter((agent) => agent.status === "done").map(agentRow),
    working: all.filter((agent) => agent.status === "working").map(agentRow),
    idle: all.filter((agent) => agent.status === "idle").map(agentRow),
    tabs: (spaces ?? []).flatMap((space) => space.tabs.filter((tab) => !taken.has(tab.id)).map((tab) => ({ kind: "tab", key: `tab ${tab.id}`, height: HEIGHT.item, tab: tab.id, space, title: tabTitleOf(tab), tabName: tab.name }))),
  };
  const rows = [];
  for (const { id, label } of SECTIONS) {
    const list = words.length === 0 ? members[id] : members[id].filter((row) => holds(words, [row.title, row.space?.name, row.tabName, row.agent?.program?.name, row.space?.machine]));
    if (list.length === 0) continue;
    const folds = id === "idle" && words.length === 0;
    const open = !folds || idleOpen;
    rows.push({ kind: "head", key: `head ${id}`, height: HEIGHT.head, label, count: list.length, open, folds, alert: id === "blocked", pick: folds });
    if (open) rows.push(...list);
  }
  const actions = [
    { kind: "new-tab", key: "new-tab", title: "New tab" },
    { kind: "new-space", key: "new-space", title: "New space", machine: null },
    ...(machines ?? []).map((machine) => ({ kind: "new-space", key: `new-space ${machine}`, title: `New space on ${machine}`, machine })),
  ];
  rows.push(...actions.filter((row) => holds(words, [row.title])).map((row) => ({ ...row, height: HEIGHT.item })));
  return rows;
}

export const pickable = (rows) => rows.filter((row) => row.kind !== "head" || row.pick);

export function firstKey(rows, tab) {
  const list = pickable(rows);
  const waits = list.find((row) => row.agent?.status === "blocked") ?? list.find((row) => row.agent?.status === "done");
  return (waits ?? list.find((row) => row.tab === tab) ?? list[0])?.key ?? null;
}

export function moveKey(rows, key, by) {
  const list = pickable(rows);
  if (list.length === 0) return null;
  const at = list.findIndex((row) => row.key === key);
  if (at < 0) return list[0].key;
  return list[(at + by + list.length) % list.length].key;
}

export function keepKey(rows, before, key) {
  const list = pickable(rows);
  if (list.some((row) => row.key === key)) return key;
  const at = pickable(before ?? []).findIndex((row) => row.key === key);
  return list[Math.min(Math.max(at, 0), list.length - 1)]?.key ?? null;
}

export function nextToAnswer(rows, wasAnswered) {
  return rows.find((row) => row.agent?.status === "blocked" && !wasAnswered(row.agent.address))?.key ?? null;
}

export function windowOf(rows, { scroll, height, key = null }) {
  let top = 0;
  const placed = rows.map((row) => {
    const at = top;
    top += row.height;
    return { row, top: at };
  });
  const last = Math.max(0, top - height);
  let next = Math.max(0, Math.min(scroll, last));
  const chosen = key == null ? null : placed.find(({ row }) => row.key === key);
  if (chosen) {
    const index = placed.indexOf(chosen);
    const above = placed[index - 1];
    const from = above?.row.kind === "head" && !above.row.pick ? above.top : chosen.top;
    if (chosen.top + chosen.row.height > next + height) next = chosen.top + chosen.row.height - height;
    if (from < next) next = from;
  }
  return { scroll: next, total: top, shown: placed.filter(({ row, top: at }) => at + row.height > next && at < next + height).map(({ row, top: at }) => ({ row, top: at - next })) };
}
