import { agentTitle } from "../../lib/agent-title.js";

export const BLOCK = "ports";
export const POLL_MS = 4000;
export const SETTLE_MS = 500;
export const SETTLE_TRIES = 6;
export const PARENT_HOPS = 64;
export const TERMINAL_HOPS = 16;
export const NO_PANE = "No pane runs it";
export const LISTENERS = ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpcn"];
export const PROCESSES = ["-axo", "pid=,ppid=,etime=,lstart="];

export const SIGNALS = {
  TERM: { label: "Stop", armed: "Send SIGTERM", icon: "square" },
  KILL: { label: "Force stop", armed: "Send SIGKILL", icon: "zap" },
};

const lines = (text) => String(text ?? "").split("\n");

export function blockShown(node, id) {
  if (!node || node.hidden) return false;
  if (node.id === id) return true;
  const kids = node.children ?? [];
  const open = node.type === "stack" ? kids.filter((kid) => kid.id === (node.active ?? kids[0]?.id)) : kids;
  return open.some((kid) => blockShown(kid, id));
}

export function portOf(name) {
  const cut = String(name).lastIndexOf(":");
  if (cut < 0) return null;
  const port = Number(name.slice(cut + 1));
  return Number.isInteger(port) && port > 0 ? port : null;
}

export function parseListeners(text) {
  const byPid = new Map();
  let current = null;
  for (const line of lines(text)) {
    const tag = line[0];
    const value = line.slice(1);
    if (tag === "p") {
      const pid = Number(value);
      current = Number.isInteger(pid) && pid > 0 ? (byPid.get(pid) ?? { pid, name: "", ports: [] }) : null;
      if (current) byPid.set(pid, current);
    } else if (tag === "c" && current) current.name = value;
    else if (tag === "n" && current) {
      const port = portOf(value);
      if (port != null && !current.ports.includes(port)) current.ports.push(port);
    }
  }
  return [...byPid.values()].filter((one) => one.ports.length > 0).map((one) => ({ ...one, ports: [...one.ports].sort((a, b) => a - b) }));
}

export function parseEtime(text) {
  const match = /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/.exec(text ?? "");
  if (!match) return null;
  const [, days = "0", hours = "0", minutes, seconds] = match;
  return ((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds);
}

export function parseProcesses(text) {
  const procs = new Map();
  for (const line of lines(text)) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*\S)\s*$/.exec(line);
    if (match) procs.set(Number(match[1]), { ppid: Number(match[2]), elapsed: parseEtime(match[3]), started: match[4] });
  }
  return procs;
}

export function parseFolders(text) {
  const folders = new Map();
  let pid = null;
  for (const line of lines(text)) {
    if (line[0] === "p") pid = Number(line.slice(1)) || null;
    else if (line[0] === "n" && pid != null && !folders.has(pid)) folders.set(pid, line.slice(1));
  }
  return folders;
}

export function parseCommands(text) {
  const commands = new Map();
  for (const line of lines(text)) {
    const match = /^\s*(\d+)\s+(.*\S)\s*$/.exec(line);
    if (match) commands.set(Number(match[1]), match[2]);
  }
  return commands;
}

export function terminalsByPid(terminals) {
  const byPid = new Map();
  for (const one of terminals ?? []) {
    const pid = Number(one?.pid);
    const address = String(one?.address ?? "");
    if (!Number.isInteger(pid) || pid <= 1 || !address || address.includes("/")) continue;
    if (one.state != null && one.state !== "live") continue;
    byPid.set(pid, address);
  }
  return byPid;
}

export function ownerOf(pid, procs, owners) {
  let at = pid;
  for (let hop = 0; hop <= PARENT_HOPS && at > 1; hop++) {
    if (owners.has(at)) return owners.get(at);
    at = procs.get(at)?.ppid ?? 0;
  }
  return null;
}

export function paneOf(address, terminals, panes) {
  const parents = new Map((terminals ?? []).map((one) => [one.address, one.parent ?? null]));
  let at = address;
  for (let hop = 0; at && hop < TERMINAL_HOPS; hop++) {
    const pane = (panes ?? []).find((one) => one.terminal === at);
    if (pane) return pane;
    at = parents.get(at) ?? null;
  }
  return null;
}

export function paneLabel(pane, spaces) {
  const space = (spaces ?? []).find((one) => (one.tabs ?? []).some((tab) => tab.id === pane.tab));
  const tab = space?.tabs.find((one) => one.id === pane.tab) ?? null;
  const title = agentTitle({ pane_name: pane.name, title: pane.title, program: pane.program, address: pane.terminal, tab_name: tab?.name }, tab);
  return space ? `${space.name} › ${title}` : title;
}

const lowest = (a, b) => a.ports[0] - b.ports[0] || a.pid - b.pid;

export function listening({ listeners, procs, folders, commands, owners, now }) {
  return listeners
    .map((one) => {
      const proc = procs.get(one.pid);
      return {
        key: `${one.pid}@${proc?.started ?? ""}`,
        pid: one.pid,
        name: one.name,
        ports: one.ports,
        started: proc?.started ?? null,
        since: proc?.elapsed != null ? now - proc.elapsed * 1000 : null,
        folder: folders.get(one.pid) ?? null,
        command: commands.get(one.pid) ?? null,
        terminal: ownerOf(one.pid, procs, owners),
      };
    })
    .sort(lowest);
}

export function shownRows(found, { terminals, panes, spaces }) {
  const rows = (found ?? []).map((row) => {
    const pane = row.terminal ? paneOf(row.terminal, terminals, panes) : null;
    return { ...row, pane: pane?.pane ?? null, where: pane ? paneLabel(pane, spaces) : NO_PANE };
  });
  return [...rows.filter((row) => row.pane), ...rows.filter((row) => !row.pane)];
}

export async function scan(io, terminals, now) {
  const listed = await io.run("lsof", LISTENERS);
  const listeners = parseListeners(listed.stdout);
  if (listeners.length === 0) {
    if (listed.code !== 0 && listed.stderr?.trim()) throw new Error(listed.stderr.trim());
    return [];
  }
  const pids = listeners.map((one) => one.pid).join(",");
  const [processes, cwds, argv] = await Promise.all([io.run("ps", PROCESSES), io.run("lsof", ["-a", "-p", pids, "-d", "cwd", "-Fpn"]), io.run("ps", ["-o", "pid=,command=", "-p", pids])]);
  return listening({ listeners, procs: parseProcesses(processes.stdout), folders: parseFolders(cwds.stdout), commands: parseCommands(argv.stdout), owners: terminalsByPid(terminals), now });
}

export async function startOf(io, pid) {
  const result = await io.run("ps", ["-o", "lstart=", "-p", String(pid)]);
  return result.code === 0 ? result.stdout.trim() : "";
}

export async function signal(io, row, name) {
  const before = await startOf(io, row.pid);
  if (!before) return { sent: false, reason: "gone" };
  if (before !== row.started) return { sent: false, reason: "changed" };
  const done = await io.run("kill", [`-${name}`, String(row.pid)]);
  if (done.code !== 0) return { sent: false, reason: "refused", error: `${done.stderr ?? ""}`.trim() || `kill exited with ${done.code}` };
  for (let tries = 0; tries < SETTLE_TRIES; tries++) {
    await io.sleep(SETTLE_MS);
    if ((await startOf(io, row.pid)) !== row.started) return { sent: true, alive: false };
  }
  return { sent: true, alive: true };
}

export function afterSignal(name, result) {
  if (result.sent && !result.alive) return null;
  if (result.sent) return { signal: "KILL", note: `Still running after SIG${name}` };
  if (result.reason === "changed") return { signal: name, note: "It changed since the list was read, so nothing was sent" };
  if (result.reason === "refused") return { signal: name, note: `Couldn't send SIG${name}: ${result.error}` };
  return null;
}

export function armedNote(row, name) {
  return `Click again to send SIG${name} to ${row.name || "it"}, pid ${row.pid}`;
}

export function portsText(ports) {
  return ports.map((port) => `:${port}`).join("  ");
}

export function keepStops(stops, rows) {
  const live = new Set((rows ?? []).map((row) => row.key));
  return Object.fromEntries(Object.entries(stops ?? {}).filter(([key, stop]) => live.has(key) || stop.busy));
}
