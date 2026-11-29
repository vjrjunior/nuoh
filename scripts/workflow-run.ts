import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import {
  activeIn,
  agentMessage,
  agentRoot,
  agentTerminal,
  branchName,
  cap,
  commentPath,
  ENTRIES,
  current,
  epochOf,
  evaluate,
  FINAL,
  fill,
  graphOf,
  givenPath,
  givesOf,
  folderOfKey,
  isRepoKey,
  isWorkflowKey,
  isWorkflowName,
  parseRunId,
  runBase,
  latest,
  loopKey,
  loopsExhausted,
  loopsTaken,
  MAX_PARALLEL,
  nodeInputs,
  nodeKind,
  parseWorkflow,
  readAnswer,
  readyNodes,
  resolveInputs,
  retryMessage,
  reuseFor,
  runSummary,
  scopeOf,
  takeLoop,
  waitingAt,
  warnings,
  worktreeFolder,
} from "../lib/workflow.js";

export type Dirs = { workflows: string; runs: string };
export type Status = "idle" | "working" | "blocked" | "done" | "error";
export type Terminal = { address: string; state: string; turn: number; reported: boolean; status: string | null; labels: Record<string, string>; argv: string[] };
export type Space = { id: string; name: string; folder: string; machine: string | null };

export type Io = {
  now(): number;
  sleep(ms: number): Promise<void>;
  print(text: string): void;
  report(status: Status): void;
  get(address: string): Promise<Terminal | null>;
  start(options: { argv: string[]; cwd: string; labels: Record<string, string>; child: boolean }): Promise<string>;
  send(address: string, text: string): Promise<void>;
  waitTurn(address: string): Promise<void>;
  waitChildren(address: string): Promise<boolean>;
  screen(address: string, lines: number): Promise<string>;
  spawn(argv: string[], cwd: string, timeoutMs: number | null, input?: string): Promise<{ exit: number; output: string }>;
  home(): string;
  appHome(): string;
  git(args: string[], cwd: string): Promise<{ code: number; stdout: string; stderr: string }>;
  exists(path: string): boolean;
  worktreesDir(): string;
  targets(): Promise<{ name: string; label: string; argv: string[]; dir: string | null }[]>;
  act(name: string, args: Record<string, unknown>): Promise<unknown>;
  spaces(): Promise<Space[]>;
  input(): string | null;
  enter(): Promise<string | null>;
  self(): string | null;
  runner(id: string, runs: string): string[];
};

export type Record_ = {
  id: string;
  attempt: number;
  epoch: number;
  status: string;
  started: number;
  ended?: number;
  terminal?: string;
  turn?: number;
  sent?: boolean;
  output?: string;
  exit?: number;
  fields?: Record<string, unknown>;
  file?: string;
  gives?: string;
  image?: string;
  error?: string;
  reused?: boolean;
};

export type Worktree = { path: string; branch: string; base: string; repo: string; space: string; removed?: number };

export type Run = {
  id: string;
  workflow: string;
  number: number;
  dir: string;
  definition: any;
  inputs: Record<string, string>;
  space: string;
  folder: string;
  tab: string | null;
  runner: string | null;
  status: string;
  epoch: Record<string, number>;
  loops: Record<string, number>;
  only?: string;
  file?: string;
  trigger?: string;
  event?: Record<string, unknown>;
  worktree?: Worktree;
  steps: Record_[];
  created: number;
  ended?: number;
  error?: string;
};

export const READY_MS = 120_000;
export const POLL_MS = 1000;
export const SCREEN_MS = 5000;
export const STARTING_MS = 30_000;
export const RENAME_TRIES = 10;
export const COMMENT_MS = 60_000;
export type Notice = { id: string; title: string; body: string; level: string; node: string; at: number };
const TRUST = /trust (this|the files in this) folder|do you trust/i;
const STOP_LINES = ["s", "stop"];

class Stopped extends Error {}

export class Busy extends Error {}

export class Untrusted extends Error {}

export function typed(line: string | null): string | null {
  return line === null ? null : line.replace(/<\/?hc\b[^>]*>/g, "").trim().toLowerCase();
}

export function workflowFile(dirs: Dirs, key: string): string {
  return join(dirs.workflows, `${key}.json`);
}

export function folders(dirs: Dirs): string[] {
  if (!existsSync(dirs.workflows)) return [];
  return readdirSync(dirs.workflows, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && isWorkflowName(entry.name))
    .map((entry) => entry.name)
    .sort();
}

export function ownKeys(dirs: Dirs): string[] {
  if (!existsSync(dirs.workflows)) return [];
  const json = (dir: string) => readdirSync(dir).filter((file) => file.endsWith(".json") && isWorkflowName(file.slice(0, -5))).map((file) => file.slice(0, -5)).sort();
  return [...json(dirs.workflows), ...folders(dirs).flatMap((folder) => json(join(dirs.workflows, folder)).map((name) => `${folder}/${name}`))];
}

export function loadWorkflow(dirs: Dirs, key: string, file?: string) {
  if (!isWorkflowKey(key)) return { ok: false, problems: [`"${key}" is not a workflow name`] };
  const path = file ?? (isRepoKey(key) ? listRuns(dirs, key).find((run) => run.file)?.file : workflowFile(dirs, key));
  if (!path) return { ok: false, problems: [`give the file of ${key} with --file`] };
  if (!existsSync(path)) return { ok: false, problems: [`no workflow ${path}`] };
  return parseWorkflow(readFileSync(path, "utf8"));
}

export function listWorkflows(dirs: Dirs) {
  return ownKeys(dirs).map((name) => {
    const parsed: any = loadWorkflow(dirs, name);
    const base = { name, folder: folderOfKey(name), file: workflowFile(dirs, name) };
    return parsed.ok
      ? { ...base, title: parsed.workflow.title ?? name, about: parsed.workflow.about ?? "", workflow: parsed.workflow, problems: [], warnings: warnings(parsed.workflow) }
      : { ...base, title: name, about: "", workflow: null, problems: parsed.problems, warnings: [] };
  });
}

export function runFile(dirs: Dirs, id: string): string {
  return join(dirs.runs, id, "run.json");
}

export function loadRun(dirs: Dirs, id: string): Run {
  if (!parseRunId(id)) throw new Error(`"${id}" is not a run id`);
  const file = runFile(dirs, id);
  if (!existsSync(file)) throw new Error(`no run ${id}`);
  return JSON.parse(readFileSync(file, "utf8"));
}

export function saveRun(dirs: Dirs, run: Run): void {
  const file = runFile(dirs, run.id);
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(run, null, 2)}\n`);
  renameSync(temp, file);
}

export function listRuns(dirs: Dirs, workflow?: string): Run[] {
  if (!existsSync(dirs.runs)) return [];
  return readdirSync(dirs.runs)
    .filter((id) => existsSync(runFile(dirs, id)))
    .flatMap((id) => {
      try {
        return [loadRun(dirs, id)];
      } catch {
        return [];
      }
    })
    .filter((run) => !workflow || run.workflow === workflow)
    .sort((a, b) => b.created - a.created || b.number - a.number);
}

function decisionFile(dirs: Dirs, id: string): string {
  return join(dirs.runs, id, "decision.json");
}

export function decide(dirs: Dirs, id: string, action: "approve" | "reject" | "stop", now: number, node?: string): void {
  const run = loadRun(dirs, id);
  if (FINAL.includes(run.status)) throw new Error(`run ${id} is already ${run.status}`);
  if (action !== "stop") {
    const gates = waitingAt(run).filter((entry) => entry.status === "approval").map((entry) => entry.id);
    if (gates.length === 0) throw new Error(`run ${id} waits for no approval`);
    if (node && !gates.includes(node)) throw new Error(`run ${id} doesn't wait at ${node}: it waits at ${gates.join(", ")}`);
    if (!node && gates.length > 1) throw new Error(`run ${id} waits at ${gates.join(" and ")}: pass --node`);
  }
  writeFileSync(decisionFile(dirs, id), `${JSON.stringify({ action, node: node ?? null, at: now })}\n`);
}

function takeDecision(dirs: Dirs, id: string): { action: string; node: string | null } | null {
  const file = decisionFile(dirs, id);
  if (!existsSync(file)) return null;
  try {
    const value = JSON.parse(readFileSync(file, "utf8"));
    return value?.action ? { action: value.action, node: value.node ?? null } : null;
  } catch {
    return null;
  } finally {
    rmSync(file, { force: true });
  }
}

function nextNumber(dirs: Dirs, key: string): number {
  if (!existsSync(dirs.runs)) return 1;
  const prefix = `${runBase(key)}-`;
  const numbers = readdirSync(dirs.runs)
    .filter((id) => id.startsWith(prefix) && /^\d+$/.test(id.slice(prefix.length)))
    .map((id) => Number(id.slice(prefix.length)));
  return Math.max(0, ...numbers) + 1;
}

function makeRunDir(dirs: Dirs, name: string): { id: string; number: number; dir: string } {
  mkdirSync(dirs.runs, { recursive: true });
  for (let number = nextNumber(dirs, name); ; number += 1) {
    const id = `${runBase(name)}-${number}`;
    const dir = join(dirs.runs, id);
    try {
      mkdirSync(dir);
      return { id, number, dir };
    } catch (error: any) {
      if (error?.code !== "EEXIST") throw error;
    }
  }
}

function newTab(): string {
  return `tb${crypto.randomUUID().replaceAll("-", "")}`;
}

async function whereToRun(io: Io, space: string | undefined): Promise<Space> {
  let id = space;
  if (!id) {
    const self = io.self();
    const info = self ? await io.get(self) : null;
    id = info?.labels?.["herdr.space"];
    if (!id) throw new Error("this terminal is in no Herdr space: pass --space <id>");
  }
  const found = (await io.spaces()).find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no space ${id}`);
  if (found.machine) throw new Error(`space ${found.name} is on ${found.machine}: workflows run on this computer only`);
  return found;
}

async function launch(io: Io, dirs: Dirs, run: Run): Promise<string> {
  return io.start({ argv: io.runner(run.id, dirs.runs), cwd: run.folder, labels: { "herdr.space": run.space, "herdr.tab": run.tab ?? newTab(), "nuoh.workflow": run.id }, child: false });
}

export type StartOptions = { space?: string; from?: string; only?: string; previous?: Run | null; trigger?: string; event?: Record<string, unknown>; file?: string };

function sameFolder(a: string, b: string): boolean {
  return a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
}

async function spaceAt(io: Io, folder: string): Promise<Space> {
  const local = (await io.spaces()).filter((space) => !space.machine);
  const found = local.find((space) => sameFolder(space.folder ?? "", folder));
  if (found) return found;
  const made = (await io.act("space.new", { folder, focus: false })) as { space?: string } | null;
  const id = made?.space;
  if (!id) throw new Error(`could not open a space in ${folder}`);
  return { id, name: folder.split("/").pop() ?? folder, folder, machine: null };
}

export function eventText(event: Record<string, unknown> | undefined): Record<string, string> {
  return Object.fromEntries(Object.entries(event ?? {}).map(([key, value]) => [key, typeof value === "string" ? value : JSON.stringify(value)]));
}

export async function startRun(io: Io, dirs: Dirs, name: string, given: Record<string, string>, options: StartOptions = {}): Promise<Run> {
  const file = options.file ?? options.previous?.file ?? (isRepoKey(name) ? loadedFile(dirs, name) : undefined);
  const parsed: any = loadWorkflow(dirs, name, file);
  if (!parsed.ok) throw new Error(`${name}: ${parsed.problems.join("; ")}`);
  const workflow = parsed.workflow;
  if (isRepoKey(name)) {
    const { isTrusted, repoProblems } = await import("./workflow-sources");
    const problems = repoProblems(workflow);
    if (problems.length) throw new Error(`${name}: ${problems.join("; ")}`);
    if (!isTrusted(dirs, file as string)) throw new Untrusted(`${file} is a workflow its repository keeps, and you haven't trusted it, or it changed since: read it, then run workflow trust --file ${file}`);
  }
  const { from, only, trigger } = options;
  if (from && only) throw new Error("give --from or --only, not both");
  const entry = trigger ? workflow.nodes.find((node: any) => node.id === trigger) : null;
  if (trigger && (!entry || !ENTRIES.includes(nodeKind(entry) ?? ""))) throw new Error(`${name} has no trigger "${trigger}"`);
  if (entry && nodeKind(entry) !== "start" && !entry.overlap) {
    for (const going of listRuns(dirs, name).filter((one) => one.trigger === trigger && !FINAL.includes(one.status))) {
      const fresh = going.status === "starting" && io.now() - going.created < STARTING_MS;
      if (fresh || (await runnerAlive(io, going))) throw new Busy(`run ${going.id}, started by ${trigger}, is still going`);
    }
  }
  const previous = options.previous !== undefined ? options.previous : from || only ? (listRuns(dirs, name)[0] ?? null) : null;
  const triggered = entry && nodeKind(entry) !== "start" ? { ...(entry.inputs ?? {}), ...given } : given;
  const { inputs, problems } = resolveInputs(workflow, previous && Object.keys(triggered).length === 0 ? previous.inputs : triggered);
  if (problems.length) throw new Error(problems.join("; "));
  const reused = from || only ? reuseFor(previous, workflow, { from, only }) : { steps: [], problems: [] };
  if (reused.problems.length) throw new Error(reused.problems.join("; "));
  const where =
    entry && nodeKind(entry) !== "start" && !options.space
      ? await spaceAt(io, expandHome(entry.folder, io.home()))
      : previous && !options.space
        ? { id: previous.space, folder: previous.folder }
        : await whereToRun(io, options.space);
  if (!io.exists(where.folder)) throw new Error(`${"name" in where ? `space ${where.name}` : "the last run"} starts in ${where.folder}, which no longer exists: pick another space`);
  const made = makeRunDir(dirs, name);
  let place = { space: where.id, folder: where.folder, worktree: undefined as Worktree | undefined };
  const kept = previous?.worktree && !previous.worktree.removed && io.exists(previous.worktree.path) ? previous.worktree : null;
  if (workflow.worktree && kept && previous) place = { space: previous.space, folder: previous.folder, worktree: kept };
  else if (workflow.worktree) {
    try {
      place = await makeWorktree(io, workflow, { workflow: name, number: made.number, inputs }, where.folder);
    } catch (error) {
      rmSync(made.dir, { recursive: true, force: true });
      throw error;
    }
  }
  const run: Run = {
    id: made.id,
    workflow: name,
    number: made.number,
    dir: made.dir,
    definition: workflow,
    inputs,
    space: place.space,
    folder: place.folder,
    ...(place.worktree ? { worktree: place.worktree } : {}),
    tab: newTab(),
    runner: null,
    status: "starting",
    epoch: {},
    loops: {},
    ...(only ? { only } : {}),
    ...(isRepoKey(name) && file ? { file } : {}),
    ...(trigger ? { trigger } : {}),
    ...(trigger && options.event ? { event: capEvent(options.event) } : {}),
    steps: reused.steps as Record_[],
    created: io.now(),
  };
  saveRun(dirs, run);
  try {
    await launch(io, dirs, run);
  } catch (error) {
    if (run.worktree) saveRun(dirs, { ...run, status: "failed", error: error instanceof Error ? error.message : String(error) });
    else rmSync(made.dir, { recursive: true, force: true });
    throw error;
  }
  return run;
}

async function git(io: Io, args: string[], cwd: string, what: string): Promise<string> {
  const result = await io.git(args, cwd);
  if (result.code !== 0) throw new Error(`${what}: ${(result.stderr || result.stdout).trim().split("\n").at(-1) || `git ${args[0]} failed`}`);
  return result.stdout.trim();
}

async function makeWorktree(io: Io, workflow: any, run: { workflow: string; number: number; inputs: Record<string, string> }, folder: string): Promise<{ space: string; folder: string; worktree: Worktree }> {
  const top = await git(io, ["rev-parse", "--show-toplevel"], folder, `${folder} is not in a git repository, so the run can't have a worktree`);
  const prefix = (await git(io, ["rev-parse", "--show-prefix"], folder, "git rev-parse")).replace(/\/+$/, "");
  const common = await git(io, ["rev-parse", "--path-format=absolute", "--git-common-dir"], folder, "git rev-parse");
  const main = common.replace(/\/\.git\/?$/, "");
  const repo = main.split("/").pop() || "repo";
  const base = await git(io, ["rev-parse", "HEAD"], top, "git rev-parse HEAD");
  const branch = branchName(workflow, run);
  const path = worktreeFolder(io.worktreesDir(), repo, branch);
  if (io.exists(path)) throw new Error(`${path} already exists: change the worktree's branch name`);
  await git(io, ["-c", "core.hooksPath=/dev/null", "worktree", "add", "-b", branch, path, base], top, `could not make the worktree ${branch}`);
  const inside = prefix ? `${path}/${prefix}` : path;
  try {
    const made = (await io.act("space.new", { folder: inside, focus: false })) as { space?: string } | null;
    if (!made?.space) throw new Error(`could not open a space in ${inside}`);
    return { space: made.space, folder: inside, worktree: { path, branch, base, repo: main, space: made.space } };
  } catch (error) {
    await io.git(["worktree", "remove", path], top);
    await io.git(["branch", "-D", branch], top);
    throw error;
  }
}

export async function cleanupRun(io: Io, dirs: Dirs, id: string): Promise<string> {
  const run = loadRun(dirs, id);
  const tree = run.worktree;
  if (!tree) throw new Error(`run ${id} has no worktree`);
  if (tree.removed) return `${tree.path} was already removed`;
  if (!FINAL.includes(run.status)) throw new Error(`run ${id} is still going: stop it first`);
  const sharing = listRuns(dirs, run.workflow).filter((one) => one.worktree?.path === tree.path && !one.worktree.removed);
  const going = sharing.find((one) => one.id !== id && !FINAL.includes(one.status) && one.status !== "interrupted");
  if (going) throw new Error(`run ${going.id} still works in ${tree.path}: stop it first`);
  const markRemoved = () => {
    for (const one of sharing) saveRun(dirs, { ...loadRun(dirs, one.id), worktree: { ...(one.worktree as Worktree), removed: io.now() } });
  };
  if (!io.exists(tree.path)) {
    markRemoved();
    return `${tree.path} was already removed`;
  }
  const changes = (await git(io, ["status", "--porcelain"], tree.path, "git status")).split("\n").filter(Boolean);
  if (changes.length) throw new Error(`Commit or drop the changes in ${tree.path} first: ${changes.length} ${changes.length === 1 ? "file" : "files"} changed`);
  const own = (await git(io, ["rev-list", tree.branch, "--not", `--exclude=${tree.branch}`, "--branches", "--remotes"], tree.path, "git rev-list")).split("\n").filter(Boolean);
  if (own.length) throw new Error(`Push or merge ${tree.branch} first: it has ${own.length} ${own.length === 1 ? "commit" : "commits"} no other branch has`);
  const others = (await io.spaces()).filter((space) => space.id !== tree.space && !space.machine && space.folder && (space.folder === tree.path || space.folder.startsWith(`${tree.path}/`)));
  if (others.length) throw new Error(`Another space shows ${tree.path} (${others.map((space) => space.name).join(", ")}): close it first`);
  const tip = await git(io, ["rev-parse", `refs/heads/${tree.branch}`], tree.repo, "git rev-parse");
  await git(io, ["worktree", "remove", tree.path], tree.repo, `could not remove ${tree.path}`);
  await git(io, ["update-ref", "-d", `refs/heads/${tree.branch}`, tip], tree.repo, `could not delete ${tree.branch}`);
  markRemoved();
  await io.act("space.close", { id: tree.space, confirmed: true }).catch(() => null);
  return `removed ${tree.path} and ${tree.branch}`;
}

function loadedFile(dirs: Dirs, key: string): string | undefined {
  return listRuns(dirs, key).find((run) => run.file)?.file;
}

async function going(io: Io, dirs: Dirs, key: string): Promise<Run | null> {
  for (const run of listRuns(dirs, key).filter((one) => !FINAL.includes(one.status))) {
    const fresh = run.status === "starting" && io.now() - run.created < STARTING_MS;
    if (fresh || (await runnerAlive(io, run))) return run;
  }
  return null;
}

export function makeFolder(dirs: Dirs, name: string): string {
  if (!isWorkflowName(name)) throw new Error(`"${name}" can't name a folder: use letters, digits, - and _`);
  const path = join(dirs.workflows, name);
  if (existsSync(join(dirs.workflows, `${name}.json`))) throw new Error(`a workflow is already called ${name}`);
  mkdirSync(path, { recursive: true });
  return path;
}

export const VERSIONS_KEPT = 50;
export type Version = { at: number; why: string; text: string };

export function versionsDir(dirs: Dirs, key: string): string {
  return join(dirname(dirs.runs), "workflow-versions", runBase(key));
}

export function listVersions(dirs: Dirs, key: string): (Version & { file: string })[] {
  const dir = versionsDir(dirs, key);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => /^\d+\.json$/.test(file))
    .flatMap((file) => {
      try {
        const value = JSON.parse(readFileSync(join(dir, file), "utf8"));
        return typeof value?.text === "string" ? [{ at: Number(value.at) || Number(file.slice(0, -5)), why: String(value.why ?? ""), text: value.text, file: join(dir, file) }] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.at - a.at);
}

export function keepVersion(dirs: Dirs, key: string, why: string, now: number, file?: string): Version | null {
  const path = file ?? workflowFile(dirs, key);
  if (!existsSync(path)) throw new Error(`no workflow ${path}`);
  const text = readFileSync(path, "utf8");
  const versions = listVersions(dirs, key);
  if (versions[0]?.text === text) return null;
  const dir = versionsDir(dirs, key);
  mkdirSync(dir, { recursive: true });
  let at = now;
  while (existsSync(join(dir, `${at}.json`))) at += 1;
  const version = { at, why, text };
  writeFileSync(join(dir, `${at}.json`), `${JSON.stringify(version)}\n`);
  for (const old of [version, ...versions].slice(VERSIONS_KEPT)) if ("file" in old) rmSync(old.file as string, { force: true });
  return version;
}

export async function moveWorkflow(io: Io, dirs: Dirs, from: string, to: string): Promise<string> {
  if (isRepoKey(from) || isRepoKey(to)) throw new Error("a repository's workflow stays in its repository");
  if (!isWorkflowKey(from) || !isWorkflowKey(to)) throw new Error(`"${isWorkflowKey(from) ? to : from}" is not a workflow name`);
  const source = workflowFile(dirs, from);
  const target = workflowFile(dirs, to);
  if (!existsSync(source)) throw new Error(`no workflow ${source}`);
  if (from === to) return to;
  if (existsSync(target)) throw new Error(`${to} already exists`);
  const busy = await going(io, dirs, from);
  if (busy) throw new Error(`run ${busy.id} still goes: wait for it or stop it, then move ${from}`);
  const folder = folderOfKey(to);
  if (folder) makeFolder(dirs, folder);
  renameSync(source, target);
  if (existsSync(versionsDir(dirs, from)) && !existsSync(versionsDir(dirs, to))) renameSync(versionsDir(dirs, from), versionsDir(dirs, to));
  for (const run of listRuns(dirs, from)) {
    const id = `${runBase(to)}-${run.number}`;
    const dir = join(dirs.runs, id);
    if (existsSync(dir)) continue;
    renameSync(run.dir, dir);
    const moved: Run = { ...run, id, workflow: to, dir, steps: run.steps.map((record) => (record.file?.startsWith(`${run.dir}/`) ? { ...record, file: join(dir, record.file.slice(run.dir.length + 1)) } : record)) };
    saveRun(dirs, moved);
  }
  return to;
}

export async function runnerAlive(io: Io, run: Run): Promise<boolean> {
  if (!run.runner) return false;
  const info = await io.get(run.runner);
  return info?.state === "live" && info.labels?.["nuoh.workflow"] === run.id;
}

export async function retryRun(io: Io, dirs: Dirs, id: string, from?: string): Promise<Run> {
  const previous = loadRun(dirs, id);
  if (!FINAL.includes(previous.status) && (await runnerAlive(io, previous))) throw new Error(`run ${id} is still going: stop it first`);
  const broken = previous.steps.findLast((record) => ["failed", "stopped", "interrupted", "running", "approval"].includes(record.status));
  const start = from ?? broken?.id;
  if (!start) throw new Error(`run ${id} has no step to start from: pass --from <step>`);
  return startRun(io, dirs, previous.workflow, {}, { from: start, previous });
}

export async function resumeRun(io: Io, dirs: Dirs, id: string): Promise<Run> {
  const run = loadRun(dirs, id);
  if (FINAL.includes(run.status)) throw new Error(`run ${id} is already ${run.status}`);
  if (await runnerAlive(io, run)) throw new Error(`run ${id} is still going in ${run.runner}`);
  await launch(io, dirs, run);
  return run;
}

export async function summaries(io: Io, dirs: Dirs, workflow?: string) {
  const runs = listRuns(dirs, workflow);
  return Promise.all(
    runs.map(async (run) => {
      const summary = runSummary(run);
      const fresh = run.status === "starting" && io.now() - run.created < STARTING_MS;
      if (!FINAL.includes(run.status) && !fresh && !(await runnerAlive(io, run))) return { ...summary, status: "interrupted" };
      return summary;
    }),
  );
}

function capEvent(event: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(event).map(([key, value]) => [key, typeof value === "string" ? cap(value) : value]));
}

function expandHome(path: string, home: string): string {
  return path === "~" ? home : path.startsWith("~/") ? join(home, path.slice(2)) : path;
}

export function noticesFile(dir: string): string {
  return join(dir, "notices.json");
}

export function readNotices(dir: string): Notice[] {
  try {
    const value = JSON.parse(readFileSync(noticesFile(dir), "utf8"));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function lastLine(text: string): string {
  return (
    text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .at(-1) ?? ""
  );
}

export class Runner {
  private run: Run;
  private graph: any;
  private tasks = new Map<string, Promise<void>>();
  private gates = new Map<string, (decision: string) => void>();
  private stopping: string | null = null;
  private failure: string | null = null;
  private closed = false;
  private shownStatus: string | null = null;

  constructor(
    private io: Io,
    private dirs: Dirs,
    id: string,
  ) {
    this.run = loadRun(dirs, id);
    this.run.epoch ??= {};
    this.run.loops ??= {};
    this.graph = graphOf(this.run.definition);
  }

  private save(): void {
    if (!this.closed) saveRun(this.dirs, this.run);
  }

  private log(text: string): void {
    this.io.print(text);
  }

  private now(): number {
    return this.io.now();
  }

  private async live(address: string): Promise<boolean> {
    return (await this.io.get(address))?.state === "live";
  }

  private attempts(id: string): number {
    return this.run.steps.filter((record) => record.id === id && !record.reused).length;
  }

  private record(id: string, status: string): Record_ {
    const record: Record_ = { id, attempt: this.attempts(id) + 1, epoch: epochOf(this.run, id), status, started: this.now() };
    this.run.steps.push(record);
    return record;
  }

  private async nameTab(tab: string, name: string): Promise<void> {
    for (let tries = 1; tries <= RENAME_TRIES; tries += 1) {
      try {
        await this.io.act("tab.rename", { id: tab, name });
        return;
      } catch {
        await this.io.sleep(POLL_MS / 2);
      }
    }
  }

  private status(): void {
    const waiting = this.gates.size > 0;
    const next = waiting ? "approval" : "running";
    if (this.run.status !== next) {
      this.run.status = next;
      this.save();
    }
    if (this.shownStatus !== next) {
      this.shownStatus = next;
      this.io.report(waiting ? "blocked" : "working");
    }
  }

  private poll(): void {
    const decision = takeDecision(this.dirs, this.run.id);
    const line = typed(this.io.input());
    const choices: { action: string; node: string | null }[] = [];
    if (decision) choices.push(decision);
    if (line) {
      const [word, node] = line.split(/\s+/);
      if (STOP_LINES.includes(word)) choices.push({ action: "stop", node: null });
      else if (["a", "approve"].includes(word)) choices.push({ action: "approve", node: node ?? null });
      else if (["r", "reject"].includes(word)) choices.push({ action: "reject", node: node ?? null });
    }
    for (const choice of choices) {
      if (choice.action === "stop") {
        this.stopping ??= "stopped";
        continue;
      }
      const gates = [...this.gates.keys()];
      const target = choice.node ?? (gates.length === 1 ? gates[0] : null);
      if (!target || !this.gates.has(target)) {
        this.log(gates.length > 1 ? `  Several steps wait: type a or r with the step, as in "a ${gates[0]}".` : "  Nothing waits for an answer.");
        continue;
      }
      this.gates.get(target)?.(choice.action);
    }
  }

  async execute(): Promise<Run> {
    const run = this.run;
    if (FINAL.includes(run.status)) return run;
    run.runner = this.io.self();
    if (run.status === "starting") run.status = "running";
    this.save();
    if (run.tab) await this.nameTab(run.tab, `⚙ ${run.workflow} #${run.number}`);
    this.log(`${run.definition.title ?? run.workflow} · run ${run.id}`);
    this.log("Type s and Enter to stop the run.");
    try {
      await this.reattach();
      for (;;) {
        this.poll();
        if (this.stopping) throw new Stopped(this.stopping);
        if (this.failure) throw new Error(this.failure);
        let changed = true;
        while (changed && !this.failure) {
          changed = false;
          for (const id of readyNodes(this.graph, run)) {
            if (this.tasks.has(id) || this.busyAgent(id)) continue;
            if (this.tasks.size >= MAX_PARALLEL) break;
            if (this.begin(id)) changed = true;
            if (this.failure) break;
          }
        }
        if (this.failure) throw new Error(this.failure);
        if (this.tasks.size === 0) break;
        this.status();
        await Promise.race([...this.tasks.values(), this.io.sleep(POLL_MS)]);
      }
      return this.finish("done");
    } catch (error) {
      if (error instanceof Stopped) return this.finish("stopped", error.message === "rejected" ? "rejected at the gate" : error.message);
      return this.finish("failed", error instanceof Error ? error.message : String(error));
    }
  }

  private busyAgent(id: string): boolean {
    const root = agentRoot(this.graph, id);
    return Boolean(root) && [...this.tasks.keys()].some((other) => other !== id && agentRoot(this.graph, other) === root);
  }

  private async reattach(): Promise<void> {
    for (const id of this.graph.order) {
      const record = current(this.run, id);
      if (!record || !["running", "approval"].includes(record.status)) continue;
      const node = this.graph.byId.get(id);
      const kind = nodeKind(node);
      const keep = kind === "approve" || (["agent", "continue"].includes(kind ?? "") && record.sent && record.terminal && (await this.live(record.terminal)));
      if (keep) {
        this.log(`  picking up ${id}`);
        this.track(id, record);
      } else {
        record.status = "interrupted";
        record.ended = this.now();
        this.log(`  ${id} was cut off; running it again`);
      }
    }
    this.save();
  }

  private begin(id: string): boolean {
    const node = this.graph.byId.get(id);
    const kind = nodeKind(node);
    const incoming = this.graph.forwardIn.get(id) ?? [];
    if (incoming.length && activeIn(this.graph, this.run, id).length === 0) {
      const record = this.record(id, "skipped");
      record.ended = this.now();
      this.log(`- ${id}: skipped`);
      this.save();
      return true;
    }
    const exhausted = loopsExhausted(this.graph, this.run, id);
    if (exhausted.length) {
      this.failure = `${id} is still needed after going back to ${exhausted[0].to} ${exhausted[0].max} times`;
      return false;
    }
    if (ENTRIES.includes(kind ?? "")) {
      const fired = (this.run.trigger ?? this.graph.start) === id;
      const record = this.record(id, fired ? "done" : "skipped");
      if (fired && kind === "start") record.output = Object.entries(this.run.inputs).map(([name, value]) => `${name}: ${value}`).join("\n");
      else if (fired) {
        record.fields = eventText(this.run.event);
        record.output = kind === "webhook" ? String(record.fields.body ?? "") : Object.entries(record.fields).map(([name, value]) => `${name}: ${value}`).join("\n");
      }
      record.ended = this.now();
      if (fired) this.log(`> ${id}`);
      this.save();
      if (fired) this.afterDone(id);
      return true;
    }
    if (kind === "condition") {
      const record = this.record(id, "done");
      try {
        const yes = evaluate(node.condition, scopeOf(this.run));
        record.output = yes ? "yes" : "no";
        record.fields = { branch: record.output };
        record.ended = this.now();
        this.log(`> ${id}: ${record.output}`);
        this.save();
        this.afterDone(id);
      } catch (error) {
        record.status = "failed";
        record.error = error instanceof Error ? error.message : String(error);
        this.failure = `${id}: ${record.error}`;
      }
      return true;
    }
    const record = this.record(id, "running");
    this.save();
    this.log(`> ${id}`);
    this.track(id, record);
    return false;
  }

  private track(id: string, record: Record_): void {
    const node = this.graph.byId.get(id);
    const kind = nodeKind(node);
    const work =
      kind === "run"
        ? this.command(node, record)
        : kind === "approve"
          ? this.approval(node, record)
          : kind === "notify"
            ? this.notify(node, record)
            : kind === "write"
              ? this.write(node, record)
              : kind === "comment"
                ? this.comment(node, record)
                : this.agent(node, record);
    const task = work
      .then(() => {
        if (this.closed) return;
        record.status = "done";
        record.ended = this.now();
        this.log(`  ${id}: done`);
        this.save();
        if ((record.epoch ?? 0) === epochOf(this.run, id)) this.afterDone(id);
      })
      .catch((error) => {
        if (this.closed) return;
        record.ended = this.now();
        if (error instanceof Stopped) {
          record.status = "stopped";
          this.stopping ??= error.message;
        } else {
          record.status = "failed";
          record.error = error instanceof Error ? error.message : String(error);
          this.failure ??= `${id}: ${record.error}`;
        }
        this.save();
      })
      .finally(() => {
        this.tasks.delete(id);
        this.gates.delete(id);
      });
    this.tasks.set(id, task);
  }

  private afterDone(id: string): void {
    if (this.run.only) return;
    for (const edge of loopsTaken(this.graph, this.run, id)) {
      const taken = this.run.loops[loopKey(edge)] ?? 0;
      if (taken >= edge.max) {
        this.failure ??= `${id} is still needed after going back to ${edge.to} ${edge.max} times`;
        return;
      }
      takeLoop(this.graph, this.run, edge);
      this.log(`  back to ${edge.to} (${taken + 1} of ${edge.max})`);
      this.save();
    }
  }

  private async finish(status: "done" | "failed" | "stopped", error?: string): Promise<Run> {
    const run = this.run;
    for (const record of run.steps) {
      if (["running", "approval"].includes(record.status) && (record.epoch ?? 0) === epochOf(run, record.id)) {
        record.status = "stopped";
        record.ended = this.now();
      }
    }
    run.status = status;
    run.ended = this.now();
    if (error) run.error = error;
    this.save();
    this.closed = true;
    this.io.report(status === "done" ? "done" : status === "failed" ? "error" : "idle");
    this.log(status === "done" ? "Workflow done." : status === "failed" ? `Workflow failed: ${error}` : `Workflow ${error}.`);
    if (run.worktree && !run.worktree.removed) {
      this.log(`The run's worktree is ${run.worktree.path} (${run.worktree.branch}).`);
      this.log("Type x and Enter to remove it, or press Enter to close.");
      if (typed(await this.io.enter()) === "x") {
        try {
          this.log(await cleanupRun(this.io, this.dirs, run.id));
        } catch (problem) {
          this.log(`The worktree stays: ${problem instanceof Error ? problem.message : String(problem)}`);
        }
        this.log("Press Enter to close.");
        await this.io.enter();
      }
      return run;
    }
    this.log("Press Enter to close.");
    await this.io.enter();
    return run;
  }

  private file(node: any, record: Record_, extension: string): string {
    return join(this.run.dir, `${node.id}-${record.attempt}.${extension}`);
  }

  private cwd(node: any): string {
    return expandHome(node.cwd ? fill(node.cwd, scopeOf(this.run)) : this.run.folder, this.io.home());
  }

  private check(): void {
    if (this.stopping) throw new Stopped(this.stopping);
  }

  private async command(node: any, record: Record_): Promise<void> {
    const scope = scopeOf(this.run);
    const argv = node.run.map((part: string) => fill(part, scope));
    this.log(`  $ ${argv.join(" ")}`);
    const result = await this.io.spawn(argv, this.cwd(node), node.timeout ? node.timeout * 1000 : null);
    const file = this.file(node, record, "log");
    writeFileSync(file, result.output);
    record.file = file;
    record.output = cap(result.output);
    record.exit = result.exit;
    if (result.exit !== 0 && !node.allowFail) throw new Error(`${argv.join(" ")} exited with ${result.exit}`);
    const gives = givesOf(node);
    if (gives === "text") return;
    const last = result.output.trim().split("\n").at(-1) ?? "";
    const given = this.given(node, last, gives);
    if (!given.ok) throw new Error(`${node.id} gave no usable ${gives}: ${given.error}`);
    this.keep(node, record, gives, given.path);
  }

  private given(node: any, text: string, gives: string): { ok: true; path: string } | { ok: false; error: string } {
    const found = givenPath(text, this.cwd(node), gives, this.io.home());
    if (!found.ok) return found;
    if (!existsSync(found.path)) return { ok: false, error: `${found.path} isn't there` };
    return found;
  }

  private keep(node: any, record: Record_, gives: string, path: string): void {
    record.gives = gives;
    record.output = path;
    if (gives !== "image") return;
    const ext = path.split(".").pop()!.toLowerCase();
    const image = `data/nuoh-workflows/${this.run.id}/${node.id}.${ext}`;
    try {
      mkdirSync(dirname(join(this.io.appHome(), image)), { recursive: true });
      copyFileSync(path, join(this.io.appHome(), image));
      record.image = image;
    } catch (error) {
      this.log(`  ${node.id}: no thumbnail: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async notify(node: any, record: Record_): Promise<void> {
    const scope = scopeOf(this.run);
    const notice: Notice = {
      id: `${this.run.id}:${node.id}:${record.attempt}:${record.epoch}`,
      title: fill(node.title ?? "", scope).trim() || (this.run.definition.title ?? this.run.workflow),
      body: fill(node.notify, scope).trim(),
      level: node.level ?? "info",
      node: node.id,
      at: this.now(),
    };
    const file = noticesFile(this.run.dir);
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, `${JSON.stringify([...readNotices(this.run.dir), notice], null, 2)}\n`);
    renameSync(temp, file);
    this.log(`  ${node.id}: ${notice.title}: ${notice.body.split("\n")[0]}`);
    record.output = notice.body;
  }

  private async write(node: any, record: Record_): Promise<void> {
    const scope = scopeOf(this.run);
    const home = resolve(this.io.home());
    const path = resolve(expandHome(fill(node.write, scope).trim(), home));
    if (!path.startsWith(home + sep)) throw new Error(`${path} is not in the home folder`);
    const text = fill(node.text ?? "", scope);
    const incoming = text.trim() ? null : nodeInputs(this.graph, this.run, node.id).find((input) => input.gives === "file");
    mkdirSync(dirname(path), { recursive: true });
    if (incoming) {
      if (node.mode === "append") appendFileSync(path, readFileSync(incoming.output));
      else copyFileSync(incoming.output, path);
    } else if (node.mode === "append") appendFileSync(path, text.endsWith("\n") ? text : `${text}\n`);
    else writeFileSync(path, text);
    this.log(`  ${node.mode === "append" ? "added to" : "wrote"} ${path}`);
    record.file = path;
    record.output = path;
  }

  private async comment(node: any, record: Record_): Promise<void> {
    const scope = scopeOf(this.run);
    const on = fill(node.on, scope).trim();
    const text = fill(node.text, scope);
    let argv: string[];
    let cwd = this.run.folder;
    if (node.comment === "github") {
      const path = commentPath(on);
      if (!path) throw new Error(`"${on}" is not an issue or pull request number, or its URL`);
      argv = ["gh", "api", path, "-F", "body=@-", "--jq", ".html_url"];
    } else {
      const targets = await this.io.targets();
      const target = targets.find((one) => one.name === node.comment);
      if (!target) throw new Error(`there is no comment target "${node.comment}": the targets are ${targets.map((one) => one.name).join(", ")}`);
      argv = target.argv.map((part) => part.replaceAll("{{on}}", on));
      if (target.dir) cwd = target.dir;
    }
    this.log(`  comment on ${on} (${node.comment})`);
    const result = await this.io.spawn(argv, cwd, COMMENT_MS, text);
    const file = this.file(node, record, "log");
    writeFileSync(file, result.output);
    record.file = file;
    if (result.exit !== 0) throw new Error(`${argv[0]} exited with ${result.exit}${lastLine(result.output) ? `: ${lastLine(result.output)}` : ""}`);
    record.output = lastLine(result.output) || "Commented";
  }

  private async approval(node: any, record: Record_): Promise<void> {
    const scope = scopeOf(this.run);
    record.status = "approval";
    this.save();
    this.log(`  ${node.id}: ${fill(node.approve, scope)}`);
    if (node.show) this.log(fill(node.show, scope));
    this.log(this.gates.size ? `  Type a ${node.id} to approve or r ${node.id} to reject, then Enter.` : "  Type a to approve or r to reject, then Enter.");
    const answer = await new Promise<string>((resolve) => {
      this.gates.set(node.id, resolve);
      this.status();
    });
    this.gates.delete(node.id);
    if (answer === "reject") throw new Stopped("rejected");
    record.status = "running";
    record.output = "approved";
    this.status();
  }

  private async agent(node: any, record: Record_): Promise<void> {
    const run = this.run;
    const scope = scopeOf(run);
    const limit = node.timeout ? { at: this.now() + node.timeout * 1000, seconds: node.timeout } : null;
    if (!record.sent) {
      let terminal: string | null;
      if (node.continue) {
        terminal = agentTerminal(run, run.definition, node.continue);
        if (!terminal || !(await this.live(terminal))) throw new Error(`the agent of ${node.continue} is gone`);
      } else {
        terminal = await this.io.start({
          argv: node.agent,
          cwd: this.cwd(node),
          labels: { "herdr.space": run.space, ...(run.tab ? { "herdr.tab": run.tab } : {}), "nuoh.workflow": `${run.id}:${node.id}` },
          child: true,
        });
        record.terminal = terminal;
        this.save();
        this.log(`  ${node.agent.join(" ")} in ${terminal}`);
        await this.ready(terminal);
      }
      record.terminal = terminal;
      record.file = this.file(node, record, node.answer ? "json" : "md");
      rmSync(record.file, { force: true });
      record.turn = (await this.io.get(terminal))?.turn ?? 0;
      const message = agentMessage({ title: run.definition.title ?? run.workflow, step: node.id, task: fill(node.task, scope), file: record.file, answer: node.answer, gives: givesOf(node), inputs: nodeInputs(this.graph, run, node.id) });
      await this.io.send(terminal, message);
      record.sent = true;
      this.save();
    }
    const terminal = record.terminal as string;
    const file = record.file as string;
    await this.settle(terminal, record.turn ?? 0, limit);
    let answer = this.answer(node, file);
    if (!answer.ok) {
      this.log(`  ${node.id}: ${answer.error ?? "no answer yet"}; asking once more`);
      const turn = (await this.io.get(terminal))?.turn ?? 0;
      await this.io.send(terminal, retryMessage({ file, answer: node.answer, error: answer.error, gives: givesOf(node) }));
      await this.settle(terminal, turn, limit);
      answer = this.answer(node, file);
    }
    if (!answer.ok) {
      const tail = (await this.io.screen(terminal, 40)).trim();
      throw new Error(`${node.id} wrote no usable answer${answer.error ? ` (${answer.error})` : ""}${tail ? `\n${tail}` : ""}`);
    }
    record.output = cap(answer.text);
    if (answer.fields) record.fields = answer.fields;
    if (answer.path) this.keep(node, record, givesOf(node), answer.path);
  }

  private answer(node: any, file: string): { ok: boolean; text: string; fields?: Record<string, unknown>; error?: string; path?: string } {
    if (!existsSync(file)) return { ok: false, text: "" };
    const text = readFileSync(file, "utf8");
    const gives = givesOf(node);
    if (gives !== "text") {
      const given = this.given(node, text, gives);
      return given.ok ? { ok: true, text: given.path, path: given.path } : { ok: false, text, error: given.error };
    }
    if (!node.answer) return text.trim() ? { ok: true, text } : { ok: false, text };
    const read = readAnswer(text, node.answer);
    return read.ok ? { ok: true, text, fields: read.fields } : { ok: false, text, error: read.error };
  }

  private async ready(terminal: string): Promise<void> {
    const since = this.now();
    let looked = -Infinity;
    for (;;) {
      this.check();
      const info = await this.io.get(terminal);
      if (!info || info.state !== "live") throw new Error(`the agent in ${terminal} exited before it was ready\n${(await this.io.screen(terminal, 20)).trim()}`);
      if (info.reported && info.status === "idle") return;
      if (this.now() - looked >= SCREEN_MS) {
        looked = this.now();
        if (TRUST.test(await this.io.screen(terminal, 40))) throw new Error(`the agent in ${terminal} asks whether to trust ${this.run.folder}: answer it there, then retry`);
      }
      if (this.now() - since > READY_MS) throw new Error(`the agent in ${terminal} never reported ready: agent steps are for agents`);
      await this.io.sleep(POLL_MS);
    }
  }

  private async settle(terminal: string, before: number, limit: { at: number; seconds: number } | null): Promise<void> {
    let told = false;
    for (;;) {
      this.check();
      if (limit && this.now() > limit.at) throw new Error(`timed out after ${limit.seconds}s`);
      const info = await this.io.get(terminal);
      if (!info || info.state !== "live") throw new Error(`the agent in ${terminal} exited`);
      if (info.turn > before && (info.status === "idle" || info.status === "done")) {
        if (await this.io.waitChildren(terminal)) return;
        continue;
      }
      if (info.status === "blocked" && !told) this.log(`  the agent in ${terminal} waits for you`);
      told = info.status === "blocked";
      if (info.status === "working") await this.io.waitTurn(terminal);
      else await this.io.sleep(POLL_MS);
    }
  }
}

export async function executeRun(io: Io, dirs: Dirs, id: string): Promise<Run> {
  return new Runner(io, dirs, id).execute();
}

export { latest };
