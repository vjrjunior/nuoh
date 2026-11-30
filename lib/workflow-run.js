import { agentRoot, ENTRIES, graphOf, nodeKind, reach } from "./workflow.js";

export const FINAL = ["done", "failed", "stopped"];
export const STARTING_MS = 30000;
const PASSES_INPUT = ["agent", "continue", "run", "webhook"];

export function stillStarting(run, now) {
  return run.status === "starting" && now - run.created < STARTING_MS;
}

export function runStatus(run, alive, now) {
  if (!run) return null;
  if (FINAL.includes(run.status)) return run.status;
  if (stillStarting(run, now)) return "starting";
  return alive ? run.status : "interrupted";
}

export function latest(run, id) {
  return run.steps.findLast((record) => record.id === id) ?? null;
}

export function epochOf(run, id) {
  return run.epoch?.[id] ?? 0;
}

export function current(run, id) {
  const record = latest(run, id);
  return record && (record.epoch ?? 0) === epochOf(run, id) && record.status !== "interrupted" ? record : null;
}

export function scopeOf(run) {
  const steps = {};
  for (const record of run.steps) {
    if (record.status === "done") steps[record.id] = { output: record.output ?? "", exit: record.exit, fields: record.fields ?? {} };
    else if (record.status === "skipped") steps[record.id] = { output: "", fields: {} };
  }
  return {
    input: run.inputs ?? {},
    run: { id: run.id, dir: run.dir, folder: run.folder, space: run.space, workflow: run.workflow, number: run.number },
    steps,
  };
}

function edgeActive(graph, run, edge) {
  const record = current(run, edge.from);
  if (record?.status !== "done") return false;
  if (nodeKind(graph.byId.get(edge.from)) === "condition") return record.output === edge.branch;
  return true;
}

export function activeIn(graph, run, id) {
  return (graph.forwardIn.get(id) ?? []).filter((edge) => edgeActive(graph, run, edge));
}

export function readyNodes(graph, run) {
  const scope = run.only ? [...new Set([run.trigger ?? graph.start, run.only].filter(Boolean))] : graph.order.filter((id) => graph.reachable.has(id));
  return scope.filter((id) => {
    if (current(run, id)) return false;
    return (graph.forwardIn.get(id) ?? []).every((edge) => ["done", "skipped"].includes(current(run, edge.from)?.status));
  });
}

export function loopsTaken(graph, run, id) {
  return (graph.loopOut.get(id) ?? []).filter((edge) => edgeActive(graph, run, edge));
}

export function loopKey(edge) {
  return `${edge.from}->${edge.to}${edge.branch ? `:${edge.branch}` : ""}`;
}

export function loopsExhausted(graph, run, id) {
  const node = graph.byId.get(id);
  if (nodeKind(node) === "condition") return [];
  return (graph.loopOut.get(id) ?? []).filter((edge) => (run.loops?.[loopKey(edge)] ?? 0) >= edge.max);
}

export function takeLoop(graph, run, edge) {
  run.loops = { ...(run.loops ?? {}), [loopKey(edge)]: (run.loops?.[loopKey(edge)] ?? 0) + 1 };
  const epoch = { ...(run.epoch ?? {}) };
  for (const id of reach(graph, edge.to)) epoch[id] = (epoch[id] ?? 0) + 1;
  run.epoch = epoch;
}

export function nodeInputs(graph, run, id) {
  const edges = [...(graph.forwardIn.get(id) ?? []), ...(graph.loopIn.get(id) ?? [])];
  const out = [];
  for (const edge of edges) {
    const source = graph.byId.get(edge.from);
    if (!PASSES_INPUT.includes(nodeKind(source))) continue;
    const record = latest(run, edge.from);
    if (record?.status !== "done" || out.some((input) => input.id === edge.from)) continue;
    out.push({ id: edge.from, kind: nodeKind(source), output: record.output ?? "", ...(record.gives && record.gives !== "text" ? { gives: record.gives } : {}) });
  }
  return out;
}

export function agentTerminal(run, workflow, id) {
  const graph = graphOf(workflow);
  const root = agentRoot(graph, id);
  if (!root) return null;
  for (const record of [...run.steps].reverse()) {
    if (record.terminal && agentRoot(graph, record.id) === root) return record.terminal;
  }
  return null;
}

function signature(node) {
  const { at: _at, size: _size, ...rest } = node;
  return JSON.stringify(rest);
}

function incoming(workflow, id) {
  return (workflow.edges ?? [])
    .filter((edge) => edge.to === id)
    .map((edge) => `${edge.from}|${edge.branch ?? ""}|${edge.max ?? ""}`)
    .sort()
    .join(",");
}

export function staleNodes(before, after) {
  const graph = graphOf(after);
  const old = new Map((before?.nodes ?? []).map((node) => [node.id, node]));
  const stale = new Set();
  for (const node of graph.nodes) {
    const was = old.get(node.id);
    if (!was || signature(was) !== signature(node) || incoming(before, node.id) !== incoming(after, node.id)) for (const id of reach(graph, node.id)) stale.add(id);
  }
  return stale;
}

export function reuseFor(previous, workflow, { from, only }) {
  const graph = graphOf(workflow);
  const target = from ?? only;
  if (target && !graph.byId.has(target)) return { problems: [`${workflow.title ?? "the workflow"} has no step "${target}"`] };
  const stale = previous ? staleNodes(previous.definition, workflow) : new Set(graph.nodes.map((node) => node.id));
  const fresh = from ? reach(graph, from) : new Set(only ? [only] : []);
  const steps = [];
  for (const node of graph.nodes) {
    if (fresh.has(node.id) || stale.has(node.id) || !previous || ENTRIES.includes(nodeKind(node))) continue;
    const record = latest(previous, node.id);
    if (record && ["done", "skipped"].includes(record.status)) steps.push({ ...record, epoch: 0, reused: true });
  }
  const problems = [];
  if (only) {
    const have = new Set(steps.map((record) => record.id));
    for (const edge of graph.forwardIn.get(only) ?? []) {
      if (!have.has(edge.from) && !graph.entries.includes(edge.from)) problems.push(`${only} needs a fresh result from ${edge.from} first: run the workflow, or run from ${edge.from}`);
    }
  }
  return { steps, problems };
}

export function waitingAt(run) {
  const going = new Map();
  for (const record of run.steps) {
    if ((record.epoch ?? 0) !== epochOf(run, record.id)) continue;
    if (["running", "approval"].includes(record.status)) going.set(record.id, record.status);
    else going.delete(record.id);
  }
  return [...going.entries()].map(([id, status]) => ({ id, status }));
}

export function runSummary(run) {
  const going = FINAL.includes(run.status) ? [] : waitingAt(run);
  const gate = going.find((entry) => entry.status === "approval");
  return {
    id: run.id,
    workflow: run.workflow,
    number: run.number,
    title: run.definition?.title ?? run.workflow,
    status: run.status,
    step: gate?.id ?? going[0]?.id ?? null,
    steps: going.map((entry) => entry.id),
    space: run.space,
    runner: run.runner ?? null,
    created: run.created,
    ended: run.ended ?? null,
    error: run.error ?? null,
  };
}
