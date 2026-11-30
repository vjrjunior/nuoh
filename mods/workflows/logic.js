import { ancestors, branchName, givesOf, graphOf, nodeKind, parseRunId, RUN_FIELDS, RUN_LABEL, TEMPLATE, TRIGGER_FIELDS, TRIGGERS } from "../../lib/workflow.js";
import { checkWorkflow, refProblem, warnings } from "../../lib/workflow-check.js";
import { current, FINAL, latest, loopKey, runStatus, runSummary } from "../../lib/workflow-run.js";
import { NODE_ICON } from "../../kit/kit.js";
import { longAgo } from "../../lib/time.js";
import { nodeHeight } from "./canvas.js";

export const RUNS_SHOWN = 20;
export const PREVIEW_LINES = 3;
export const HISTORY_DOTS = 10;

export const RUN_LOOK = {
  starting: { tone: "working", label: "Starting", pill: "starting" },
  running: { tone: "working", label: "Running", pill: "running" },
  approval: { tone: "blocked", label: "Needs you", pill: "waiting" },
  done: { tone: "done", label: "Done", pill: "done" },
  failed: { tone: "blocked", label: "Failed", pill: "failed" },
  stopped: { tone: "unknown", label: "Stopped", pill: "stopped" },
  interrupted: { tone: "unknown", label: "Interrupted", pill: "interrupted" },
};

export function itemOf(name, text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { name, text, workflow: null, problems: [`not valid JSON: ${error.message}`], warnings: [] };
  }
  const problems = checkWorkflow(value);
  const drawable = value != null && typeof value === "object" && !Array.isArray(value) && Array.isArray(value.nodes) && !Object.hasOwn(value, "steps");
  const workflow = drawable ? { ...value, nodes: value.nodes.filter((node) => node && typeof node.id === "string"), edges: Array.isArray(value.edges) ? value.edges : [] } : null;
  return { name, text, workflow, problems, warnings: workflow && !problems.length ? warnings(workflow) : [] };
}

export function checked(workflow) {
  const problems = checkWorkflow(workflow);
  return { problems, warnings: problems.length ? [] : warnings(workflow) };
}

export function groupRuns(ids) {
  const groups = {};
  for (const id of ids) {
    const run = parseRunId(id);
    if (!run) continue;
    (groups[run.key] ??= []).push({ id, number: run.number });
  }
  for (const list of Object.values(groups)) list.sort((a, b) => b.number - a.number);
  return groups;
}

export function liveRuns(terminals) {
  const live = new Set();
  for (const terminal of terminals ?? []) {
    const label = terminal?.labels?.[RUN_LABEL];
    if (label && !label.includes(":") && terminal.state !== "finished") live.add(label);
  }
  return live;
}

export function preview(text, lines = PREVIEW_LINES) {
  const all = String(text ?? "").trim().split("\n");
  return all.length > lines ? `${all.slice(0, lines).join("\n")}\n…` : all.join("\n");
}

export function program(argv) {
  const [first = "", ...rest] = argv ?? [];
  return [first.split("/").pop(), ...rest].join(" ");
}

export function agentLabel(node, workflow, agents) {
  const graph = graphOf(workflow);
  let root = node;
  const seen = new Set();
  while (root && nodeKind(root) === "continue" && !seen.has(root.id)) {
    seen.add(root.id);
    root = graph.byId.get(root.continue);
  }
  const argv = root?.agent ?? [];
  const name = (argv[0] ?? "").split("/").pop();
  const model = argv.includes("--model") ? argv[argv.indexOf("--model") + 1] ?? null : null;
  const known = (agents ?? []).find((agent) => (agent.run?.[0] ?? "").split("/").pop() === name);
  const label = known?.name ?? (name ? name[0].toUpperCase() + name.slice(1) : "Agent");
  return { name: nodeKind(node) === "continue" ? `${label} · ${node.continue}` : label, model, program: known ?? null };
}

export function nodeState(run, status, id) {
  if (!run) return { state: "idle", record: null };
  const going = !FINAL.includes(run.status);
  const now = going ? current(run, id) : null;
  const record = latest(run, id);
  const cut = status === "interrupted";
  if (now?.status === "approval") return { state: cut ? "failed" : "waiting", record: now, cut };
  if (now?.status === "running") return { state: cut ? "failed" : "running", record: now, cut };
  if (!record) return { state: "idle", record: null };
  if (record.status === "done") return { state: "done", record };
  if (record.status === "skipped") return { state: "skipped", record };
  if (record.status === "failed") return { state: "failed", record };
  return { state: "idle", record };
}

export function tries(run, id) {
  return run ? run.steps.filter((record) => record.id === id && !record.reused && record.status !== "skipped").length : 0;
}

export function duration(from, to) {
  if (!from || !to) return "";
  const seconds = Math.max(0, Math.round((to - from) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function nodeMeta(run, id, view, now) {
  const record = view.record;
  if (!record) return null;
  if (view.cut) return "cut off";
  if (view.state === "waiting") return "Needs you";
  if (view.state === "skipped") return "skipped";
  if (record.status === "stopped") return "stopped";
  const passes = tries(run, id);
  const time = record.ended && record.started ? duration(record.started, record.ended) : view.state === "running" ? duration(record.started, now) : "";
  return [time, passes > 1 ? `${passes}×` : ""].filter(Boolean).join(" · ") || null;
}

export function resultOf(node, view) {
  const record = view.record;
  if (!record || view.state === "idle" || view.state === "skipped") return null;
  if (record.status === "failed" || record.error) return { text: preview(record.error ?? "failed"), tone: "blocked" };
  if (view.state === "running") return { text: nodeKind(node) === "run" ? "Running the command" : "Working", tone: "working" };
  if (view.state === "waiting" || nodeKind(node) === "condition" || nodeKind(node) === "start" || nodeKind(node) === "approve") return null;
  if (record.gives === "image" || record.gives === "file") {
    const name = String(record.output ?? "").split("/").pop();
    if (record.gives === "image" && record.image) return { image: record.image, path: record.output, name };
    return { file: record.output, name, icon: record.gives === "image" ? "image" : "file-text" };
  }
  if (TRIGGERS.includes(nodeKind(node))) return record.fields && Object.keys(record.fields).length ? { head: "EVENT", fields: record.fields } : null;
  if (record.fields && Object.keys(record.fields).length) return { fields: record.fields };
  if (nodeKind(node) === "notify") return { text: `Sent to Herdr · ${preview(record.output ?? "", 1)}` };
  if (nodeKind(node) === "write") return { text: `Wrote ${record.output ?? ""}` };
  if (nodeKind(node) === "comment" && record.output) return { text: record.output, tone: "accent" };
  if (record.output) return { text: preview(record.output) };
  return null;
}

export function nodeHistory(runs, id, live, now) {
  const entries = [];
  for (const run of runs ?? []) {
    const record = latest(run, id);
    if (!record || record.reused) continue;
    const node = (run.definition?.nodes ?? []).find((one) => one.id === id) ?? null;
    entries.push({ run: run.id, number: run.number, created: run.created, status: record.status, view: nodeState(run, runStatus(run, live.has(run.id), now), id), node });
    if (entries.length === HISTORY_DOTS) break;
  }
  return entries.reverse();
}

const NO_HISTORY = ["start", "condition", "approve"];

export function historyFor({ workflow, name, runs, id, pick, shown, live, now }) {
  const node = (workflow?.nodes ?? []).find((one) => one.id === id);
  if (!node || NO_HISTORY.includes(nodeKind(node))) return null;
  const entries = nodeHistory(runs, id, live, now);
  if (!entries.some((entry) => entry.run !== shown)) return null;
  const picked = pick?.name === name && pick.node === id ? (entries.find((entry) => entry.run === pick.run) ?? null) : null;
  return { node: id, entries, picked };
}

export const DOT_TONE = { done: "done", failed: "blocked", running: "working", approval: "working" };

export function historyDots(history, shown, now) {
  const at = history.picked?.run ?? shown;
  return history.entries.map((entry) => ({
    run: entry.run,
    tone: DOT_TONE[entry.status] ?? "unknown",
    hollow: entry.status === "skipped",
    shown: entry.run === at,
    tooltip: `Run #${entry.number} · ${RUN_LOOK[entry.status]?.label ?? (entry.status === "skipped" ? "Skipped" : "Stopped")} · ${longAgo(entry.created, now)}`,
  }));
}

export function pickedResult(node, picked, now) {
  const result = resultOf(node, picked.view) ?? { text: picked.status === "skipped" ? "Skipped in this run" : "No result in this run" };
  const head = result.head ?? (result.fields ? "ANSWER" : "RESULT");
  return { ...result, head: `${head} · RUN #${picked.number} · ${longAgo(picked.created, now).toUpperCase()}` };
}

export function historyCount(history) {
  const total = history.entries.length;
  if (!history.picked) return `${total} ${total === 1 ? "run" : "runs"}`;
  return `${history.entries.indexOf(history.picked) + 1} of ${total}`;
}

export const REF_ROWS = 10;
export const REF_GROUPS = ["INPUTS", "STEPS BEFORE", "RUN"];
export const CHIP_FIELDS = ["task", "run", "condition", "approve", "show", "notify", "title", "write", "text", "on"];
const KIND_HINT = { agent: "agent", continue: "agent", run: "command", condition: "condition", approve: "approval", notify: "notify", write: "write file", comment: "comment" };

export function tokensOf(text) {
  return [...String(text ?? "").matchAll(TEMPLATE)].map((match) => ({ range: { start: match.index, end: match.index + match[0].length }, token: { id: `ref-${match.index}`, text: match[0], label: match[1] } }));
}

export function untokened(content) {
  const taken = (content.tokens ?? []).map((span) => span.range);
  return tokensOf(content.text).filter((span) => !taken.some((range) => range.start < span.range.end && span.range.start < range.end));
}

export function refQuery(text, cursor) {
  const match = /\{\{([\w.-]*)$/.exec(String(text ?? "").slice(0, cursor));
  return match ? { start: match.index, query: match[1] } : null;
}

export function refsFor(workflow, id, query = "") {
  const graph = graphOf(workflow);
  const refs = Object.entries(workflow?.inputs ?? {}).map(([name, input]) => ({ group: "INPUTS", ref: `input.${name}`, hint: input?.label ?? "input" }));
  const before = ancestors(graph, id);
  for (const node of workflow?.nodes ?? []) {
    if (!before.has(node.id)) continue;
    const kind = nodeKind(node);
    if (kind === "start") continue;
    if (TRIGGERS.includes(kind)) {
      refs.push({ group: "STEPS BEFORE", ref: `${node.id}.output`, hint: "trigger" });
      for (const field of TRIGGER_FIELDS[kind]) refs.push({ group: "STEPS BEFORE", ref: `${node.id}.${field}`, hint: "event" });
      continue;
    }
    refs.push({ group: "STEPS BEFORE", ref: `${node.id}.output`, hint: KIND_HINT[kind] ?? kind });
    if (kind === "run") refs.push({ group: "STEPS BEFORE", ref: `${node.id}.exit`, hint: "exit code" });
    for (const field of Object.keys(node.answer && typeof node.answer === "object" ? node.answer : {})) refs.push({ group: "STEPS BEFORE", ref: `${node.id}.${field}`, hint: "answer field" });
  }
  for (const field of RUN_FIELDS) refs.push({ group: "RUN", ref: `run.${field}`, hint: "run" });
  const want = query.toLowerCase();
  return want ? refs.filter((ref) => ref.ref.toLowerCase().includes(want)) : refs;
}

export function shownRefs(workflow, id, query = "") {
  return refsFor(workflow, id, query).slice(0, REF_ROWS);
}

export function chipProblem(workflow, graph, id, ref) {
  const problem = refProblem(ref, id, graph, workflow?.inputs ?? {});
  if (!problem) return null;
  const reason = problem.replace(/^\{\{[^}]*\}\}:?\s*/, "").replace(/^is not a known value$/, "not a value a step can use");
  return reason ? reason[0].toUpperCase() + reason.slice(1) : problem;
}

export function settingsOf(node) {
  const { at, size, ...settings } = node ?? {};
  return settings;
}

function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]));
  return value;
}

export function sameSettings(a, b) {
  return JSON.stringify(sorted(settingsOf(a))) === JSON.stringify(sorted(settingsOf(b)));
}

export function edgeState(graph, run, edge, status) {
  if (!run) return "idle";
  const source = latest(run, edge.from);
  if (source?.status !== "done") return "idle";
  const branchOk = nodeKind(graph.byId.get(edge.from)) !== "condition" || source.output === edge.branch;
  if (!branchOk) return "faded";
  const target = nodeState(run, status, edge.to);
  if (target.state === "running" || target.state === "waiting") return "running";
  if (target.record && target.state !== "skipped") return "done";
  return "idle";
}

export function viewsOf(workflow, run, status) {
  const views = {};
  for (const node of workflow?.nodes ?? []) views[node.id] = nodeState(run, status, node.id);
  return views;
}

export function heightsOf(workflow, views, history = null) {
  const heights = {};
  const inputs = Object.keys(workflow?.inputs ?? {}).length;
  for (const node of workflow?.nodes ?? []) {
    const strip = history?.node === node.id ? history : null;
    const view = views?.[node.id];
    const result = strip?.picked ? pickedResult(node, strip.picked, 0) : view ? resultOf(node, view) : null;
    heights[node.id] = nodeHeight(node, { result: Boolean(result), image: Boolean(result?.image), file: Boolean(result?.file), fields: result?.fields ? Object.keys(result.fields).length : 0, waiting: view?.state === "waiting", inputs, worktree: Boolean(workflow.worktree), history: Boolean(strip) });
  }
  return heights;
}

export function templateIcon(kind) {
  return kind === "approve" ? "git-pull-request" : (NODE_ICON[kind] ?? "route");
}

export function runLine(run, status, now) {
  const when = longAgo(run.created, now);
  const took = FINAL.includes(status) ? duration(run.created, run.ended) : "";
  return [when, took].filter(Boolean).join(" · ");
}

export function startedBy(run) {
  if (!run?.trigger) return "";
  const node = (run.definition?.nodes ?? []).find((one) => one.id === run.trigger);
  const kind = nodeKind(node);
  const event = run.event ?? {};
  if (kind === "start") return "";
  if (!Object.keys(event).length) return "by Run now";
  if (kind === "schedule") return event.time ? `by schedule · ${String(event.time).split(" ").pop()}` : "by schedule";
  if (kind === "webhook") return "by webhook";
  if (kind === "event") return `by ${event.program || "an agent"} ${event.status === "blocked" ? "needing you" : event.status === "idle" ? "going idle" : "finishing"}`;
  if (kind === "file") return event.name ? `by ${event.name}` : "by a new file";
  return "";
}

export function pillOf(run, status) {
  if (!run || !status) return null;
  const look = RUN_LOOK[status] ?? RUN_LOOK.running;
  const summary = runSummary(run);
  const failed = run.steps.findLast((record) => record.status === "failed")?.id;
  let at = null;
  if (status === "approval") at = `Waiting at ${summary.step}`;
  else if (status === "running" || status === "starting") at = summary.step;
  else if (status === "failed") at = failed ? `at ${failed}` : null;
  else if (status === "done") at = `in ${duration(run.created, run.ended)}`;
  else if (status === "interrupted") at = summary.step ? `cut off at ${summary.step}` : null;
  return { status: look.pill, at, step: status === "failed" ? failed : summary.step };
}

export function runActions(status) {
  if (status === "approval" || status === "running" || status === "starting") return ["stop"];
  if (status === "interrupted") return ["resume", "stop"];
  if (status === "failed" || status === "stopped") return ["retry"];
  return [];
}

export function inputsOf(workflow) {
  return Object.entries(workflow?.inputs ?? {}).map(([name, input]) => ({ name, label: input.label ?? name, required: Boolean(input.required), value: input.default ?? "" }));
}

export function missingInputs(inputs, values) {
  return inputs.filter((input) => input.required && !String(values[input.name] ?? "").trim()).map((input) => input.name);
}

export function runArgs(name, inputs, values, space, { from = null, only = null, file = null } = {}) {
  return [
    "run",
    name,
    ...(file ? ["--file", file] : []),
    ...inputs.flatMap((input) => (values[input.name] ? ["--input", `${input.name}=${values[input.name]}`] : [])),
    "--space",
    space,
    ...(from ? ["--from", from] : []),
    ...(only ? ["--only", only] : []),
    "--json",
  ];
}

export const RUN_POPUP = { width: 440, header: 52, input: 62, space: 30, spacesMax: 6, footer: 80, padding: 16, worktree: 40 };

export function worktreeLine(workflow, name, runs, values, { from = null, only = null } = {}) {
  if (!workflow?.worktree) return null;
  const last = runs?.[0] ?? null;
  if ((from || only) && last?.worktree && !last.worktree.removed) return { label: `In the worktree of #${last.number}:`, branch: last.worktree.branch };
  return { label: "In a new worktree:", branch: branchName(workflow, { workflow: name, number: (last?.number ?? 0) + 1, inputs: values ?? {} }) };
}

export function runPopupHeight(inputs, spaces, worktree = false) {
  const rows = Math.min(Math.max(spaces, 1), RUN_POPUP.spacesMax);
  return RUN_POPUP.header + inputs * RUN_POPUP.input + 24 + rows * RUN_POPUP.space + RUN_POPUP.footer + RUN_POPUP.padding + (worktree ? RUN_POPUP.worktree : 0);
}

export const SWITCHER = { width: 340, row: 56, head: 24, max: 8, foot: 148 };

export function switcherHeight(count, heads = 0) {
  return Math.min(Math.max(count, 1) * SWITCHER.row + heads * SWITCHER.head, SWITCHER.max * SWITCHER.row) + SWITCHER.foot;
}

export function switcherGroups(items, folders) {
  const groups = [{ id: "", label: null, items: items.filter((item) => !item.folder && !item.repo) }];
  for (const folder of folders) groups.push({ id: folder, label: folder.toUpperCase(), icon: "folder", items: items.filter((item) => item.folder === folder) });
  const repos = [...new Set(items.filter((item) => item.repo).map((item) => item.repoName))];
  for (const repo of repos) groups.push({ id: `@${repo}`, label: `${repo.toUpperCase()} · REPOSITORY`, icon: "git-branch", items: items.filter((item) => item.repoName === repo) });
  return groups;
}

export function moveTargets(key, folders) {
  const name = key.split("/").pop();
  const here = key.includes("/") ? key.split("/")[0] : null;
  const out = folders.filter((folder) => folder !== here).map((folder) => ({ id: `${folder}/${name}`, label: `Move to ${folder}`, icon: "folder" }));
  if (here) out.push({ id: name, label: "Move out of its folder", icon: "folder-open" });
  return out;
}

export function cli(repo) {
  return `${repo}/scripts/workflow.ts`;
}

export function authorPrompt({ bun, repo, workflows }) {
  const command = `${bun} ${cli(repo)}`;
  return [
    "Help me write a nuoh workflow: a graph of steps that runs agents, commands, conditions and approvals.",
    `First run \`${command} format\` and read how a workflow file works.`,
    "Then ask me what the workflow should do, and what its steps and inputs are, before you write anything.",
    `Write it as ${workflows}/<name>.json and run \`${command} check <name>\` until it says ok.`,
  ].join("\n");
}

export function trustLines(workflow) {
  const lines = [];
  for (const node of workflow?.nodes ?? []) {
    const kind = nodeKind(node);
    if (kind === "agent") lines.push(`agent    ${(node.agent ?? []).join(" ")}`);
    else if (kind === "run") lines.push(`run      ${(node.run ?? []).join(" ")}`);
    else if (kind === "comment") lines.push(`comment  ${node.comment} on ${node.on}`);
    else if (kind === "write") lines.push(`write    ${node.write}`);
    else if (kind === "event" || kind === "schedule" || kind === "file") lines.push(`trigger  ${kind} in ${node.folder}`);
  }
  if (workflow?.worktree) lines.push("worktree a new git worktree per run");
  return lines;
}

export function editPrompt({ bun, repo, workflows, name, file = null }) {
  const command = `${bun} ${cli(repo)}`;
  return [
    `Help me change the nuoh workflow in ${file ?? `${workflows}/${name}.json`}.`,
    `Run \`${command} format\` to see how the file works, read the workflow, and tell me what it does now.`,
    "Ask me what should change before you edit it, and change only that. Keep each step's at.",
    file ? "Then check that it still parses as JSON." : `Then run \`${command} check ${name}\` until it says ok.`,
  ].join("\n");
}

export function chooseAgent(agents) {
  return (agents ?? []).find((agent) => agent.installed && Array.isArray(agent.run) && agent.run.length) ?? null;
}

const GITHUB = { name: "github", label: "GitHub", icon: "github" };

export function commentTargets(paths) {
  const listed = Array.isArray(paths?.targets) ? paths.targets : [];
  return listed.some((one) => one.name === GITHUB.name) ? listed : [GITHUB, ...listed];
}

export function targetNamed(targets, name) {
  return targets.find((one) => one.name === name) ?? { name, label: name ?? "Pick", icon: "message-square" };
}

export function webhookUrl(port, name, node) {
  return port ? `http://127.0.0.1:${port}/hook/${name}/${node.webhook?.secret ?? ""}` : null;
}

export function programAgent(agents, program) {
  if (!program) return null;
  const agent = (agents ?? []).find((one) => (one.run?.[0] ?? "").split("/").pop() === program);
  return agent ? { name: agent.name, program: agent } : { name: program, program: null };
}

export function loopLabel(route, run) {
  const taken = run?.loops?.[loopKey(route.edge)] ?? 0;
  return run && taken ? `back ${taken} of ${route.edge.max ?? "?"}` : `up to ${route.edge.max ?? "?"}×`;
}

export function inShape(graph, id) {
  const sources = [...(graph.forwardIn.get(id) ?? []), ...(graph.loopIn.get(id) ?? [])].map((edge) => givesOf(graph.byId.get(edge.from)));
  return sources.find((gives) => gives !== "text") ?? "text";
}

export function stepMatches(node, query) {
  return [node.id, node.task, node.condition, node.approve, node.show, node.notify, node.title, node.write, node.text, node.on, ...(node.run ?? [])].filter(Boolean).join(" ").toLowerCase().includes(query);
}
