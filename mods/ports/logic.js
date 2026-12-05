import { agentTitle } from "../../lib/agent-title.js";

export const BLOCK = "ports";
export const POLL_MS = 4000;
export const SETTLE_MS = 500;
export const SETTLE_TRIES = 6;
export const PARENT_HOPS = 64;
export const TERMINAL_HOPS = 16;
export const NO_PANE = "No pane runs it";
export const LISTENERS = ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpcdin"];
export const VERSION_NAME = /^v?\d+(?:\.\d+)+\S*$/;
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
  let file = { device: "", inode: "" };
  for (const line of lines(text)) {
    const tag = line[0];
    const value = line.slice(1);
    if (tag === "p") {
      const pid = Number(value);
      current = Number.isInteger(pid) && pid > 0 ? (byPid.get(pid) ?? { pid, name: "", ports: [], sockets: [] }) : null;
      if (current) byPid.set(pid, current);
      file = { device: "", inode: "" };
    } else if (tag === "c" && current) current.name = value;
    else if (tag === "f") file = { device: "", inode: "" };
    else if (tag === "d") file.device = value;
    else if (tag === "i") file.inode = value;
    else if (tag === "n" && current) {
      const port = portOf(value);
      if (port == null) continue;
      if (!current.ports.includes(port)) current.ports.push(port);
      const socket = file.device || file.inode ? `${file.device}/${file.inode}` : null;
      if (socket && !current.sockets.includes(socket)) current.sockets.push(socket);
    }
  }
  return [...byPid.values()].filter((one) => one.ports.length > 0).map((one) => ({ ...one, ports: [...one.ports].sort((a, b) => a - b) }));
}

function rootOf(group, procs) {
  const pids = new Set(group.map((one) => one.pid));
  const roots = group.filter((one) => !pids.has(procs.get(one.pid)?.ppid));
  const age = (one) => procs.get(one.pid)?.elapsed ?? -1;
  return [...(roots.length ? roots : group)].sort((a, b) => age(b) - age(a) || a.pid - b.pid)[0];
}

export function mergeShared(listeners, procs) {
  const link = new Map(listeners.map((one) => [one.pid, one.pid]));
  const find = (pid) => (link.get(pid) === pid ? pid : find(link.get(pid)));
  const holder = new Map();
  for (const one of listeners) {
    for (const socket of one.sockets ?? []) {
      if (holder.has(socket)) link.set(find(one.pid), find(holder.get(socket)));
      else holder.set(socket, one.pid);
    }
  }
  const groups = new Map();
  for (const one of listeners) groups.set(find(one.pid), [...(groups.get(find(one.pid)) ?? []), one]);
  return [...groups.values()].map((group) => {
    const root = rootOf(group, procs);
    const ports = [...new Set(group.flatMap((one) => one.ports))].sort((a, b) => a - b);
    return { pid: root.pid, name: root.name, ports, sockets: root.sockets ?? [], others: group.filter((one) => one !== root).map((one) => one.pid).sort((a, b) => a - b) };
  });
}

export function programName(name, command) {
  if (!VERSION_NAME.test(name ?? "")) return name;
  const first = String(command ?? "").trim().split(/\s+/)[0] ?? "";
  const base = first.split("/").pop();
  return base && !VERSION_NAME.test(base) ? base : name;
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
  for (let hops = 0; hops <= PARENT_HOPS && at > 1; hops++) {
    if (owners.has(at)) return { terminal: owners.get(at), hops };
    at = procs.get(at)?.ppid ?? 0;
  }
  return null;
}

export function runsInFront(row, terminal) {
  const front = Number(terminal?.foreground?.pid);
  if (Number.isInteger(front) && front > 0) return front === row.pid;
  return row.hops != null && row.hops <= 1;
}

export function shownName(row, terminal) {
  const program = terminal?.program;
  if (program?.name && !program.shell && runsInFront(row, terminal)) return program.name;
  return row.name;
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
  return mergeShared(listeners, procs)
    .map((one) => {
      const proc = procs.get(one.pid);
      const command = commands.get(one.pid) ?? null;
      const owner = ownerOf(one.pid, procs, owners);
      return {
        key: `${one.pid}@${proc?.started ?? ""}`,
        pid: one.pid,
        name: programName(one.name, command),
        ports: one.ports,
        others: one.others,
        started: proc?.started ?? null,
        since: proc?.elapsed != null ? now - proc.elapsed * 1000 : null,
        folder: folders.get(one.pid) ?? null,
        command,
        terminal: owner?.terminal ?? null,
        hops: owner?.hops ?? null,
      };
    })
    .sort(lowest);
}

export function shownRows(found, { terminals, panes, spaces }) {
  const byAddress = new Map((terminals ?? []).map((one) => [one.address, one]));
  const rows = (found ?? []).map((row) => {
    const pane = row.terminal ? paneOf(row.terminal, terminals, panes) : null;
    return { ...row, name: shownName(row, byAddress.get(row.terminal)), pane: pane?.pane ?? null, where: pane ? paneLabel(pane, spaces) : NO_PANE };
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
  const [processes, cwds, argv] = await Promise.all([io.run("ps", PROCESSES), io.run("lsof", ["-a", "-p", pids, "-d", "cwd", "-Fpn"]), io.run("ps", ["-o", "pid=,args=", "-p", pids])]);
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
