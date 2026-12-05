import { OPTIONS, SESSION, claudeInFront, configPrefix, keepOptions, quote, shellInFront } from "../../lib/claude.js";
import { normalPath } from "../../lib/paths.js";

export const ALLOWED = OPTIONS;
export const keepArgs = (argv) => keepOptions(argv, ALLOWED);

export function parseBoot(text) {
  const mac = /sec\s*=\s*(\d+)/.exec(text ?? "");
  if (mac) return mac[1];
  const id = (text ?? "").trim();
  return /^[0-9a-f-]{8,}$/i.test(id) ? id : null;
}

export function parseEtime(text) {
  const match = /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/.exec(text ?? "");
  if (!match) return null;
  const [, days = "0", hours = "0", minutes, seconds] = match;
  return ((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds);
}

export function parseProcess(text) {
  const line = (text ?? "").trim();
  const cut = line.lastIndexOf(" ");
  if (cut < 0) return { start: "", age: Infinity };
  return { start: line.slice(0, cut).trim(), age: parseEtime(line.slice(cut + 1)) ?? Infinity };
}

const validShell = (shell) => Boolean(shell) && Number.isInteger(shell.pid) && typeof shell.start === "string";

export function encodeNote(note) {
  return JSON.stringify(note);
}

export function decodeNote(text) {
  if (typeof text !== "string") return null;
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || raw.v !== 1 || raw.agent !== "claude") return null;
  if (typeof raw.session !== "string" || !SESSION.test(raw.session)) return null;
  if (typeof raw.cwd !== "string" || !raw.cwd.startsWith("/")) return null;
  if (typeof raw.boot !== "string" || !validShell(raw.shell) || typeof raw.at !== "number") return null;
  const args = Array.isArray(raw.args) ? keepArgs(["claude", ...raw.args.filter((arg) => typeof arg === "string")]) : [];
  const note = { v: 1, agent: "claude", session: raw.session, cwd: raw.cwd, args, boot: raw.boot, shell: { pid: raw.shell.pid, start: raw.shell.start }, at: raw.at };
  if (typeof raw.config === "string" && raw.config.startsWith("/") && normalPath(raw.config) === raw.config) note.config = raw.config;
  if (raw.tried && typeof raw.tried.boot === "string" && validShell(raw.tried.shell)) {
    note.tried = { boot: raw.tried.boot, shell: { pid: raw.tried.shell.pid, start: raw.tried.shell.start } };
    if (typeof raw.tried.reason === "string") note.tried.reason = raw.tried.reason;
  }
  return note;
}

export function lastLine(screen) {
  const lines = (screen ?? "")
    .split("\n")
    .map((line) => line.trimEnd())
    .filter(Boolean);
  lines.pop();
  return (lines.at(-1) ?? "").trim().slice(0, 120);
}

const FRESH = 120;

export function judge(terminal, boot) {
  const atShell = shellInFront(terminal);
  if (claudeInFront(terminal)) return "running";
  const note = terminal.note;
  if (!note) return "none";
  const same = note.boot === boot && note.shell.pid === terminal.pid && note.shell.start === terminal.start;
  if (same) return atShell ? "quit" : "none";
  return atShell ? "lost" : "busy";
}

export function triedNow(note, terminal, boot) {
  const tried = note?.tried;
  return Boolean(tried) && tried.boot === boot && tried.shell.pid === terminal.pid && tried.shell.start === terminal.start;
}

export function markTried(note, terminal, boot, reason) {
  return { ...note, tried: { boot, shell: { pid: terminal.pid, start: terminal.start }, ...(reason ? { reason } : {}) } };
}

export function autoCandidate(terminal, boot) {
  const verdict = judge(terminal, boot);
  if ((verdict !== "lost" && verdict !== "busy") || triedNow(terminal.note, terminal, boot)) return false;
  return verdict === "busy" || terminal.age <= FRESH;
}

export function planPass(terminals, ctx) {
  const candidates = terminals.filter((terminal) => {
    const verdict = judge(terminal, ctx.boot);
    if (verdict !== "lost" && verdict !== "busy") return false;
    return !ctx.auto || autoCandidate(terminal, ctx.boot);
  });
  const ordered = [...candidates].sort((a, b) => b.note.at - a.note.at);
  const todo = [];
  const skipped = [];
  const taken = new Set();
  for (const terminal of ordered) {
    const { cwd, session, config } = terminal.note;
    let reason = null;
    if (judge(terminal, ctx.boot) === "busy") reason = "something else is running there";
    else if (quote(cwd) === null) reason = "its folder can't be typed";
    else if (configPrefix(config) === null) reason = "its config folder can't be typed";
    else if (!ctx.folderOk(cwd)) reason = "its folder is gone";
    else if (!ctx.transcriptOk(session, config ?? null)) reason = "no saved conversation";
    else if (ctx.open.has(session)) reason = "open in another terminal";
    else if (taken.has(session)) reason = "already resumed in this pass";
    if (reason) skipped.push({ terminal, reason });
    else {
      todo.push(terminal);
      taken.add(session);
    }
  }
  return { todo, skipped };
}

const conversations = (count) => `${count} Claude conversation${count === 1 ? "" : "s"}`;

export const NOTHING_MS = 3000;
export const RESUMED_MS = 15000;
export const WARNING_MS = 600000;

export function summary({ resumed, failed, skipped }, manual) {
  const missed = [...failed, ...skipped];
  const total = resumed.length + missed.length;
  if (total === 0) return manual ? { title: "No Claude conversation to resume", body: "No terminal lost its Claude.", level: "info", timeout: NOTHING_MS } : null;
  if (missed.length === 0) return { title: `Resumed ${conversations(resumed.length)}`, body: resumed.join(", "), level: "success", timeout: RESUMED_MS };
  const title = resumed.length > 0 ? `Resumed ${resumed.length} of ${total} Claude conversations` : `Couldn't resume ${conversations(missed.length)}`;
  return { title, body: `Not resumed: ${missed.map((item) => `${item.where}: ${item.reason}`).join("; ")}`, level: "warning", timeout: WARNING_MS };
}

export function looking(win) {
  return Boolean(win?.active && win?.visible);
}

export function passRecord({ resumed, failed, skipped }, manual, at) {
  return { at, manual, resumed, failed, skipped, notified: null };
}

export const CONTINUE_TRIES = 3;
export const AUTO_GAP_MS = 10 * 60000;
const STOPPED = new Set(["idle", "done"]);

export function stoppedNow(before, now) {
  return before !== undefined && STOPPED.has(now) && !STOPPED.has(before);
}

export function keepStops(stops, agents) {
  const stopped = new Set(agents.filter((agent) => STOPPED.has(agent.status)).map((agent) => agent.address));
  const next = Object.fromEntries(Object.entries(stops ?? {}).filter(([address]) => stopped.has(address)));
  return Object.keys(next).length === Object.keys(stops ?? {}).length ? (stops ?? {}) : next;
}

export function armOffered(stops) {
  const waiting = Object.entries(stops ?? {}).filter(([, stop]) => !stop.armed);
  if (!waiting.length) return stops ?? {};
  return { ...stops, ...Object.fromEntries(waiting.map(([address, stop]) => [address, { ...stop, armed: true }])) };
}

export function dueStops(stops, now) {
  return Object.entries(stops ?? {})
    .filter(([, stop]) => stop.armed && (stop.until ?? 0) <= now)
    .map(([address]) => address);
}

export function stillStopped(stop, info, last) {
  return info?.state === "live" && STOPPED.has(info.status?.state) && last != null && last.at === stop.at;
}

export function autoArmed(info, kind, lastAuto, now) {
  return info?.labels?.continue === "auto" && !(kind === "provider" && now - (lastAuto ?? 0) < AUTO_GAP_MS);
}
