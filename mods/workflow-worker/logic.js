export const LEASE_MS = 30000;
export const FRESH_MS = 60 * 60 * 1000;
export const LATE_MS = 24 * 60 * 60 * 1000;
export const POSTED_KEEP = 300;

export function holds(held, me, now) {
  return !held || held.owner === me || !(held.until > now);
}

export function takeLease(held, me, now) {
  return holds(held, me, now) ? { owner: me, until: now + LEASE_MS } : null;
}

export function sortNotices(notices, posted, now) {
  const seen = new Set(posted);
  const show = [];
  const late = [];
  const old = [];
  for (const notice of notices) {
    if (!notice?.id || seen.has(notice.id)) continue;
    seen.add(notice.id);
    const age = now - (notice.at ?? 0);
    if (age <= FRESH_MS) show.push(notice);
    else if (age <= LATE_MS) late.push(notice);
    else old.push(notice);
  }
  show.sort((a, b) => a.at - b.at);
  return { show, late, old };
}

export function remember(posted, ids) {
  return [...posted.filter((id) => !ids.includes(id)), ...ids].slice(-POSTED_KEEP);
}

export function lateNotice(late) {
  const titles = [...new Set(late.map((notice) => notice.title))];
  return {
    title: late.length === 1 ? late[0].title : `${late.length} workflow notifications`,
    body: late.length === 1 ? `${late[0].body}\n(sent while Herdr was closed)` : `Sent while Herdr was closed: ${titles.join(", ")}`,
    level: "info",
  };
}

export function noticeFiles(paths, runs) {
  const prefix = `${runs}/`;
  return [...new Set(paths.filter((path) => path.startsWith(prefix) && path.endsWith("/notices.json")))];
}

export const TICK_MS = 5000;
export const AGENT_MS = 2000;
export const QUIET_MS = 3000;
export const EVENT_GAP_MS = 10000;
export const LISTENER_RETRY_MS = 60000;
export const BUSY = 3;
export const SUMMARY_KEY = "workflows.triggers";

export function triggersOf(items, isTrigger) {
  const out = [];
  for (const { name, workflow, file = null } of items) {
    if (!workflow) continue;
    for (const node of workflow.nodes ?? []) {
      if (!isTrigger(node)) continue;
      if (file && node.webhook) continue;
      out.push({ key: `${name}/${node.id}`, name, title: workflow.title ?? name, node, ...(file ? { file } : {}) });
    }
  }
  return out;
}

export function expandFolder(folder, home) {
  const path = String(folder ?? "");
  const full = path === "~" ? home : path.startsWith("~/") ? `${home}/${path.slice(2)}` : path;
  return full.replace(/\/+$/, "");
}

export function matchName(pattern, name) {
  if (!pattern) return true;
  const source = String(pattern)
    .split("")
    .map((char) => (char === "*" ? ".*" : char === "?" ? "." : char.replace(/[\\^$+.()|{}[\]]/g, "\\$&")))
    .join("");
  return new RegExp(`^${source}$`, "i").test(name);
}

export function newFiles(seen, names, match) {
  return names.filter((name) => !seen.has(name) && !name.startsWith(".") && name !== "node_modules" && matchName(match, name));
}

export function eventChanges(before, agents) {
  const now = new Map(agents.map((agent) => [agent.address, agent.status]));
  if (!before) return { now, changes: [] };
  const changes = [];
  for (const agent of agents) {
    const from = before.get(agent.address) ?? null;
    const to = agent.status;
    if (from === to) continue;
    const kind = to === "blocked" ? "blocked" : from === "working" && (to === "done" || to === "idle") ? "done" : to === "idle" && from !== "done" ? "idle" : null;
    if (kind) changes.push({ agent, kind });
  }
  return { now, changes };
}

export function eventMatches(spec, change, cwd, labels, home) {
  if (labels?.["nuoh.workflow"]) return false;
  if (!(spec?.on ?? []).includes(change.kind)) return false;
  const agent = change.agent;
  if (spec.program) {
    const wanted = spec.program.toLowerCase();
    const names = [agent.program?.key, agent.program?.name, agent.app].filter(Boolean).map((name) => String(name).toLowerCase());
    if (!names.some((name) => name === wanted || name.startsWith(`${wanted}-`) || name.startsWith(`${wanted} `))) return false;
  }
  if (spec.folder) {
    const folder = expandFolder(spec.folder, home);
    if (!cwd || !(cwd === folder || cwd.startsWith(`${folder}/`))) return false;
  }
  if (spec.title && !String(agent.title ?? "").toLowerCase().includes(spec.title.toLowerCase())) return false;
  return true;
}

export function eventFields(change, cwd) {
  const agent = change.agent;
  return { agent: agent.address, status: change.kind, title: agent.title ?? "", space: agent.space_name ?? "", folder: cwd ?? "", program: agent.program?.name ?? agent.app ?? "" };
}

export function missedNotice(title, count) {
  return { title, body: count === 1 ? "Missed a scheduled run while Herdr was closed." : `Missed ${count} scheduled runs while Herdr was closed.`, level: "warning" };
}

export function sameSummary(a, b) {
  return JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
}
