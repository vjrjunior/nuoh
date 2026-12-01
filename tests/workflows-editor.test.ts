import { describe, expect, test } from "bun:test";
import { HISTORY, history, record, redo, undo } from "../lib/canvas/history.js";
import { checkWorkflow } from "../lib/workflow-check.js";
import {
  addKinds,
  addNode,
  addNote,
  duplicateNotes,
  moveNotes,
  removeNotes,
  setNote,
  alignNodes,
  answerText,
  blank,
  connect,
  duplicateNode,
  duplicateNodes,
  FIELDS,
  fieldsOf,
  fieldValue,
  fileName,
  groupNodes,
  groupOf,
  joinArgs,
  LOOP_MAX,
  modelOf,
  moveNode,
  newId,
  parseAnswer,
  removeNode,
  removeNodes,
  renameGroup,
  renameNode,
  replaceSettings,
  sameValue,
  serialize,
  setAgent,
  setField,
  setLocked,
  setLoopMax,
  splitArgs,
  ungroupNodes,
} from "../mods/workflows/editor.js";

const FLOW = {
  title: "Flow",
  nodes: [
    { id: "start", start: {}, at: [0, 0] },
    { id: "implement", agent: ["claude"], task: "Do it", at: [400, 0] },
    { id: "test", run: ["bun", "test"], at: [800, 0] },
    { id: "check", condition: "{{test.exit}} = 0", at: [1200, 0] },
    { id: "fix", continue: "implement", task: "Fix {{test.output}}", at: [1600, 200] },
  ],
  edges: [
    { from: "start", to: "implement" },
    { from: "implement", to: "test" },
    { from: "test", to: "check" },
    { from: "check", to: "fix", branch: "no" },
  ],
};

describe("connecting", () => {
  test("refuses what can't run, with the reason the canvas shows", () => {
    expect(connect(FLOW, "test", "test").error).toBe("A node cannot connect to itself");
    expect(connect(FLOW, "start", "implement").error).toBe("Already connected");
    expect(connect(FLOW, "test", "start").error).toBe("Nothing connects into start");
    expect(connect(FLOW, "check", "implement").error).toBe("Pick yes or no");
    const shot = { ...FLOW, nodes: [...FLOW.nodes, { id: "shot", agent: ["claude"], task: "Take it", gives: "image", at: [0, 400] }, { id: "ship", approve: "Ship it?", at: [400, 400] }] };
    expect(connect(shot, "shot", "ship").error).toBe("ship takes text; shot gives an image");
    expect(connect(shot, "shot", "fix").error).toBeUndefined();
  });

  test("a connection back makes a loop with a max, one forward doesn't", () => {
    const back = connect(FLOW, "fix", "test");
    expect(back.loop).toBe(true);
    expect(back.workflow.edges.at(-1)).toEqual({ from: "fix", to: "test", max: LOOP_MAX });
    expect(checkWorkflow(back.workflow)).toEqual([]);
    const forward = connect(FLOW, "check", "implement", "yes");
    expect(forward.loop).toBe(true);
    const plain = connect(FLOW, "start", "test");
    expect(plain.loop).toBe(false);
    expect(plain.workflow.edges.at(-1)).toEqual({ from: "start", to: "test" });
    expect(setLoopMax(back.workflow, back.workflow.edges.length - 1, 5).edges.at(-1).max).toBe(5);
  });
});

describe("nodes", () => {
  test("a node added from an output is connected to it, snapped to 8px", () => {
    const made = addNode(FLOW, "approve", { x: 2003, y: 13 }, { from: "fix" });
    expect(made.id).toBe("approve");
    expect(made.workflow.nodes.at(-1)).toEqual({ id: "approve", approve: "Go on?", at: [2000, 16] });
    expect(made.workflow.edges.at(-1)).toEqual({ from: "fix", to: "approve" });
    const again = addNode(made.workflow, "approve", { x: 0, y: 0 });
    expect(again.id).toBe("approve-2");
    expect(newId(FLOW, "test")).toBe("test-2");
  });

  test("an output added from a step takes its result; nothing connects out of an output", () => {
    const notify = addNode(FLOW, "notify", { x: 0, y: 0 }, { from: "test" });
    expect(notify.workflow.nodes.at(-1)).toMatchObject({ id: "notify", notify: "{{test.output}}" });
    expect(checkWorkflow(notify.workflow)).toEqual([]);
    const write = addNode(notify.workflow, "write", { x: 0, y: 0 }, { from: "test" });
    expect(write.workflow.nodes.at(-1)).toMatchObject({ id: "write", write: "~/notes/{{run.workflow}}.md", text: "{{test.output}}", mode: "append" });
    const comment = addNode(write.workflow, "comment", { x: 0, y: 0 }, { from: "test" });
    expect(comment.workflow.nodes.at(-1)).toMatchObject({ id: "comment", comment: "github", on: "", text: "{{test.output}}" });
    expect(connect(comment.workflow, "notify", "fix").error).toBe("An output sends nothing on");
    const renamed = renameNode(comment.workflow, "test", "tests").workflow;
    expect(renamed.nodes.find((node: { id: string }) => node.id === "write")).toMatchObject({ text: "{{tests.output}}" });
    expect(renamed.nodes.find((node: { id: string }) => node.id === "notify")).toMatchObject({ notify: "{{tests.output}}" });
    expect(setField(renamed, "notify", "title", "").nodes.find((node: { id: string }) => node.id === "notify")).not.toHaveProperty("title");
  });

  test("a trigger starts in the given folder, takes no connection in, and keeps its fields nested", () => {
    const made = addNode(FLOW, "schedule", { x: 0, y: 0 }, null, { folder: "~/app" });
    expect(made.workflow.nodes.at(-1)).toMatchObject({ id: "schedule", schedule: { at: ["09:00"], days: ["mon", "tue", "wed", "thu", "fri"] }, folder: "~/app" });
    expect(connect(made.workflow, "test", "schedule").error).toBe("Nothing connects into a trigger");
    const hook = addNode(made.workflow, "webhook", { x: 0, y: 0 }, null, { folder: "~/app", secret: "abcdefghijklmnopqrstuvwx" });
    expect(hook.workflow.nodes.at(-1)).toMatchObject({ webhook: { secret: "abcdefghijklmnopqrstuvwx" } });
    const copy = duplicateNode(hook.workflow, "webhook", "zyxwvutsrqponmlkjihgfedc");
    expect(copy.workflow.nodes.at(-1)).toMatchObject({ id: "webhook-2", webhook: { secret: "zyxwvutsrqponmlkjihgfedc" } });
    let next = setField(made.workflow, "schedule", "schedule.at", "08:00, 13:30 ");
    expect(next.nodes.at(-1).schedule).toEqual({ at: ["08:00", "13:30"], days: ["mon", "tue", "wed", "thu", "fri"] });
    next = setField(next, "schedule", "schedule.days", null);
    expect(next.nodes.at(-1).schedule).toEqual({ at: ["08:00", "13:30"] });
    next = setField(next, "schedule", "input.task", "Review");
    expect(next.nodes.at(-1).inputs).toEqual({ task: "Review" });
    next = setField(next, "schedule", "input.task", "");
    expect(next.nodes.at(-1)).not.toHaveProperty("inputs");
    expect(serialize(next).indexOf('"schedule"')).toBeLessThan(serialize(next).indexOf('"folder"'));
  });

  test("a same-agent step continues the nearest agent above it", () => {
    const made = addNode(FLOW, "continue", { x: 0, y: 0 }, { from: "check", branch: "yes" });
    expect(made.workflow.nodes.at(-1)).toMatchObject({ continue: "implement", task: "" });
    expect(made.workflow.edges.at(-1)).toEqual({ from: "check", to: "again", branch: "yes" });
    expect(addNode(FLOW, "condition", { x: 0, y: 0 }, { from: "test" }).workflow.nodes.at(-1).condition).toBe("{{test.output}} set");
  });

  test("moving snaps; deleting takes its connections; start stays", () => {
    expect(moveNode(FLOW, "test", { x: 803, y: -5 }).nodes[2].at).toEqual([800, -8]);
    const gone = removeNode(FLOW, "test");
    expect(gone.nodes.map((node) => node.id)).not.toContain("test");
    expect(gone.edges).toEqual([
      { from: "start", to: "implement" },
      { from: "check", to: "fix", branch: "no" },
    ]);
    expect(removeNode(FLOW, "start")).toBe(FLOW);
  });

  test("duplicating copies the step beside it with a new name", () => {
    const made = duplicateNode(FLOW, "implement");
    expect(made.id).toBe("implement-2");
    expect(made.workflow.nodes.at(-1)).toEqual({ id: "implement-2", agent: ["claude"], task: "Do it", at: [432, 32] });
    expect(duplicateNode(FLOW, "start").id).toBeNull();
  });

  test("renaming follows into connections, continues and templates", () => {
    const made = renameNode(FLOW, "test", "unit");
    expect(made.workflow.edges[1]).toEqual({ from: "implement", to: "unit" });
    expect(made.workflow.nodes.find((node) => node.id === "check")?.condition).toBe("{{unit.exit}} = 0");
    expect(made.workflow.nodes.find((node) => node.id === "fix")?.task).toBe("Fix {{unit.output}}");
    expect(renameNode(FLOW, "implement", "build").workflow.nodes.find((node) => node.id === "fix")?.continue).toBe("build");
    expect(renameNode(FLOW, "test", "fix").error).toBe("Another step has this name");
    expect(renameNode(FLOW, "test", "input").error).toBe('"input" is taken');
    expect(renameNode(FLOW, "test", "9 lives").error).toContain("letter");
  });
});

describe("what a step gives", () => {
  test("Gives image or file drops the answer fields, since the answer is a path; text takes the field away", () => {
    const typed = { ...FLOW, nodes: FLOW.nodes.map((node) => (node.id === "implement" ? { ...node, answer: { ok: "boolean" } } : node)) };
    const image = setField(typed, "implement", "gives", "image").nodes[1];
    expect(image).toMatchObject({ gives: "image" });
    expect(image).not.toHaveProperty("answer");
    expect(setField({ ...typed, nodes: [typed.nodes[0], image] }, "implement", "gives", "text").nodes[1]).not.toHaveProperty("gives");
    const text = serialize(setField(FLOW, "test", "gives", "file"));
    expect(text.indexOf('"gives": "file"')).toBeGreaterThan(text.indexOf('"id": "test"'));
    expect(text.indexOf('"gives": "file"')).toBeLessThan(text.indexOf('"at": [800, 0]'));
  });
});

describe("settings from an earlier run", () => {
  test("puts back every setting but keeps where the step sits", () => {
    const placed = { ...FLOW, nodes: FLOW.nodes.map((node) => (node.id === "implement" ? { ...node, size: [320, 200] } : node)) };
    const next = replaceSettings(placed, "implement", { id: "implement", agent: ["codex"], task: "Do it differently", at: [9, 9] });
    expect(next.nodes[1]).toEqual({ id: "implement", agent: ["codex"], task: "Do it differently", at: [400, 0], size: [320, 200] });
    expect(next.nodes[2]).toBe(placed.nodes[2]);
    expect(replaceSettings(placed, "nope", { id: "nope" })).toEqual(placed);
  });
});

describe("fields", () => {
  test("a command is split like a shell would, and shown back the same way", () => {
    expect(splitArgs(`gh pr create --title "Ship it" --body ''`)).toEqual(["gh", "pr", "create", "--title", "Ship it", "--body", ""]);
    expect(joinArgs(["gh", "--title", "Ship it", ""])).toBe(`gh --title "Ship it" ""`);
    expect(setField(FLOW, "test", "run", "bun test --bail").nodes[2].run).toEqual(["bun", "test", "--bail"]);
  });

  test("the agent and its model live in the argv", () => {
    const withModel = setField(FLOW, "implement", "model", "opus").nodes[1].agent;
    expect(withModel).toEqual(["claude", "--model", "opus"]);
    expect(modelOf(withModel)).toBe("opus");
    expect(setAgent(withModel, ["codex"])).toEqual(["codex", "--model", "opus"]);
    expect(setField({ ...FLOW, nodes: [{ id: "implement", agent: withModel }] }, "implement", "model", "").nodes[0].agent).toEqual(["claude"]);
  });

  test("allowFail and answer come and go; show is dropped when empty", () => {
    const allowed = setField(FLOW, "test", "allowFail", true);
    expect(allowed.nodes[2].allowFail).toBe(true);
    expect("allowFail" in setField(allowed, "test", "allowFail", false).nodes[2]).toBe(false);
    expect("show" in setField({ nodes: [{ id: "g", approve: "Go?", show: "x" }], edges: [] }, "g", "show", "").nodes[0]).toBe(false);
    const parsed = parseAnswer("verdict: approve|changes, notes: text?, count");
    expect(parsed).toEqual({ answer: { verdict: "approve|changes", notes: "text?", count: "text" }, problems: [] });
    expect(answerText(parsed.answer)).toBe("verdict: approve|changes, notes: text?, count: text");
    expect(parseAnswer("9x: text, ok: colour").problems).toEqual(['"9x" is not a usable field name', "ok: use text, number, boolean or a|b|c, with ? when optional"]);
    expect("answer" in setField(setField(FLOW, "implement", "answer", parsed.answer), "implement", "answer", {}).nodes[1]).toBe(false);
  });

  test("each kind of step has its own text fields, and a trigger one per input", () => {
    const inputs = { task: { label: "Task" }, pr: {} };
    expect(fieldsOf(FLOW.nodes[1], FLOW)).toEqual(["task", "model"]);
    expect(fieldsOf(FLOW.nodes[2], FLOW)).toEqual(["run"]);
    expect(fieldsOf(FLOW.nodes[4], FLOW)).toEqual(["task"]);
    expect(fieldsOf({ id: "go", approve: "Go?" }, FLOW)).toEqual(FIELDS.approve);
    expect(fieldsOf({ id: "s", start: {} }, FLOW)).toEqual([]);
    expect(fieldsOf({ id: "s", start: {} }, { ...FLOW, worktree: true })).toEqual(["worktree"]);
    expect(fieldsOf({ id: "nightly", schedule: { at: ["09:00"] }, folder: "~/app" }, { ...FLOW, inputs })).toEqual(["schedule.at", "input.task", "input.pr"]);
    expect(fieldsOf({ id: "often", schedule: { every: "30m" }, folder: "~/app" }, FLOW)).toEqual(["schedule.every"]);
    expect(fieldsOf({ id: "hook", webhook: { secret: "s" }, folder: "~/app" }, { ...FLOW, inputs })).toEqual(["input.task", "input.pr"]);
  });

  test("a field shows the node's value as text", () => {
    const node = { id: "x", run: ["bun", "test", "--bail"], agent: ["claude", "--model", "opus"], schedule: { at: ["09:00", "14:00"] }, inputs: { task: "login" }, task: "Do it" };
    expect(fieldValue(node, "run")).toBe("bun test --bail");
    expect(fieldValue(node, "model")).toBe("opus");
    expect(fieldValue(node, "schedule.at")).toBe("09:00, 14:00");
    expect(fieldValue(node, "input.task")).toBe("login");
    expect(fieldValue(node, "input.pr")).toBe("");
    expect(fieldValue(node, "event.title")).toBe("");
    expect(fieldValue(node, "task")).toBe("Do it");
    expect(fieldValue(node, "show")).toBe("");
    expect(fieldValue(node, "worktree", { worktree: "wf/{{input.task}}" })).toBe("wf/{{input.task}}");
    expect(fieldValue(node, "worktree", { worktree: true })).toBe("wf/{{run.workflow}}-{{run.number}}");
  });

  test("text that reads the same as the field's value is no change", () => {
    const node = { id: "x", run: ["bun", "test"], schedule: { at: ["09:00", "14:00"] }, task: "Do it" };
    expect(sameValue("run", "bun   test", node)).toBe(true);
    expect(sameValue("run", "bun test --bail", node)).toBe(false);
    expect(sameValue("schedule.at", "09:00 14:00", node)).toBe(true);
    expect(sameValue("schedule.at", "09:00", node)).toBe(false);
    expect(sameValue("task", "Do it", node)).toBe(true);
    expect(sameValue("task", "Do it ", node)).toBe(false);
    expect(sameValue("worktree", "  ", node, { worktree: true })).toBe(true);
    expect(sameValue("worktree", "wf/x", node, { worktree: "wf/x" })).toBe(true);
    expect(sameValue("worktree", "wf/y", node, { worktree: "wf/x" })).toBe(false);
  });
});

describe("the add menu", () => {
  test("it filters the kinds by label or kind, and offers no trigger for a pulled connection", () => {
    expect(addKinds("", null).map((entry) => entry.kind)).toEqual(["schedule", "webhook", "event", "file", "agent", "continue", "run", "condition", "approve", "notify", "write", "comment"]);
    expect(addKinds("", { from: "start", branch: null }).some((entry) => entry.group === "Triggers")).toBe(false);
    expect(addKinds("same", null).map((entry) => entry.kind)).toEqual(["continue"]);
    expect(addKinds("approve", null).map((entry) => entry.kind)).toEqual(["approve"]);
    expect(addKinds("file", null).map((entry) => entry.kind)).toEqual(["file", "write"]);
    expect(addKinds("file", { from: "start" }).map((entry) => entry.kind)).toEqual(["write"]);
    expect(addKinds("nothing like it", null)).toEqual([]);
  });
});

describe("history", () => {
  test("typing in one field is one step back; another change starts a new one", () => {
    let state = history();
    let present = FLOW;
    const type = (text: string) => {
      state = record(state, present, "implement:task");
      present = setField(present, "implement", "task", text);
    };
    type("D");
    type("Do");
    type("Do that");
    state = record(state, present);
    present = moveNode(present, "test", { x: 0, y: 0 });
    expect(state.past).toHaveLength(2);
    let back = undo(state, present)!;
    expect(back.model.nodes[1].task).toBe("Do that");
    back = undo(back.state, back.model)!;
    expect(back.model).toBe(FLOW);
    expect(undo(back.state, back.model)).toBeNull();
    const forward = redo(back.state, back.model)!;
    expect(forward.model.nodes[1].task).toBe("Do that");
  });

  test("keeps the last 100 steps", () => {
    let state = history();
    for (let i = 0; i < HISTORY + 20; i += 1) state = record(state, { n: i } as never);
    expect(state.past).toHaveLength(HISTORY);
    expect((state.past[0] as unknown as { n: number }).n).toBe(20);
  });
});

describe("the file", () => {
  test("keeps the format's key order and writes places on one line", () => {
    const text = serialize({ edges: [{ to: "a", from: "start" }], nodes: [{ at: [8, 16], task: "x", agent: ["claude"], id: "a" }], title: "T" });
    expect(text).toBe(`{
  "title": "T",
  "nodes": [
    {
      "id": "a",
      "agent": [
        "claude"
      ],
      "task": "x",
      "at": [8, 16]
    }
  ],
  "edges": [
    {
      "from": "start",
      "to": "a"
    }
  ]
}
`);
  });

  test("a blank workflow is valid and its file name is free", () => {
    expect(checkWorkflow(blank("New workflow"))).toEqual([]);
    expect(fileName("New workflow", ["new-workflow", "new-workflow-2"])).toBe("new-workflow-3");
    expect(fileName("!!!", [])).toBe("workflow");
  });
});

describe("several steps at once", () => {
  const flow = () => ({
    title: "Pair",
    nodes: [
      { id: "start", start: {}, at: [0, 0] },
      { id: "a", run: ["x"], at: [0, 200] },
      { id: "b", run: ["y"], at: [400, 240] },
      { id: "c", run: ["z"], at: [1000, 90] },
    ],
    edges: [
      { from: "start", to: "a" },
      { from: "a", to: "b" },
      { from: "b", to: "c" },
    ],
  });
  const boxes = { a: { x: 0, y: 200, w: 300, h: 100 }, b: { x: 400, y: 240, w: 300, h: 60 }, c: { x: 1000, y: 90, w: 300, h: 140 } };

  test("delete takes every step but start, with its connections and its place in a group", () => {
    const grouped = groupNodes(flow(), ["a", "b"]).workflow;
    const next = removeNodes(grouped, ["start", "a"]);
    expect(next.nodes.map((node) => node.id)).toEqual(["start", "b", "c"]);
    expect(next.edges).toEqual([{ from: "b", to: "c" }]);
    expect(next.groups).toEqual([{ id: "group-1", title: "Group 1", nodes: ["b"] }]);
    expect(removeNodes(next, ["b"]).groups).toBeUndefined();
  });

  test("duplicate copies the steps and the connections between them", () => {
    const made = duplicateNodes(flow(), ["a", "b"]);
    expect(made.ids).toEqual(["a-2", "b-2"]);
    expect(made.workflow.edges.slice(-1)).toEqual([{ from: "a-2", to: "b-2" }]);
    expect(made.workflow.nodes.find((node) => node.id === "b-2")?.at).toEqual([432, 272]);
  });

  test("align lines up edges and centres exactly, and spreads with equal gaps", () => {
    const at = (workflow: { nodes: { id: string; at?: number[] }[] }) => Object.fromEntries(workflow.nodes.filter((node) => node.id !== "start").map((node) => [node.id, node.at]));
    expect(at(alignNodes(flow(), ["a", "b", "c"], "top", boxes))).toEqual({ a: [0, 90], b: [400, 90], c: [1000, 90] });
    expect(at(alignNodes(flow(), ["a", "b", "c"], "middle", boxes))).toEqual({ a: [0, 145], b: [400, 165], c: [1000, 125] });
    expect(at(alignNodes(flow(), ["a", "b", "c"], "bottom", boxes))).toEqual({ a: [0, 200], b: [400, 240], c: [1000, 160] });
    expect(at(alignNodes(flow(), ["a", "b", "c"], "right", boxes))).toEqual({ a: [1000, 200], b: [1000, 240], c: [1000, 90] });
    expect(at(alignNodes(flow(), ["a", "b", "c"], "across", boxes))).toEqual({ a: [0, 200], b: [500, 240], c: [1000, 90] });
    expect(alignNodes(flow(), ["a"], "left", boxes)).toEqual(flow());
  });

  test("a group takes its steps out of any other group, keeps their names when renamed, and goes away on ungroup", () => {
    const first = groupNodes(flow(), ["a", "b"], "Build");
    const second = groupNodes(first.workflow, ["b", "c"]);
    expect(second.workflow.groups).toEqual([
      { id: "group-1", title: "Build", nodes: ["a"] },
      { id: "group-2", title: "Group 2", nodes: ["b", "c"] },
    ]);
    expect(groupOf(second.workflow, "c")?.id).toBe("group-2");
    const renamed = renameNode(renameGroup(second.workflow, "group-2", "  Ship  "), "c", "deploy").workflow;
    expect(renamed.groups[1]).toEqual({ id: "group-2", title: "Ship", nodes: ["b", "deploy"] });
    expect(ungroupNodes(renamed, ["b"]).groups).toEqual([{ id: "group-1", title: "Build", nodes: ["a"] }]);
    expect(checkWorkflow(renamed)).toEqual([]);
  });

  test("locked is written only when on, after worktree, and groups after the edges", () => {
    const locked = setLocked(groupNodes(flow(), ["a"]).workflow, true);
    expect(Object.keys(JSON.parse(serialize(locked)))).toEqual(["title", "locked", "nodes", "edges", "groups"]);
    expect(Object.hasOwn(setLocked(locked, false), "locked")).toBe(false);
  });
});

describe("notes and shapes", () => {
  const flow = () => ({ title: "Notes", nodes: [{ id: "start", start: {}, at: [0, 0] }], edges: [] });

  test("each tool adds its kind on the grid with an id no step or note has", () => {
    let workflow: any = flow();
    for (const [kind, extra] of [["note", {}], ["text", {}], ["rect", { w: 203, h: 5 }], ["ink", { points: [[1.4, 2.6], [10, 20]] }]] as const) workflow = addNote(workflow, kind, { x: 13, y: 21 }, extra).workflow;
    workflow = addNote(workflow, "note", { x: 0, y: 0 }).workflow;
    expect(workflow.notes).toEqual([
      { id: "note-1", kind: "note", at: [16, 24], size: [160, 104], text: "", tone: "accent" },
      { id: "text-1", kind: "text", at: [16, 24], text: "Text" },
      { id: "rect-1", kind: "rect", at: [16, 24], size: [200, 16], tone: "accent" },
      { id: "ink-1", kind: "ink", points: [[1, 3], [10, 20]], tone: "accent" },
      { id: "note-2", kind: "note", at: [0, 0], size: [160, 104], text: "", tone: "accent" },
    ]);
    expect(checkWorkflow(workflow)).toEqual([]);
    expect(Object.keys(JSON.parse(serialize(workflow)))).toEqual(["title", "nodes", "edges", "notes"]);
    expect(serialize(workflow)).toContain('"points": [\n        [1, 3],');
  });

  test("notes move, change, duplicate and go, and a note in a group leaves it", () => {
    let workflow: any = addNote(addNote(flow(), "note", { x: 0, y: 0 }).workflow, "ink", { x: 0, y: 0 }, { points: [[0, 0], [8, 8]] }).workflow;
    workflow = moveNotes(workflow, ["note-1", "ink-1"], { x: 13, y: 5 });
    expect(workflow.notes.map((note: any) => note.at ?? note.points)).toEqual([[16, 8], [[13, 5], [21, 13]]]);
    workflow = setNote(workflow, "note-1", { text: "Ask Codex", tone: "done" });
    expect(workflow.notes[0]).toMatchObject({ text: "Ask Codex", tone: "done" });
    const copied = duplicateNotes(workflow, ["note-1", "ink-1"]);
    expect(copied.ids).toEqual(["note-2", "ink-2"]);
    expect(copied.workflow.notes.at(-1).points).toEqual([[45, 37], [53, 45]]);
    workflow = groupNodes(workflow, ["note-1", "start"]).workflow;
    expect(workflow.groups[0].nodes).toEqual(["note-1", "start"]);
    workflow = removeNotes(workflow, ["note-1", "ink-1"]);
    expect(workflow.notes).toBeUndefined();
    expect(workflow.groups[0].nodes).toEqual(["start"]);
  });
});
