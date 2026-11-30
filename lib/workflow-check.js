import { checkSchedule, durationMs } from "./schedule.js";
import { ancestors, commentPath, EVENTS, GIVES, graphOf, isLoop, isObject, KINDS, LEVELS, NAME, NAMED, nodeKind, NOTE_KINDS, NOTE_TONES, OUTPUTS, parseExpression, parseType, RUN_FIELDS, templateRefs, TRIGGER_FIELDS, TRIGGERS, typeProblem, WRITE_MODES } from "./workflow.js";

const ID = /^[a-z][a-z0-9_-]*$/i;
const FIELD = /^[a-z_][a-z0-9_]*$/i;
const PLACE = ["at", "size"];
const ALLOWED = {
  start: ["id", "start", ...PLACE],
  agent: ["id", "agent", "task", "answer", "gives", "cwd", "timeout", ...PLACE],
  continue: ["id", "continue", "task", "answer", "gives", "timeout", ...PLACE],
  run: ["id", "run", "allowFail", "gives", "cwd", "timeout", ...PLACE],
  approve: ["id", "approve", "show", ...PLACE],
  condition: ["id", "condition", ...PLACE],
  notify: ["id", "notify", "title", "level", ...PLACE],
  write: ["id", "write", "text", "mode", ...PLACE],
  comment: ["id", "comment", "on", "text", ...PLACE],
  schedule: ["id", "schedule", "late", "folder", "inputs", "overlap", ...PLACE],
  webhook: ["id", "webhook", "folder", "inputs", "overlap", ...PLACE],
  event: ["id", "event", "folder", "inputs", "overlap", ...PLACE],
  file: ["id", "file", "folder", "inputs", "overlap", ...PLACE],
};
const SECRET = /^[A-Za-z0-9_-]{16,}$/;
const EVENT_KEYS = ["on", "program", "folder", "title"];
const FILE_KEYS = ["folder", "match"];
const TOP = ["title", "about", "inputs", "worktree", "locked", "nodes", "edges", "groups", "notes"];
const EDGE_FIELDS = ["from", "to", "branch", "max"];
const INPUT_FIELDS = ["label", "required", "default"];
const RISKY = ["--dangerously-skip-permissions", "--yolo", "--dangerously-bypass-approvals-and-sandbox"];

function isFolder(value) {
  return typeof value === "string" && (value.startsWith("~/") || value.startsWith("/")) && value.length > 2;
}

function isArgv(value) {
  return Array.isArray(value) && value.length > 0 && value.every((part) => typeof part === "string" && part !== "");
}

function isPair(value) {
  return Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === "number" && Number.isFinite(part));
}

function expressionRefs(tree) {
  return tree.or.flatMap((all) => all.and.flatMap((part) => [part.left, part.right].filter((side) => side && "ref" in side).map((side) => side.ref)));
}

export function refProblem(ref, id, graph, inputs) {
  const [head, ...rest] = ref.split(".");
  if (rest.length !== 1) return `{{${ref}}} is not a known value`;
  const [field] = rest;
  if (head === "input") return Object.hasOwn(inputs, field) ? null : `{{${ref}}}: there is no input "${field}"`;
  if (head === "run") return RUN_FIELDS.includes(field) ? null : `{{${ref}}}: run has ${RUN_FIELDS.join(", ")}`;
  const source = graph.byId.get(head);
  if (!source) return `{{${ref}}}: there is no step "${head}"`;
  if (!ancestors(graph, id).has(head)) return `{{${ref}}}: step "${head}" doesn't come before this one`;
  const kind = nodeKind(source);
  if (field === "output") return null;
  if (TRIGGERS.includes(kind)) return TRIGGER_FIELDS[kind].includes(field) ? null : `{{${ref}}}: trigger "${head}" gives ${["output", ...TRIGGER_FIELDS[kind]].join(", ")}`;
  if (field === "exit") return kind === "run" ? null : `{{${ref}}}: only a run step has exit`;
  if (isObject(source.answer) && Object.hasOwn(source.answer, field)) return null;
  return `{{${ref}}}: step "${head}" answers no field "${field}"`;
}

function checkInputs(value, problems) {
  const inputs = value.inputs ?? {};
  if (!isObject(inputs)) {
    problems.push("inputs must be an object");
    return {};
  }
  for (const [name, input] of Object.entries(inputs)) {
    if (!FIELD.test(name)) problems.push(`input "${name}": use letters, digits and _`);
    if (!isObject(input)) {
      problems.push(`input "${name}" must be an object`);
      continue;
    }
    for (const key of Object.keys(input)) if (!INPUT_FIELDS.includes(key)) problems.push(`input "${name}": unknown field "${key}"`);
    if (input.label !== undefined && typeof input.label !== "string") problems.push(`input "${name}": label must be text`);
    if (input.required !== undefined && typeof input.required !== "boolean") problems.push(`input "${name}": required must be true or false`);
    if (input.default !== undefined && typeof input.default !== "string") problems.push(`input "${name}": default must be text`);
  }
  return inputs;
}

function checkNode(node, index, graph, inputs, problems, seen) {
  const name = isObject(node) && typeof node.id === "string" ? `step "${node.id}"` : `step ${index + 1}`;
  if (!isObject(node)) {
    problems.push(`${name} must be an object`);
    return;
  }
  if (typeof node.id !== "string" || !ID.test(node.id)) problems.push(`${name}: id must start with a letter and use letters, digits, _ and -`);
  else if (["input", "run"].includes(node.id)) problems.push(`${name}: "${node.id}" is taken`);
  else if (seen.has(node.id)) problems.push(`${name}: another step has this id`);
  seen.add(node.id);
  const kinds = KINDS.filter((kind) => Object.hasOwn(node, kind));
  if (kinds.length !== 1) {
    problems.push(`${name}: give exactly one of ${KINDS.join(", ")}`);
    return;
  }
  const [kind] = kinds;
  for (const key of Object.keys(node)) if (!ALLOWED[kind].includes(key)) problems.push(`${name}: a ${kind} step has no field "${key}"`);
  if (node.at !== undefined && !isPair(node.at)) problems.push(`${name}: at must be [x, y]`);
  if (node.size !== undefined && !isPair(node.size)) problems.push(`${name}: size must be [width, height]`);
  const texts = [];
  if (kind === "start" && !isObject(node.start)) problems.push(`${name}: start must be {}`);
  if (kind === "agent" && !isArgv(node.agent)) problems.push(`${name}: agent must be a list like ["claude"]`);
  if (kind === "run") {
    if (!isArgv(node.run)) problems.push(`${name}: run must be a list like ["bun", "test"]`);
    else texts.push(...node.run);
  }
  if (kind === "continue") {
    const target = graph.byId.get(node.continue);
    if (!target) problems.push(`${name}: continue names no step "${node.continue}"`);
    else if (!["agent", "continue"].includes(nodeKind(target))) problems.push(`${name}: continue must name an agent step`);
    else if (!ancestors(graph, node.id).has(node.continue)) problems.push(`${name}: continue must name a step that comes before it`);
  }
  if (node.gives !== undefined && ALLOWED[kind].includes("gives")) {
    if (!GIVES.includes(node.gives)) problems.push(`${name}: gives must be text, image or file`);
    else if (node.gives !== "text" && node.answer !== undefined) problems.push(`${name}: a step that gives ${NAMED[node.gives]} answers with its path, not with fields`);
  }
  if (kind === "agent" || kind === "continue") {
    if (typeof node.task !== "string" || node.task.trim() === "") problems.push(`${name}: task must be text`);
    else texts.push(node.task);
    if (node.answer !== undefined) {
      if (!isObject(node.answer) || Object.keys(node.answer).length === 0) problems.push(`${name}: answer must be an object of fields`);
      else
        for (const [field, spec] of Object.entries(node.answer)) {
          if (!FIELD.test(field) || ["output", "exit"].includes(field)) problems.push(`${name}: answer field "${field}" is not a usable name`);
          if (!parseType(spec)) problems.push(`${name}: answer field "${field}" must be text, number, boolean or a|b|c, with ? when optional`);
        }
    }
  }
  if (kind === "notify") {
    if (typeof node.notify !== "string" || node.notify.trim() === "") problems.push(`${name}: notify must be the text to show`);
    else texts.push(node.notify);
    if (node.title !== undefined) {
      if (typeof node.title !== "string") problems.push(`${name}: title must be text`);
      else texts.push(node.title);
    }
    if (node.level !== undefined && !LEVELS.includes(node.level)) problems.push(`${name}: level must be ${LEVELS.join(", ")}`);
  }
  if (kind === "write") {
    if (typeof node.write !== "string" || !node.write.startsWith("~/") || node.write.length < 3) problems.push(`${name}: write must be a path in the home folder, like ~/notes/brief.md`);
    else texts.push(node.write);
    if (typeof node.text !== "string") problems.push(`${name}: text must be what to write`);
    else texts.push(node.text);
    if (node.mode !== undefined && !WRITE_MODES.includes(node.mode)) problems.push(`${name}: mode must be replace or append`);
  }
  if (kind === "comment") {
    if (typeof node.comment !== "string" || !NAME.test(node.comment)) problems.push(`${name}: comment must name where it goes, like "github"`);
    if (typeof node.on !== "string" || node.on.trim() === "") problems.push(`${name}: on must say what to comment on, like {{input.pr}} or 42`);
    else {
      texts.push(node.on);
      if (node.comment === "github" && templateRefs(node.on).length === 0 && !commentPath(node.on)) problems.push(`${name}: on must be an issue or pull request number, or its URL`);
    }
    if (typeof node.text !== "string" || node.text.trim() === "") problems.push(`${name}: text must be the comment`);
    else texts.push(node.text);
  }
  if (TRIGGERS.includes(kind)) checkTrigger(node, kind, name, inputs, problems);
  if (kind === "approve") {
    if (typeof node.approve !== "string" || node.approve.trim() === "") problems.push(`${name}: approve must be the question`);
    else texts.push(node.approve);
    if (node.show !== undefined) {
      if (typeof node.show !== "string") problems.push(`${name}: show must be text`);
      else texts.push(node.show);
    }
  }
  if (node.cwd !== undefined) {
    if (typeof node.cwd !== "string" || node.cwd === "") problems.push(`${name}: cwd must be text`);
    else texts.push(node.cwd);
  }
  if (node.timeout !== undefined && !(typeof node.timeout === "number" && node.timeout > 0)) problems.push(`${name}: timeout must be seconds above 0`);
  if (node.allowFail !== undefined && typeof node.allowFail !== "boolean") problems.push(`${name}: allowFail must be true or false`);
  for (const text of texts)
    for (const ref of templateRefs(text)) {
      const problem = refProblem(ref, node.id, graph, inputs);
      if (problem) problems.push(`${name}: ${problem}`);
    }
  if (kind === "condition") {
    if (typeof node.condition !== "string") problems.push(`${name}: condition must be text`);
    else
      try {
        for (const ref of expressionRefs(parseExpression(node.condition))) {
          const problem = refProblem(ref, node.id, graph, inputs);
          if (problem) problems.push(`${name}: ${problem}`);
        }
      } catch (error) {
        problems.push(`${name}: condition: ${error.message}`);
      }
  }
}

function checkTrigger(node, kind, name, inputs, problems) {
  if (!isFolder(node.folder)) problems.push(`${name}: folder must say where the run goes, like ~/code/app`);
  if (node.overlap !== undefined && typeof node.overlap !== "boolean") problems.push(`${name}: overlap must be true or false`);
  if (node.inputs !== undefined && !isObject(node.inputs)) problems.push(`${name}: inputs must be an object of values`);
  const given = isObject(node.inputs) ? node.inputs : {};
  for (const [key, value] of Object.entries(given)) {
    if (!Object.hasOwn(inputs, key)) problems.push(`${name}: the workflow has no input "${key}"`);
    else if (typeof value !== "string") problems.push(`${name}: input "${key}" must be text`);
  }
  if (kind !== "webhook")
    for (const [key, input] of Object.entries(inputs)) if (isObject(input) && input.required && !input.default && !given[key]) problems.push(`${name}: give input "${key}", which the run needs`);
  if (kind === "schedule") {
    const problem = checkSchedule(node.schedule);
    if (problem) problems.push(`${name}: ${problem}`);
    if (node.late !== undefined && !durationMs(node.late)) problems.push(`${name}: late must be minutes or hours, like 2h`);
  }
  if (kind === "webhook") {
    if (!isObject(node.webhook) || !SECRET.test(node.webhook.secret ?? "") || Object.keys(node.webhook).some((key) => key !== "secret"))
      problems.push(`${name}: webhook must be { "secret": "..." }, 16 or more letters, digits, - and _`);
  }
  if (kind === "event") {
    const event = node.event;
    if (!isObject(event)) problems.push(`${name}: event must be { "on": ["done"] }`);
    else {
      for (const key of Object.keys(event)) if (!EVENT_KEYS.includes(key)) problems.push(`${name}: event has no field "${key}"`);
      if (!Array.isArray(event.on) || event.on.length === 0 || event.on.some((one) => !EVENTS.includes(one))) problems.push(`${name}: event on must list ${EVENTS.join(", ")}`);
      if (event.program !== undefined && (typeof event.program !== "string" || !event.program)) problems.push(`${name}: event program must be a program's name, like claude`);
      if (event.folder !== undefined && !isFolder(event.folder)) problems.push(`${name}: event folder must be a folder, like ~/code/app`);
      if (event.title !== undefined && typeof event.title !== "string") problems.push(`${name}: event title must be text`);
    }
  }
  if (kind === "file") {
    const file = node.file;
    if (!isObject(file)) problems.push(`${name}: file must be { "folder": "~/Downloads" }`);
    else {
      for (const key of Object.keys(file)) if (!FILE_KEYS.includes(key)) problems.push(`${name}: file has no field "${key}"`);
      if (!isFolder(file.folder)) problems.push(`${name}: file folder must be a folder, like ~/Downloads`);
      if (file.match !== undefined && (typeof file.match !== "string" || !file.match || file.match.includes("/"))) problems.push(`${name}: file match must be a name pattern, like *.pdf`);
    }
  }
}

const isPoint = (value) => Array.isArray(value) && value.length === 2 && value.every((one) => typeof one === "number" && Number.isFinite(one));

function checkNotes(value, graph, problems) {
  if (value.notes === undefined) return new Set();
  if (!Array.isArray(value.notes)) {
    problems.push("notes must be a list");
    return new Set();
  }
  const ids = new Set();
  value.notes.forEach((note, index) => {
    if (!isObject(note) || typeof note.id !== "string" || !note.id) {
      problems.push(`note ${index + 1} needs an id`);
      return;
    }
    const where = `note "${note.id}"`;
    if (ids.has(note.id) || graph.byId.has(note.id)) problems.push(`${where}: another note or step has this id`);
    ids.add(note.id);
    if (!NOTE_KINDS.includes(note.kind)) problems.push(`${where}: kind must be note, text, rect or ink`);
    if (note.kind === "ink") {
      if (!Array.isArray(note.points) || note.points.length < 2 || !note.points.every(isPoint)) problems.push(`${where}: points must be a list of at least two [x, y]`);
    } else if (!isPoint(note.at)) problems.push(`${where}: at must be [x, y]`);
    if ((note.kind === "note" || note.kind === "rect") && note.size !== undefined && !(isPoint(note.size) && note.size.every((one) => one > 0))) problems.push(`${where}: size must be [width, height]`);
    if (note.text !== undefined && typeof note.text !== "string") problems.push(`${where}: text must be text`);
    if (note.tone !== undefined && !NOTE_TONES.includes(note.tone)) problems.push(`${where}: tone must be one of ${NOTE_TONES.join(", ")}`);
  });
  return ids;
}

function checkGroups(value, graph, problems, notes = new Set()) {
  if (value.groups === undefined) return;
  if (!Array.isArray(value.groups)) {
    problems.push("groups must be a list");
    return;
  }
  const ids = new Set();
  const owner = new Map();
  value.groups.forEach((group, index) => {
    const where = isObject(group) && typeof group.id === "string" ? `group "${group.id}"` : `group ${index + 1}`;
    if (!isObject(group) || typeof group.id !== "string" || !group.id) {
      problems.push(`${where} needs an id`);
      return;
    }
    if (ids.has(group.id)) problems.push(`two groups are called "${group.id}"`);
    ids.add(group.id);
    if (group.title !== undefined && typeof group.title !== "string") problems.push(`${where}: title must be text`);
    if (!Array.isArray(group.nodes) || !group.nodes.length) {
      problems.push(`${where}: nodes must list at least one step`);
      return;
    }
    for (const id of group.nodes) {
      if (!graph.byId.has(id) && !notes.has(id)) problems.push(`${where}: there is no step or note "${id}"`);
      else if (owner.has(id)) problems.push(`step "${id}" is in two groups, "${owner.get(id)}" and "${group.id}"`);
      else owner.set(id, group.id);
    }
  });
}

function checkEdges(value, graph, problems) {
  if (!Array.isArray(value.edges ?? [])) {
    problems.push("edges must be a list");
    return;
  }
  const seen = new Set();
  (value.edges ?? []).forEach((edge, index) => {
    const name = `connection ${index + 1}`;
    if (!isObject(edge)) {
      problems.push(`${name} must be an object`);
      return;
    }
    for (const key of Object.keys(edge)) if (!EDGE_FIELDS.includes(key)) problems.push(`${name}: unknown field "${key}"`);
    const from = graph.byId.get(edge.from);
    const to = graph.byId.get(edge.to);
    if (!from) problems.push(`${name}: there is no step "${edge.from}"`);
    if (!to) problems.push(`${name}: there is no step "${edge.to}"`);
    if (!from || !to) return;
    const label = `${edge.from} → ${edge.to}`;
    if (nodeKind(to) === "start") problems.push(`${label}: nothing connects into start`);
    else if (TRIGGERS.includes(nodeKind(to))) problems.push(`${label}: nothing connects into a trigger`);
    if (OUTPUTS.includes(nodeKind(from))) problems.push(`${label}: an output sends nothing on, so nothing connects out of it`);
    if (nodeKind(from) === "condition") {
      if (!["yes", "no"].includes(edge.branch)) problems.push(`${label}: a connection out of a condition needs branch "yes" or "no"`);
    } else if (edge.branch !== undefined) problems.push(`${label}: only a condition's connections have a branch`);
    const mismatch = typeProblem(from, to);
    if (mismatch) problems.push(`${label}: ${mismatch}`);
    const key = `${edge.from}|${edge.to}|${edge.branch ?? ""}`;
    if (seen.has(key)) problems.push(`${label}: this connection is there twice`);
    seen.add(key);
    const loop = graph.edges.find((other) => other.from === edge.from && other.to === edge.to && other.branch === edge.branch && isLoop(graph, other));
    if (loop) {
      if (!(Number.isInteger(edge.max) && edge.max >= 1)) problems.push(`${label} goes back: give it max, how many times it may go back`);
    } else if (edge.max !== undefined) problems.push(`${label}: max only goes on a connection that goes back`);
  });
}

export function checkWorkflow(value) {
  const problems = [];
  if (!isObject(value)) return ["the file must hold one JSON object"];
  if (Object.hasOwn(value, "steps")) return ["this is the first format, with steps: workflows now have nodes and edges (run workflow format)"];
  for (const key of Object.keys(value)) if (!TOP.includes(key)) problems.push(`unknown field "${key}"`);
  if (value.title !== undefined && typeof value.title !== "string") problems.push("title must be text");
  if (value.about !== undefined && typeof value.about !== "string") problems.push("about must be text");
  if (value.worktree !== undefined) {
    if (typeof value.worktree !== "boolean" && (typeof value.worktree !== "string" || value.worktree.trim() === "")) problems.push('worktree must be true, false or a branch name like "wf/{{run.workflow}}-{{run.number}}"');
    else if (typeof value.worktree === "string")
      for (const ref of templateRefs(value.worktree)) {
        const [head, field, ...rest] = ref.split(".");
        const known = rest.length === 0 && ((head === "input" && isObject(value.inputs) && Object.hasOwn(value.inputs, field)) || (head === "run" && ["workflow", "number"].includes(field)));
        if (!known) problems.push(`worktree: {{${ref}}} is not an input, run.workflow or run.number`);
      }
  }
  const inputs = checkInputs(value, problems);
  if (!Array.isArray(value.nodes) || value.nodes.length === 0) return [...problems, "nodes must be a list with at least a start"];
  const graph = graphOf(value);
  const seen = new Set();
  value.nodes.forEach((node, index) => checkNode(node, index, graph, inputs, problems, seen));
  const starts = value.nodes.filter((node) => nodeKind(node) === "start").length;
  if (starts !== 1) problems.push(starts === 0 ? "add a start step: the run begins there" : "a workflow has one start step");
  checkEdges(value, graph, problems);
  checkGroups(value, graph, problems, checkNotes(value, graph, problems));
  if (value.locked !== undefined && typeof value.locked !== "boolean") problems.push("locked must be true or false");
  const secrets = value.nodes.filter((node) => nodeKind(node) === "webhook" && isObject(node.webhook)).map((node) => node.webhook.secret);
  if (new Set(secrets).size !== secrets.length) problems.push("two webhooks share a secret: give each its own");
  return problems;
}

export function warnings(workflow) {
  const graph = graphOf(workflow);
  const risky = graph.nodes.flatMap((node) => {
    const flags = (node.agent ?? []).filter((part) => RISKY.includes(part));
    return flags.length ? [`step "${node.id}" runs its agent with ${flags.join(" ")}: it acts without asking`] : [];
  });
  const stranded = graph.entries.length ? graph.nodes.filter((node) => !graph.reachable.has(node.id)).map((node) => `step "${node.id}" is not connected from start or a trigger: it never runs`) : [];
  return [...risky, ...stranded];
}

export function parseWorkflow(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { ok: false, problems: [`not valid JSON: ${error.message}`] };
  }
  const problems = checkWorkflow(value);
  return problems.length ? { ok: false, problems, value: isObject(value) ? value : null } : { ok: true, workflow: value };
}
