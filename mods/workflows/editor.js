import { WEEKDAYS } from "../../lib/schedule.js";
import { DEFAULT_BRANCH, graphOf, isOutput, isTrigger, nodeKind, parseType, typeProblem } from "../../lib/workflow.js";

export const SNAP = 8;
export const HISTORY = 100;
export const DUPLICATE_OFFSET = 32;
export const LOOP_MAX = 3;

const NODE_ORDER = ["id", "start", "schedule", "webhook", "event", "file", "late", "folder", "inputs", "overlap", "agent", "continue", "run", "approve", "condition", "notify", "write", "comment", "on", "title", "task", "text", "show", "level", "mode", "answer", "gives", "allowFail", "cwd", "timeout", "at", "size"];
const TOP_ORDER = ["title", "about", "inputs", "worktree", "locked", "nodes", "edges", "groups", "notes"];
const NOTE_ORDER = ["id", "kind", "at", "size", "text", "tone", "points"];
export const NOTE_SIZE = { w: 160, h: 104 };
export const RECT_MIN = 16;
const EDGE_ORDER = ["from", "to", "branch", "max"];

export const ADD_KINDS = [
  { group: "Triggers", kind: "schedule", label: "Schedule", note: "on a clock" },
  { group: "Triggers", kind: "webhook", label: "Webhook", note: "a POST starts it" },
  { group: "Triggers", kind: "event", label: "Agent event", note: "an agent finishes" },
  { group: "Triggers", kind: "file", label: "File", note: "a file appears" },
  { group: "Steps", kind: "agent", label: "Agent", note: "a task for an agent" },
  { group: "Steps", kind: "continue", label: "Same agent", note: "goes on talking" },
  { group: "Steps", kind: "run", label: "Command", note: "runs in the folder" },
  { group: "Flow", kind: "condition", label: "Condition", note: "yes or no" },
  { group: "Flow", kind: "approve", label: "Approval", note: "waits for you" },
  { group: "Outputs", kind: "notify", label: "Notify", note: "a toast in Herdr" },
  { group: "Outputs", kind: "write", label: "Write file", note: "into a file" },
  { group: "Outputs", kind: "comment", label: "Comment", note: "on a PR or a task" },
];

export function addKinds(query, link) {
  return ADD_KINDS.filter((entry) => (!link || entry.group !== "Triggers") && (!query || entry.label.toLowerCase().includes(query) || entry.kind.includes(query)));
}

export function snap(value) {
  return Math.round(value / SNAP) * SNAP;
}

function ordered(object, order) {
  const out = {};
  for (const key of order) if (Object.hasOwn(object, key)) out[key] = object[key];
  for (const key of Object.keys(object)) if (!Object.hasOwn(out, key)) out[key] = object[key];
  return out;
}

export function serialize(workflow) {
  const top = ordered(workflow, TOP_ORDER);
  top.nodes = (workflow.nodes ?? []).map((node) => ordered(node, NODE_ORDER));
  top.edges = (workflow.edges ?? []).map((edge) => ordered(edge, EDGE_ORDER));
  if (workflow.notes) top.notes = workflow.notes.map((note) => ordered(note, NOTE_ORDER));
  return `${JSON.stringify(top, null, 2).replace(/\[\n\s+(-?\d+(?:\.\d+)?),\n\s+(-?\d+(?:\.\d+)?)\n\s+\]/g, "[$1, $2]")}\n`;
}

export function setWorktree(workflow, value) {
  const next = { ...workflow };
  if (value === false || value == null) delete next.worktree;
  else if (value === true) next.worktree = typeof workflow.worktree === "string" ? workflow.worktree : true;
  else next.worktree = !String(value).trim() || String(value).trim() === DEFAULT_BRANCH ? true : String(value).trim();
  return next;
}

export function blank(title) {
  return { title, inputs: {}, nodes: [{ id: "start", start: {}, at: [0, 0] }], edges: [] };
}

export function fileName(title, taken) {
  const base = String(title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "workflow";
  let name = base;
  for (let n = 2; taken.includes(name); n += 1) name = `${base}-${n}`;
  return name;
}

export function newId(workflow, base) {
  const ids = new Set((workflow.nodes ?? []).map((node) => node.id));
  const root = String(base).replace(/[^a-z0-9_-]/gi, "") || "step";
  if (!ids.has(root)) return root;
  for (let n = 2; ; n += 1) if (!ids.has(`${root}-${n}`)) return `${root}-${n}`;
}

function nearestAgent(workflow, from) {
  if (!from) return null;
  const graph = graphOf(workflow);
  const stack = [from];
  const seen = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    const node = graph.byId.get(id);
    if (["agent", "continue"].includes(nodeKind(node))) return id;
    for (const edge of graph.forwardIn.get(id) ?? []) stack.push(edge.from);
  }
  return null;
}

export function nodeFor(kind, workflow, id, from, defaults = {}) {
  const folder = defaults.folder ?? "~/";
  if (kind === "schedule") return { id, schedule: { at: ["09:00"], days: [...WEEKDAYS] }, folder };
  if (kind === "webhook") return { id, webhook: { secret: defaults.secret ?? "" }, folder };
  if (kind === "event") return { id, event: { on: ["done"] }, folder };
  if (kind === "file") return { id, file: { folder: "~/Downloads", match: "*" }, folder };
  if (kind === "agent") return { id, agent: ["claude"], task: "" };
  if (kind === "continue") return { id, continue: nearestAgent(workflow, from) ?? "", task: "" };
  if (kind === "run") return { id, run: ["echo", "done"] };
  if (kind === "condition") return { id, condition: from ? `{{${from}.output}} set` : "" };
  const result = from ? `{{${from}.output}}` : "";
  if (kind === "notify") return { id, notify: result };
  if (kind === "write") return { id, write: "~/notes/{{run.workflow}}.md", text: result, mode: "append" };
  if (kind === "comment") return { id, comment: "github", on: "", text: result };
  return { id, approve: "Go on?" };
}

export function addNode(workflow, kind, at, link = null, defaults = {}) {
  const id = newId(workflow, { agent: "agent", continue: "again", run: "command", condition: "check", approve: "approve", notify: "notify", write: "write", comment: "comment", schedule: "schedule", webhook: "webhook", event: "when", file: "new-file" }[kind] ?? kind);
  const node = { ...nodeFor(kind, workflow, id, link?.from, defaults), at: [snap(at.x), snap(at.y)] };
  let next = { ...workflow, nodes: [...workflow.nodes, node] };
  if (link) {
    const made = connect(next, link.from, id, link.branch);
    if (made.error) return { workflow: next, id, error: made.error };
    next = made.workflow;
  }
  return { workflow: next, id };
}

export function moveNode(workflow, id, at) {
  return { ...workflow, nodes: workflow.nodes.map((node) => (node.id === id ? { ...node, at: [snap(at.x), snap(at.y)] } : node)) };
}

export function placeAll(workflow, places, exact = {}) {
  const x = (value) => (exact.x ? Math.round(value) : snap(value));
  const y = (value) => (exact.y ? Math.round(value) : snap(value));
  return { ...workflow, nodes: workflow.nodes.map((node) => (places[node.id] ? { ...node, at: [x(places[node.id].x), y(places[node.id].y)] } : node)) };
}

function withoutGroupMembers(groups, ids) {
  const gone = new Set(ids);
  const kept = (groups ?? []).map((group) => ({ ...group, nodes: group.nodes.filter((id) => !gone.has(id)) })).filter((group) => group.nodes.length);
  return kept;
}

function setGroups(workflow, groups) {
  const next = { ...workflow };
  if (groups.length) next.groups = groups;
  else delete next.groups;
  return next;
}

export function removeNodes(workflow, ids) {
  const gone = new Set(ids.filter((id) => nodeKind(workflow.nodes.find((node) => node.id === id)) !== "start"));
  if (!gone.size) return workflow;
  const next = { ...workflow, nodes: workflow.nodes.filter((node) => !gone.has(node.id)), edges: workflow.edges.filter((edge) => !gone.has(edge.from) && !gone.has(edge.to)) };
  return setGroups(next, withoutGroupMembers(workflow.groups, [...gone]));
}

export function duplicateNodes(workflow, ids, secret = () => null) {
  let next = workflow;
  const made = new Map();
  for (const id of ids) {
    const copy = duplicateNode(next, id, secret());
    if (copy.id) {
      made.set(id, copy.id);
      next = copy.workflow;
    }
  }
  const inside = workflow.edges.filter((edge) => made.has(edge.from) && made.has(edge.to)).map((edge) => ({ ...edge, from: made.get(edge.from), to: made.get(edge.to) }));
  return { workflow: { ...next, edges: [...next.edges, ...inside] }, ids: [...made.values()] };
}

export const ALIGN = [
  { id: "left", icon: "align-horizontal-justify-start", label: "Left edges" },
  { id: "center", icon: "align-horizontal-justify-center", label: "Centres, across" },
  { id: "right", icon: "align-horizontal-justify-end", label: "Right edges" },
  { id: "top", icon: "align-vertical-justify-start", label: "Top edges" },
  { id: "middle", icon: "align-vertical-justify-center", label: "Middles, down" },
  { id: "bottom", icon: "align-vertical-justify-end", label: "Bottom edges" },
  { id: "across", icon: "align-horizontal-space-between", label: "Spread across" },
  { id: "down", icon: "align-vertical-space-between", label: "Spread down" },
];

export function alignNodes(workflow, ids, how, boxes) {
  const list = ids.map((id) => ({ id, ...boxes[id] })).filter((box) => box.w != null);
  if (list.length < 2) return workflow;
  const left = Math.min(...list.map((box) => box.x));
  const right = Math.max(...list.map((box) => box.x + box.w));
  const top = Math.min(...list.map((box) => box.y));
  const bottom = Math.max(...list.map((box) => box.y + box.h));
  const places = {};
  const spread = (axis, size, start, end) => {
    const sorted = [...list].sort((a, b) => a[axis] - b[axis]);
    const gap = (end - start - sorted.reduce((sum, box) => sum + box[size], 0)) / (sorted.length - 1);
    let at = start;
    for (const box of sorted) {
      places[box.id] = axis === "x" ? { x: at, y: box.y } : { x: box.x, y: at };
      at += box[size] + gap;
    }
  };
  if (how === "across") spread("x", "w", left, right);
  else if (how === "down") spread("y", "h", top, bottom);
  else
    for (const box of list) {
      const x = how === "left" ? left : how === "center" ? (left + right) / 2 - box.w / 2 : how === "right" ? right - box.w : box.x;
      const y = how === "top" ? top : how === "middle" ? (top + bottom) / 2 - box.h / 2 : how === "bottom" ? bottom - box.h : box.y;
      places[box.id] = { x, y };
    }
  return placeAll(workflow, places, { x: true, y: true });
}

export function groupNodes(workflow, ids, title = null) {
  const members = ids.filter((id) => workflow.nodes.some((node) => node.id === id) || (workflow.notes ?? []).some((note) => note.id === id));
  if (!members.length) return { workflow, id: null };
  const taken = new Set((workflow.groups ?? []).map((group) => group.id));
  let n = 1;
  while (taken.has(`group-${n}`)) n += 1;
  const id = `group-${n}`;
  const groups = [...withoutGroupMembers(workflow.groups, members), { id, title: title ?? `Group ${n}`, nodes: members }];
  return { workflow: setGroups(workflow, groups), id };
}

export function ungroupNodes(workflow, ids) {
  const hit = new Set(ids);
  return setGroups(workflow, (workflow.groups ?? []).filter((group) => !group.nodes.some((id) => hit.has(id))));
}

export function renameGroup(workflow, id, title) {
  const text = String(title).trim();
  if (!text) return workflow;
  return setGroups(workflow, (workflow.groups ?? []).map((group) => (group.id === id ? { ...group, title: text } : group)));
}

export function groupOf(workflow, id) {
  return (workflow.groups ?? []).find((group) => group.nodes.includes(id)) ?? null;
}

function setNotes(workflow, notes) {
  const next = { ...workflow };
  if (notes.length) next.notes = notes;
  else delete next.notes;
  return next;
}

export function newNoteId(workflow, kind) {
  const taken = new Set([...(workflow.nodes ?? []).map((node) => node.id), ...(workflow.notes ?? []).map((note) => note.id)]);
  let n = 1;
  while (taken.has(`${kind}-${n}`)) n += 1;
  return `${kind}-${n}`;
}

export function addNote(workflow, kind, at, extra = {}) {
  const id = newNoteId(workflow, kind);
  const place = [snap(at.x), snap(at.y)];
  const note =
    kind === "note"
      ? { id, kind, at: place, size: [NOTE_SIZE.w, NOTE_SIZE.h], text: "", tone: "accent" }
      : kind === "text"
        ? { id, kind, at: place, text: "Text" }
        : kind === "rect"
          ? { id, kind, at: place, size: [Math.max(RECT_MIN, snap(extra.w ?? NOTE_SIZE.w)), Math.max(RECT_MIN, snap(extra.h ?? NOTE_SIZE.h))], tone: "accent" }
          : { id, kind: "ink", points: extra.points.map(([x, y]) => [Math.round(x), Math.round(y)]), tone: "accent" };
  return { workflow: setNotes(workflow, [...(workflow.notes ?? []), note]), id };
}

export function setNote(workflow, id, patch) {
  return setNotes(workflow, (workflow.notes ?? []).map((note) => (note.id === id ? { ...note, ...patch } : note)));
}

export function moveNotes(workflow, ids, delta, exact = {}) {
  const hit = new Set(ids);
  const x = (value) => (exact.x ? Math.round(value) : snap(value));
  const y = (value) => (exact.y ? Math.round(value) : snap(value));
  const dx = Math.round(delta.x);
  const dy = Math.round(delta.y);
  return setNotes(
    workflow,
    (workflow.notes ?? []).map((note) => {
      if (!hit.has(note.id)) return note;
      if (note.kind === "ink") return { ...note, points: note.points.map(([px, py]) => [px + dx, py + dy]) };
      return { ...note, at: [x(note.at[0] + delta.x), y(note.at[1] + delta.y)] };
    }),
  );
}

export function removeNotes(workflow, ids) {
  const gone = new Set(ids);
  if (!(workflow.notes ?? []).some((note) => gone.has(note.id))) return workflow;
  const next = setNotes(workflow, workflow.notes.filter((note) => !gone.has(note.id)));
  return setGroups(next, withoutGroupMembers(workflow.groups, ids));
}

export function duplicateNotes(workflow, ids) {
  let notes = [...(workflow.notes ?? [])];
  const made = [];
  for (const id of ids) {
    const note = notes.find((one) => one.id === id);
    if (!note) continue;
    const copy = { ...JSON.parse(JSON.stringify(note)), id: newNoteId({ ...workflow, notes }, note.kind) };
    if (copy.kind === "ink") copy.points = copy.points.map(([x, y]) => [x + DUPLICATE_OFFSET, y + DUPLICATE_OFFSET]);
    else copy.at = [copy.at[0] + DUPLICATE_OFFSET, copy.at[1] + DUPLICATE_OFFSET];
    notes = [...notes, copy];
    made.push(copy.id);
  }
  return { workflow: setNotes(workflow, notes), ids: made };
}

export function setLocked(workflow, locked) {
  const next = { ...workflow };
  if (locked) next.locked = true;
  else delete next.locked;
  return next;
}

export function connectProblem(workflow, from, to, branch) {
  const graph = graphOf(workflow);
  const source = graph.byId.get(from);
  const target = graph.byId.get(to);
  if (!source || !target) return "Connect an output to an input";
  if (from === to) return "A node cannot connect to itself";
  if (nodeKind(target) === "start") return "Nothing connects into start";
  if (isTrigger(target)) return "Nothing connects into a trigger";
  if (isOutput(source)) return "An output sends nothing on";
  if (nodeKind(source) === "condition" && !["yes", "no"].includes(branch)) return "Pick yes or no";
  if ((workflow.edges ?? []).some((edge) => edge.from === from && edge.to === to && (edge.branch ?? null) === (branch ?? null))) return "Already connected";
  return typeProblem(source, target);
}

export function makesLoop(workflow, from, to) {
  const graph = graphOf(workflow);
  const seen = new Set();
  const stack = [to];
  while (stack.length) {
    const id = stack.pop();
    if (id === from) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const edge of graph.forwardOut.get(id) ?? []) stack.push(edge.to);
  }
  return false;
}

export function connect(workflow, from, to, branch = null) {
  const problem = connectProblem(workflow, from, to, branch);
  if (problem) return { error: problem };
  const loop = makesLoop(workflow, from, to);
  const edge = { from, to, ...(branch ? { branch } : {}), ...(loop ? { max: LOOP_MAX } : {}) };
  return { workflow: { ...workflow, edges: [...(workflow.edges ?? []), edge] }, loop };
}

export function disconnect(workflow, index) {
  return { ...workflow, edges: workflow.edges.filter((_edge, at) => at !== index) };
}

export function setLoopMax(workflow, index, max) {
  return { ...workflow, edges: workflow.edges.map((edge, at) => (at === index ? { ...edge, max } : edge)) };
}

export function removeNode(workflow, id) {
  return removeNodes(workflow, [id]);
}

export function duplicateNode(workflow, id, secret = null) {
  const node = workflow.nodes.find((one) => one.id === id);
  if (!node || nodeKind(node) === "start") return { workflow, id: null };
  const copy = { ...JSON.parse(JSON.stringify(node)), id: newId(workflow, node.id), at: [snap((node.at?.[0] ?? 0) + DUPLICATE_OFFSET), snap((node.at?.[1] ?? 0) + DUPLICATE_OFFSET)] };
  if (nodeKind(copy) === "webhook") copy.webhook = { secret: secret ?? "" };
  return { workflow: { ...workflow, nodes: [...workflow.nodes, copy] }, id: copy.id };
}

function renameInText(text, from, to) {
  return typeof text === "string" ? text.replace(new RegExp(`\\{\\{(\\s*)${from.replace(/[-]/g, "\\-")}\\.`, "g"), `{{$1${to}.`) : text;
}

export function replaceSettings(workflow, id, settings) {
  const { at, size, ...kept } = settings;
  return {
    ...workflow,
    nodes: workflow.nodes.map((node) => (node.id === id ? { ...kept, id, ...(node.at ? { at: node.at } : {}), ...(node.size ? { size: node.size } : {}) } : node)),
  };
}

export function renameNode(workflow, from, to) {
  const id = String(to).trim();
  if (!/^[a-z][a-z0-9_-]*$/i.test(id)) return { error: "Use a letter, then letters, digits, - and _" };
  if (["input", "run"].includes(id)) return { error: `"${id}" is taken` };
  if (id !== from && workflow.nodes.some((node) => node.id === id)) return { error: "Another step has this name" };
  const fields = ["task", "show", "approve", "condition", "cwd", "notify", "title", "write", "text", "on"];
  const nodes = workflow.nodes.map((node) => {
    const next = { ...node, id: node.id === from ? id : node.id };
    for (const field of fields) if (Object.hasOwn(next, field)) next[field] = renameInText(next[field], from, id);
    if (next.continue === from) next.continue = id;
    if (Array.isArray(next.run)) next.run = next.run.map((part) => renameInText(part, from, id));
    return next;
  });
  const edges = workflow.edges.map((edge) => ({ ...edge, from: edge.from === from ? id : edge.from, to: edge.to === from ? id : edge.to }));
  const renamed = { ...workflow, nodes, edges };
  if (workflow.groups) renamed.groups = workflow.groups.map((group) => ({ ...group, nodes: group.nodes.map((one) => (one === from ? id : one)) }));
  return { workflow: renamed };
}

export function splitArgs(text) {
  const parts = [];
  let current = "";
  let quote = null;
  let started = false;
  for (const char of String(text ?? "")) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started || current) parts.push(current);
      current = "";
      started = false;
    } else {
      current += char;
      started = true;
    }
  }
  if (started || current) parts.push(current);
  return parts;
}

export function joinArgs(argv) {
  return (argv ?? []).map((part) => (part === "" || /[\s"']/.test(part) ? `"${part.replace(/"/g, "'")}"` : part)).join(" ");
}

export function setAgent(argv, program) {
  const rest = (argv ?? []).slice(1);
  return [...(program ?? ["claude"]), ...rest.filter((part, index) => part === "--model" || rest[index - 1] === "--model")];
}

export function setModel(argv, model) {
  const base = [];
  for (let index = 0; index < (argv ?? []).length; index += 1) {
    if (argv[index] === "--model") {
      index += 1;
      continue;
    }
    base.push(argv[index]);
  }
  return model ? [...base, "--model", model] : base;
}

export function modelOf(argv) {
  const index = (argv ?? []).indexOf("--model");
  return index >= 0 ? argv[index + 1] ?? "" : "";
}

const NESTED = ["schedule", "event", "file", "webhook"];

export function splitTimes(text) {
  return String(text ?? "")
    .split(/[\s,]+/)
    .map((one) => one.trim())
    .filter(Boolean);
}

function setNested(node, field, value) {
  const [head, key] = field.split(".");
  if (head === "input") {
    const inputs = { ...(node.inputs ?? {}) };
    if (value === "" || value == null) delete inputs[key];
    else inputs[key] = value;
    if (Object.keys(inputs).length) node.inputs = inputs;
    else delete node.inputs;
    return;
  }
  const inner = { ...(node[head] ?? {}) };
  const given = head === "schedule" && key === "at" ? splitTimes(value) : value;
  if (given === "" || given == null || (Array.isArray(given) && given.length === 0 && key !== "at")) delete inner[key];
  else inner[key] = given;
  node[head] = inner;
}

export function setField(workflow, id, field, value) {
  return {
    ...workflow,
    nodes: workflow.nodes.map((node) => {
      if (node.id !== id) return node;
      const next = { ...node };
      if (field.includes(".") && (NESTED.includes(field.split(".")[0]) || field.startsWith("input."))) setNested(next, field, value);
      else if (field === "run") next.run = splitArgs(value);
      else if (field === "agent") next.agent = value;
      else if (field === "model") next.agent = setModel(next.agent, value);
      else if (field === "allowFail") {
        if (value) next.allowFail = true;
        else delete next.allowFail;
      } else if (field === "gives") {
        if (value && value !== "text") {
          next.gives = value;
          delete next.answer;
        } else delete next.gives;
      } else if ((field === "show" || field === "title") && !value) delete next[field];
      else if (field === "answer") {
        if (value && Object.keys(value).length) next.answer = value;
        else delete next.answer;
      } else next[field] = value;
      return next;
    }),
  };
}

export const FIELDS = { agent: ["task", "model"], continue: ["task"], run: ["run"], condition: ["condition"], approve: ["approve", "show"], notify: ["notify", "title"], write: ["write", "text"], comment: ["on", "text"], webhook: [], event: ["event.title", "event.folder"], file: ["file.folder", "file.match"] };

export function fieldsOf(node, workflow) {
  const kind = nodeKind(node);
  if (kind === "start") return workflow?.worktree ? ["worktree"] : [];
  const own = kind === "schedule" ? [node.schedule?.every !== undefined ? "schedule.every" : "schedule.at"] : (FIELDS[kind] ?? []);
  return isTrigger(node) ? [...own, ...Object.keys(workflow?.inputs ?? {}).map((name) => `input.${name}`)] : own;
}

function nested(node, field) {
  const [head, key] = field.split(".");
  if (head === "input") return node.inputs?.[key] ?? "";
  const value = node[head]?.[key];
  return Array.isArray(value) ? value.join(", ") : (value ?? "");
}

export function fieldValue(node, field, workflow = null) {
  if (field === "worktree") return typeof workflow?.worktree === "string" ? workflow.worktree : DEFAULT_BRANCH;
  if (field.includes(".")) return nested(node, field);
  if (field === "run") return joinArgs(node.run);
  if (field === "model") return modelOf(node.agent);
  return node[field] ?? "";
}

export function sameValue(field, text, node, workflow = null) {
  if (field === "worktree") return (text.trim() || DEFAULT_BRANCH) === fieldValue(node, field, workflow);
  if (field === "run") return joinArgs(splitArgs(text)) === fieldValue(node, field);
  if (field === "schedule.at") return text.split(/[\s,]+/).filter(Boolean).join(", ") === fieldValue(node, field);
  return text === fieldValue(node, field);
}

export function parseAnswer(text) {
  const answer = {};
  const problems = [];
  for (const part of String(text ?? "").split(/[,\n]/).map((one) => one.trim()).filter(Boolean)) {
    const colon = part.indexOf(":");
    const name = (colon < 0 ? part : part.slice(0, colon)).trim();
    const type = colon < 0 ? "text" : part.slice(colon + 1).trim();
    if (!/^[a-z_][a-z0-9_]*$/i.test(name)) problems.push(`"${name}" is not a usable field name`);
    else if (!parseType(type)) problems.push(`${name}: use text, number, boolean or a|b|c, with ? when optional`);
    else answer[name] = type;
  }
  return { answer, problems };
}

export function answerText(answer) {
  return Object.entries(answer ?? {})
    .map(([name, type]) => `${name}: ${type}`)
    .join(", ");
}

export function history() {
  return { past: [], future: [], key: null };
}

export function record(state, snapshot, key = null) {
  if (key && state.key === key && state.past.length) return { past: state.past, future: [], key };
  return { past: [...state.past, snapshot].slice(-HISTORY), future: [], key };
}

export function undo(state, present) {
  if (!state.past.length) return null;
  return { state: { past: state.past.slice(0, -1), future: [present, ...state.future], key: null }, workflow: state.past.at(-1) };
}

export function redo(state, present) {
  if (!state.future.length) return null;
  return { state: { past: [...state.past, present], future: state.future.slice(1), key: null }, workflow: state.future[0] };
}
