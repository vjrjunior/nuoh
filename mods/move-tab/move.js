import { checkoutOf, parseWorktrees, placeOf } from "../../lib/checkouts.js";
import { claudeInFront } from "../../lib/claude.js";
import { nameOf } from "../../lib/paths.js";
import { REASONS, REFUSED, atShell, byHand, cutRecord, freshArgv, frontRunsSession, isDraft, keepArgs, leaves, matchingFolder, movedNote, promptBox, resumeArgv, runsSession, spaceName, splitSteps } from "./logic.js";

const END_WAIT = 10000;
const POLL = 250;
const PANE_WAIT = 2000;
const RUN_WAIT = 5000;

export async function moveTab(request, io) {
  const run = { id: request.id ?? null, home: null, place: null, ended: [], started: new Set(), unsure: new Set(), moved: null, cut: false, opened: null };
  let notice;
  try {
    notice = await move(request, io, run);
  } catch (error) {
    const message = bare(error?.message ?? String(error));
    notice = run.moved ? { title: "Moved the tab", body: `${run.moved}, but ${message}.`, level: "warning" } : failed(`${message}.`, run);
    const left = run.moved ? null : await closeOpened(run, io);
    if (left) notice = { ...notice, body: `${notice.body} ${left}` };
  }
  try {
    if (run.cut) io.cut(null);
  } catch {}
  try {
    io.notify(notice);
  } catch {}
  return { moved: run.moved !== null };
}

async function move(request, io, run) {
  const space = io.spaces().find((candidate) => candidate.tabs.some((tab) => tab.id === request.tab));
  if (!space) return refused(REASONS.gone());
  if (space.machine != null) return refused(REASONS.remote());
  run.home = space.id;
  const tab = space.tabs.find((candidate) => candidate.id === request.tab);
  const root = await io.tree(tab.id);
  const all = leaves(root);
  const blocks = request.only ? all.filter((block) => block.content?.terminal === request.only) : all;
  if (blocks.length === 0) return refused(REASONS.gone());
  const alone = blocks.length === all.length;

  const parts = [];
  for (const [index, block] of blocks.entries()) {
    const where = all.length === 1 ? "this tab" : request.only ? "this pane" : `pane ${index + 1}`;
    const part = await readPane(block, where, io);
    if (part.reason) return refused(part.reason);
    if (request.only && part.kind !== "claude") return refused(REASONS.ended(where));
    if (request.session && part.session !== request.session) return refused(REASONS.changed(where));
    parts.push(part);
  }

  const from = parts.find((part) => part.cwd)?.cwd ?? space.folder;
  const text = await io.worktrees(from);
  const checkouts = text ? parseWorktrees(text) : [];
  const source = checkoutOf(from, checkouts);
  if (!source) return refused(REASONS.repo());
  const target = checkouts.find((checkout) => checkout.path === request.to);
  if (!target) return refused(REASONS.target());
  if (request.toSpace === space.id || (request.toSpace == null && target === source)) return refused(REASONS.same());
  run.place = target.branch ?? nameOf(target.path);

  const note = target.path === source.path ? null : movedNote({ from: source.path, fromBranch: source.branch, to: target.path, toBranch: target.branch });
  for (const part of parts) {
    if (part.kind === "mod") continue;
    const folder = matchingFolder(part.cwd, source.path, target.path);
    part.launch = { folder: (await io.exists(folder)) ? folder : target.path };
    if (part.kind !== "claude") continue;
    part.launch.argv = part.fresh ? freshArgv({ args: part.args, prompt: request.prompt, config: part.config }) : resumeArgv({ session: part.session, args: part.args, note, prompt: request.prompt, config: part.config });
    if (!part.launch.argv) return refused(REASONS.session(part.where));
  }

  let sheltered = false;
  for (const claude of parts.filter((part) => part.kind === "claude")) {
    const now = await readPane(claude.block, claude.where, io);
    const reason = now.reason ?? (now.pid === claude.pid && now.session === claude.session ? null : REASONS.session(claude.where));
    if (reason) return run.ended.length > 0 ? failed(reason, run) : refused(reason);
    if (alone && claude.own && !sheltered && io.spaces().find((candidate) => candidate.id === space.id)?.tabs.length === 1) {
      await io.act("tab.new", { space: space.id, folder: source.path });
      sheltered = true;
    }
    keepCut(run, io, claude);
    if (!(await ended(claude.pid, io))) return failed(`Claude in ${claude.where} didn't exit, so nothing moved.`, run);
    run.ended.push(claude);
  }

  const live = io.spaces().filter((candidate) => candidate.machine == null);
  let into = live.find((candidate) => candidate.id === request.toSpace)?.id;
  into ??= live.find((candidate) => candidate.id !== space.id && within(candidate, io.panes(), io.places?.() ?? {}, checkouts, target))?.id;
  let extra = null;
  if (!into) {
    const label = target.main ? null : spaceName(target.branch);
    const made = await io.act("space.new", label ? { folder: target.path, name: label } : { folder: target.path });
    into = made.space;
    extra = made.tab;
    run.opened = { id: into, name: label ?? nameOf(target.path) };
  }

  const name = alone && tab.named ? tab.name : null;
  const made = [];
  for (const step of alone ? splitSteps(root) : [{ leaf: 0, from: null, direction: null }]) {
    const part = parts[step.leaf];
    if (step.from === null) {
      const args = { space: into, ...part.launch };
      if (name) args.name = name;
      made[step.leaf] = await launch("tab.new", args, part, run, io);
    } else if (part.kind === "mod") {
      made[step.leaf] = await launch("pane.split", { direction: step.direction, pane: await paneOf(made[step.from], io), ...part.launch }, part, run, io);
    } else {
      await io.act("pane.focus", { pane: await paneOf(made[step.from], io) });
      made[step.leaf] = await launch("terminal.open", { place: step.direction, ...part.launch }, part, run, io);
    }
  }

  run.moved = `${name ?? "The tab"} is now in ${run.place}`;
  if (extra) await io.act("tab.close", { id: extra, confirmed: true });
  const old = io.spaces().find((candidate) => candidate.id === space.id);
  if (!alone) {
    const left = io.panes().find((candidate) => candidate.terminal === request.only);
    if (left) await io.act("pane.close", { pane: left.pane });
  } else if (old?.tabs.some((candidate) => candidate.id === tab.id)) {
    if (old.tabs.length === 1 && !sheltered) await io.act("tab.new", { space: space.id, folder: source.path });
    await io.act("tab.close", { id: tab.id, confirmed: true });
  }
  if (request.follow === false) await restore(request.back, io);
  else {
    await io.act("space.select", { id: into });
    await io.act("tab.select", { id: made[0].tab });
  }
  const silent = await notRunning(run.ended.filter((claude) => !claude.fresh && claude.terminal), io);
  if (silent.length > 0) return didntStart(silent, into, run);
  const notice = { title: `Moved to ${run.place}`, level: "success", timeout: 4000 };
  if (run.ended.some((claude) => claude.fresh)) return { ...notice, body: "Claude had no conversation yet, so a new one started." };
  return run.ended.length > 0 ? { ...notice, body: "Claude's background jobs ended." } : notice;
}

async function restore(view, io) {
  const space = io.spaces().find((candidate) => candidate.id === view?.space);
  if (!space) return;
  await io.act("space.select", { id: space.id });
  if (space.tabs.some((candidate) => candidate.id === view.tab)) await io.act("tab.select", { id: view.tab });
}

async function readPane(block, where, io) {
  const address = block.content?.terminal;
  if (!address) return { kind: "mod", where, launch: { mod: block.content?.mod, props: block.content?.props } };
  const info = await io.get(address);
  if (!info) return { reason: REASONS.gone() };
  if (claudeInFront(info)) {
    if (info.parent != null) return { reason: REASONS.subagent(where) };
    const state = info.status?.state;
    if (state === "working" || state === "blocked") return { reason: REASONS[state](where) };
    if (io.terminals().some((terminal) => terminal.parent === address && terminal.state === "live")) return { reason: REASONS.subagents(where) };
    const box = promptBox(await io.screen(address));
    if (box?.text && isDraft(box, await io.cursor(address))) return { reason: REASONS.draft(where, box.text) };
    const pid = info.foreground.pid;
    const config = await io.config(pid, info.argv);
    const found = await io.session(pid, config);
    if (!found) return { reason: REASONS.session(where) };
    const fresh = !(await io.transcript(found.session, found.cwd, config));
    return { kind: "claude", block, address, where, pid, own: info.pid === pid, session: found.session, cwd: found.cwd, config, fresh, args: keepArgs(info.foreground.argv ?? [], found.cwd) };
  }
  if (atShell(info)) return { kind: "shell", where, cwd: info.cwd ?? info.foreground?.cwd ?? null };
  const pane = io.panes().find((candidate) => candidate.terminal === address);
  return { reason: REASONS.busy(pane?.program?.name ?? nameOf(info.foreground.argv?.[0] ?? ""), where) };
}

async function launch(name, args, part, run, io) {
  try {
    const made = await io.act(name, args);
    if (part.kind === "claude") {
      run.started.add(part);
      part.terminal = made.terminal ?? null;
      keepCut(run, io);
    }
    return made;
  } catch (error) {
    if (part.kind === "claude") (resumed(part, io) ? run.started : run.unsure).add(part);
    throw error;
  }
}

function resumed(claude, io) {
  try {
    return io.terminals().some((terminal) => terminal.address !== claude.address && runsSession(terminal, claude.session));
  } catch {
    return false;
  }
}

async function notRunning(claudes, io) {
  const start = io.now();
  let waiting = claudes;
  for (;;) {
    const shown = [];
    for (const claude of waiting) shown.push(frontRunsSession(await io.get(claude.terminal), claude.session));
    waiting = waiting.filter((_claude, index) => !shown[index]);
    if (waiting.length === 0 || io.now() - start >= RUN_WAIT) return waiting;
    await io.sleep(POLL);
  }
}

function didntStart(claudes, into, run) {
  const { text, action } = byHand(claudes.map((claude) => ({ ...claude, cwd: claude.launch.folder })), into);
  return { title: "Moved the tab, but Claude didn't start", body: `${run.moved}. ${text}`, level: "error", action };
}

async function ended(pid, io) {
  await io.signal(pid);
  const start = io.now();
  while (await io.alive(pid)) {
    if (io.now() - start >= END_WAIT) return false;
    await io.sleep(POLL);
  }
  return true;
}

function within(space, panes, places, checkouts, target) {
  const place = placeOf(space, panes, places);
  return place !== null && checkoutOf(place, checkouts) === target;
}

async function paneOf(made, io) {
  if (made.pane) return made.pane;
  const start = io.now();
  for (;;) {
    const pane = io.panes().find((candidate) => (made.terminal ? candidate.terminal === made.terminal : candidate.tab === made.tab));
    if (pane) return pane.pane;
    if (io.now() - start >= PANE_WAIT) throw new Error("The new pane didn't show up");
    await io.sleep(POLL);
  }
}

async function closeOpened(run, io) {
  const opened = run.opened;
  if (!opened?.id) return null;
  if (run.started.size === 0 && run.unsure.size === 0) {
    try {
      await io.act("space.close", { id: opened.id, confirmed: true });
      return null;
    } catch {}
  }
  let name = opened.name;
  try {
    name = io.spaces().find((candidate) => candidate.id === opened.id)?.name ?? name;
  } catch {}
  return `${name} was left open.`;
}

function refused(body) {
  return { title: REFUSED, body, level: "warning" };
}

function failed(message, run) {
  const offered = run.ended.filter((claude) => !run.started.has(claude) && !run.unsure.has(claude));
  const unsure = [...run.unsure].map((claude) => `Claude from ${claude.where} may already be running in ${run.place}.`);
  const notice = { title: "Couldn't move the tab", body: [message, ...unsure].join(" "), level: "error" };
  if (offered.length === 0) return notice;
  const { text, action } = byHand(offered, run.home);
  return { ...notice, body: `${notice.body} ${text}`, action };
}

function keepCut(run, io, ending = null) {
  const claudes = [...run.ended, ...(ending ? [ending] : [])].filter((claude) => !run.started.has(claude));
  run.cut = true;
  io.cut(claudes.length > 0 ? cutRecord({ id: run.id, at: io.now(), home: run.home, place: run.place, claudes }) : null);
}

function bare(text) {
  return text.replace(/[.!?]+$/, "");
}
