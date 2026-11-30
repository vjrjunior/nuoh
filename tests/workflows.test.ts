import { describe, expect, test } from "bun:test";
import { graphOf } from "../lib/workflow.js";
import { runStatus, STARTING_MS } from "../lib/workflow-run.js";
import "./app-mocks";

const {
  authorPrompt,
  chooseAgent,
  commentTargets,
  duration,
  editPrompt,
  groupRuns,
  historyCount,
  historyDots,
  historyFor,
  inputsOf,
  inShape,
  liveRuns,
  loopLabel,
  missingInputs,
  nodeHistory,
  RUN_POPUP,
  runActions,
  runArgs,
  runLine,
  runPopupHeight,
  sameSettings,
  settingsOf,
  agentLabel,
  chipProblem,
  refQuery,
  refsFor,
  shownRefs,
  tokensOf,
  untokened,
  edgeState,
  itemOf,
  nodeMeta,
  pillOf,
  programAgent,
  resultOf,
  stepMatches,
  switcherHeight,
  targetNamed,
  viewsOf,
  webhookUrl,
} = await import("../mods/workflows/logic.js");

const WORKFLOW = {
  title: "Flow",
  inputs: { task: { label: "Task", required: true }, branch: { default: "main" } },
  nodes: [
    { id: "start", start: {} },
    { id: "implement", agent: ["/usr/local/bin/claude", "--model", "opus"], task: "Do {{input.task}}" },
    { id: "test", run: ["bun", "test"] },
    { id: "review", agent: ["codex"], task: "Review", answer: { blocking: "number" } },
    { id: "check", condition: "{{review.blocking}} > 0" },
    { id: "fix", continue: "implement", task: "Fix it" },
    { id: "ship", approve: "Ship {{input.task}}?", show: "{{review.blocking}} left" },
  ],
  edges: [
    { from: "start", to: "implement" },
    { from: "implement", to: "test" },
    { from: "test", to: "review" },
    { from: "review", to: "check" },
    { from: "check", to: "fix", branch: "yes" },
    { from: "check", to: "ship", branch: "no" },
    { from: "fix", to: "test", max: 3 },
  ],
};

const run = (over: Record<string, unknown> = {}) => ({
  id: "flow-2",
  workflow: "flow",
  number: 2,
  inputs: { task: "login" },
  status: "approval",
  created: 1_000_000,
  epoch: { test: 1, review: 1, check: 1, fix: 1, ship: 1 },
  steps: [
    { id: "start", status: "done", epoch: 0 },
    { id: "implement", status: "done", output: "Did it", terminal: "t5", epoch: 0 },
    { id: "test", status: "done", output: "1 fail", exit: 1, epoch: 0 },
    { id: "review", status: "done", output: "{}", fields: { blocking: 1 }, epoch: 0 },
    { id: "check", status: "done", output: "yes", epoch: 0 },
    { id: "ship", status: "skipped", epoch: 0 },
    { id: "fix", status: "done", output: "Fixed", epoch: 0 },
    { id: "test", status: "done", output: "pass", exit: 0, epoch: 1 },
    { id: "review", status: "done", output: "{}", fields: { blocking: 0 }, epoch: 1 },
    { id: "check", status: "done", output: "no", epoch: 1 },
    { id: "fix", status: "skipped", epoch: 1 },
    { id: "ship", status: "approval", epoch: 1 },
  ],
  ...over,
});

describe("runs", () => {
  test("group by workflow, newest first, ignoring folders that are not runs", () => {
    expect(groupRuns(["flow-2", "flow-10", "other-1", "junk", "flow-x"])).toEqual({
      flow: [
        { id: "flow-10", number: 10 },
        { id: "flow-2", number: 2 },
      ],
      other: [{ id: "other-1", number: 1 }],
    });
  });

  test("a run is live while its runner's terminal is", () => {
    const live = liveRuns([{ labels: { "nuoh.workflow": "flow-2" } }, { labels: { "nuoh.workflow": "flow-2:implement" } }, { labels: { "nuoh.workflow": "flow-1" }, state: "finished" }, { labels: {} }]);
    expect([...live]).toEqual(["flow-2"]);
    expect(runStatus(run(), live.has("flow-2"), 0)).toBe("approval");
    expect(runStatus(run({ id: "flow-3" }), live.has("flow-3"), 0)).toBe("interrupted");
    expect(runStatus(run({ status: "done" }), false, 0)).toBe("done");
    expect(runStatus(run({ status: "starting" }), false, 1_000_000 + STARTING_MS - 1)).toBe("starting");
    expect(runStatus(run({ status: "starting" }), false, 1_000_000 + STARTING_MS)).toBe("interrupted");
    expect(runStatus(null, true, 0)).toBeNull();
  });

  test("each status offers its actions", () => {
    expect(runActions("approval")).toEqual(["stop"]);
    expect(runActions("running")).toEqual(["stop"]);
    expect(runActions("interrupted")).toEqual(["resume", "stop"]);
    expect(runActions("failed")).toEqual(["retry"]);
    expect(runActions("stopped")).toEqual(["retry"]);
    expect(runActions("done")).toEqual([]);
  });

  test("the line says when it started and, once over, how long it took", () => {
    const now = 1_000_000 + 5 * 60_000;
    expect(runLine(run(), "approval", now)).toBe("5m ago");
    expect(runLine(run({ status: "done", ended: 1_000_000 + 125_000 }), "done", now)).toBe("5m ago · 2m");
    expect(duration(0, 45_000)).toBe("");
    expect(duration(1, 45_001)).toBe("45s");
    expect(duration(1, 1 + 3725_000)).toBe("1h 2m");
  });
});

describe("templates as chips", () => {
  test("finds each {{ref}} in a text as a token, spaces inside the braces trimmed", () => {
    expect(tokensOf("Do {{input.task}} then {{ review.blocking }}.")).toEqual([
      { range: { start: 3, end: 17 }, token: { id: "ref-3", text: "{{input.task}}", label: "input.task" } },
      { range: { start: 23, end: 44 }, token: { id: "ref-23", text: "{{ review.blocking }}", label: "review.blocking" } },
    ]);
    expect(tokensOf("no braces, {{ open")).toEqual([]);
    expect(tokensOf("{{}} and {{ }}")).toEqual([]);
  });

  test("a {{ref}} typed out in full is found once, apart from the chips already there", () => {
    const text = "Do {{input.task}} then {{fix.output}}";
    expect(untokened({ text, tokens: tokensOf(text).slice(0, 1) }).map((span) => span.token.label)).toEqual(["fix.output"]);
    expect(untokened({ text, tokens: tokensOf(text) })).toEqual([]);
  });

  test("{{ before the cursor opens the list, with what's typed after it as the filter", () => {
    expect(refQuery("Check {{", 8)).toEqual({ start: 6, query: "" });
    expect(refQuery("Check {{impl tail", 12)).toEqual({ start: 6, query: "impl" });
    expect(refQuery("Check {{impl}} ", 15)).toBeNull();
    expect(refQuery("Check {", 7)).toBeNull();
  });

  test("a step can use its inputs, the steps before it with their fields, and the run, filtered by what's typed", () => {
    const refs = refsFor(WORKFLOW, "check");
    expect(refs.filter((ref) => ref.group === "INPUTS").map((ref) => [ref.ref, ref.hint])).toEqual([
      ["input.task", "Task"],
      ["input.branch", "input"],
    ]);
    expect(refs.filter((ref) => ref.group === "STEPS BEFORE").map((ref) => [ref.ref, ref.hint])).toEqual([
      ["implement.output", "agent"],
      ["test.output", "command"],
      ["test.exit", "exit code"],
      ["review.output", "agent"],
      ["review.blocking", "answer field"],
    ]);
    expect(refs.filter((ref) => ref.group === "RUN").map((ref) => ref.ref)).toEqual(["run.id", "run.dir", "run.folder", "run.space", "run.workflow", "run.number"]);
    expect(refsFor(WORKFLOW, "implement").filter((ref) => ref.group === "STEPS BEFORE")).toEqual([]);
    expect(refsFor(WORKFLOW, "check", "BLOCK").map((ref) => ref.ref)).toEqual(["review.blocking"]);
    expect(shownRefs(WORKFLOW, "check").map((ref) => ref.ref)).toEqual(refs.slice(0, 10).map((ref) => ref.ref));
  });

  test("a chip is broken when check would refuse its reference, and says why", () => {
    const graph = graphOf(WORKFLOW);
    expect(chipProblem(WORKFLOW, graph, "check", "review.blocking")).toBeNull();
    expect(chipProblem(WORKFLOW, graph, "check", "implemnt.output")).toBe('There is no step "implemnt"');
    expect(chipProblem(WORKFLOW, graph, "implement", "review.output")).toBe(`Step "review" doesn't come before this one`);
    expect(chipProblem(WORKFLOW, graph, "check", "input.nope")).toBe('There is no input "nope"');
  });
});

describe("a node's earlier runs", () => {
  const past = (number: number, steps: Record<string, unknown>[]) => run({ id: `flow-${number}`, number, status: "done", created: number * 1000, steps });
  const runs = Array.from({ length: 13 }, (_, index) => 13 - index).map((number) =>
    number === 10
      ? past(number, [{ id: "implement", status: "done", output: "old", reused: true, epoch: 0 }])
      : number === 9
        ? past(number, [{ id: "start", status: "done", epoch: 0 }])
        : past(number, [{ id: "implement", status: number === 11 ? "failed" : "done", output: `pass ${number}`, error: number === 11 ? "it broke" : undefined, epoch: 0 }]),
  );

  test("lists up to ten runs that ran the node, oldest first, leaving out reused results and runs that never got there", () => {
    const history = nodeHistory(runs, "implement", new Set(), 0);
    expect(history.map((entry) => entry.number)).toEqual([2, 3, 4, 5, 6, 7, 8, 11, 12, 13]);
    expect(history[7]).toMatchObject({ run: "flow-11", number: 11, created: 11000, status: "failed", view: { state: "failed" } });
    expect(history[9].view.record.output).toBe("pass 13");
    expect(nodeHistory([], "implement", new Set(), 0)).toEqual([]);
  });

  test("a selected node shows the strip when an earlier run has it, and a pick shows that run until it's gone", () => {
    const base = { workflow: WORKFLOW, name: "flow", runs, live: new Set(), now: 14000 };
    const strip = historyFor({ ...base, id: "implement", pick: null, shown: "flow-13" })!;
    expect(strip.picked).toBeNull();
    expect(historyCount(strip)).toBe("10 runs");
    const dots = historyDots(strip, "flow-13", 14000);
    expect(dots.map((dot) => dot.tone)).toEqual(["done", "done", "done", "done", "done", "done", "done", "blocked", "done", "done"]);
    expect(dots[9]).toMatchObject({ run: "flow-13", shown: true, tooltip: "Run #13 · Done · just now" });
    const picked = historyFor({ ...base, id: "implement", pick: { name: "flow", node: "implement", run: "flow-11" }, shown: "flow-13" })!;
    expect(picked.picked).toMatchObject({ run: "flow-11", status: "failed" });
    expect(historyCount(picked)).toBe("8 of 10");
    expect(historyDots(picked, "flow-13", 14000).filter((dot) => dot.shown).map((dot) => dot.run)).toEqual(["flow-11"]);
    expect(historyFor({ ...base, id: "implement", pick: { name: "other", node: "implement", run: "flow-11" }, shown: "flow-13" })!.picked).toBeNull();
    expect(historyFor({ ...base, id: "implement", pick: { name: "flow", node: "implement", run: "flow-99" }, shown: "flow-13" })!.picked).toBeNull();
    expect(historyFor({ ...base, runs: runs.slice(0, 1), id: "implement", pick: null, shown: "flow-13" })).toBeNull();
    expect(historyFor({ ...base, id: "check", pick: null, shown: "flow-13" })).toBeNull();
    expect(historyFor({ ...base, id: "nope", pick: null, shown: "flow-13" })).toBeNull();
  });

  test("a node's settings are everything but its place, and two nodes match whatever the order of their keys", () => {
    expect(settingsOf({ id: "a", at: [1, 2], size: [3, 4], run: ["x"] })).toEqual({ id: "a", run: ["x"] });
    expect(sameSettings({ id: "a", run: ["x"], at: [0, 0] }, { run: ["x"], id: "a" })).toBe(true);
    expect(sameSettings({ id: "a", run: ["x"] }, { id: "a", run: ["y"] })).toBe(false);
    expect(sameSettings({ id: "a", run: ["x"] }, { id: "a", run: ["x"], allowFail: true })).toBe(false);
  });
});

describe("nodes on the canvas", () => {
  const node = (id: string) => WORKFLOW.nodes.find((one) => one.id === id)!;

  test("without a run, every node is idle and nothing has a result", () => {
    const views = viewsOf(WORKFLOW, null, null);
    expect(Object.values(views).map((view) => view.state)).toEqual(Array(7).fill("idle"));
    expect(resultOf(node("implement"), views.implement)).toBeNull();
    expect(edgeState(graphOf(WORKFLOW), null, WORKFLOW.edges[0], null)).toBe("idle");
  });

  test("with a run, each node shows its latest pass: done, skipped, or waiting at the gate", () => {
    const views = viewsOf(WORKFLOW, run(), "approval");
    expect(Object.fromEntries(Object.entries(views).map(([id, view]) => [id, view.state]))).toEqual({
      start: "done",
      implement: "done",
      test: "done",
      review: "done",
      check: "done",
      fix: "skipped",
      ship: "waiting",
    });
    expect(nodeMeta(run(), "test", views.test, 0)).toBe("2×");
    expect(nodeMeta(run(), "ship", views.ship, 0)).toBe("Needs you");
    expect(nodeMeta(run(), "fix", views.fix, 0)).toBe("skipped");
    expect(resultOf(node("test"), views.test)).toEqual({ text: "pass" });
    expect(resultOf(node("review"), views.review)).toEqual({ fields: { blocking: 0 } });
    expect(resultOf(node("ship"), views.ship)).toBeNull();
    expect(resultOf(node("check"), views.check)).toBeNull();
  });

  test("an image result is its thumbnail, path and name; a file, or an image with no copy, is its path and name", () => {
    const view = (record: Record<string, unknown>) => ({ state: "done", record: { id: "implement", status: "done", ...record } });
    expect(resultOf(node("implement"), view({ gives: "image", output: "/a/login.png", image: "data/nuoh-workflows/flow-1/implement.png" }))).toEqual({ image: "data/nuoh-workflows/flow-1/implement.png", path: "/a/login.png", name: "login.png" });
    expect(resultOf(node("implement"), view({ gives: "image", output: "/a/login.png" }))).toEqual({ file: "/a/login.png", name: "login.png", icon: "image" });
    expect(resultOf(node("test"), view({ gives: "file", output: "/a/plan.md" }))).toEqual({ file: "/a/plan.md", name: "plan.md", icon: "file-text" });
  });

  test("a connection is done once its source is, faded on the branch not taken, running into a busy node", () => {
    const graph = graphOf(WORKFLOW);
    const edge = (from: string, to: string) => graph.edges.find((one) => one.from === from && one.to === to)!;
    expect(edgeState(graph, run(), edge("start", "implement"), "approval")).toBe("done");
    expect(edgeState(graph, run(), edge("check", "fix"), "approval")).toBe("faded");
    expect(edgeState(graph, run(), edge("check", "ship"), "approval")).toBe("running");
  });

  test("a failed node shows its error; a cut-off one says so", () => {
    const failed = run({ status: "failed", epoch: {}, steps: [{ id: "implement", status: "failed", error: "no answer", started: 1, ended: 46_001 }] });
    const failedViews = viewsOf(WORKFLOW, failed, "failed");
    expect(failedViews.implement.state).toBe("failed");
    expect(resultOf(node("implement"), failedViews.implement)).toEqual({ text: "no answer", tone: "blocked" });
    expect(nodeMeta(failed, "implement", failedViews.implement, 0)).toBe("46s");
    const cut = run({ status: "running", epoch: {}, steps: [{ id: "implement", status: "running", terminal: "t5", started: 1 }] });
    const cutViews = viewsOf(WORKFLOW, cut, "interrupted");
    expect(cutViews.implement).toMatchObject({ state: "failed", cut: true });
    expect(nodeMeta(cut, "implement", cutViews.implement, 0)).toBe("cut off");
    const running = viewsOf(WORKFLOW, cut, "running").implement;
    expect(running.state).toBe("running");
    expect(resultOf(node("implement"), running)).toEqual({ text: "Working", tone: "working" });
  });

  test("a node where a stopped run ended says so", () => {
    const stopped = run({ status: "stopped", error: "rejected at the gate", epoch: {}, steps: [{ id: "ship", status: "stopped" }] });
    const views = viewsOf(WORKFLOW, stopped, "stopped");
    expect(views.ship.state).toBe("idle");
    expect(nodeMeta(stopped, "ship", views.ship, 0)).toBe("stopped");
  });

  test("the band's pill says where the run is", () => {
    expect(pillOf(run(), "approval")).toEqual({ status: "waiting", at: "Waiting at ship", step: "ship" });
    expect(pillOf(run({ status: "done", ended: 1_000_000 + 125_000 }), "done")).toMatchObject({ status: "done", at: "in 2m" });
    const failed = run({ status: "failed", steps: [{ id: "implement", status: "failed" }] });
    expect(pillOf(failed, "failed")).toEqual({ status: "failed", at: "at implement", step: "implement" });
    expect(pillOf(null, null)).toBeNull();
  });

  test("an agent node names its program and model; a same-agent node, whose it continues", () => {
    const agents = [{ name: "Claude Code", run: ["claude"], installed: true }];
    expect(agentLabel(node("implement"), WORKFLOW, agents)).toMatchObject({ name: "Claude Code", model: "opus" });
    expect(agentLabel(node("fix"), WORKFLOW, agents).name).toBe("Claude Code · implement");
    expect(agentLabel(node("review"), WORKFLOW, agents)).toMatchObject({ name: "Codex", model: null, program: null });
  });

  test("a file is drawn while its graph can be, even with problems", () => {
    expect(itemOf("bad", "{").workflow).toBeNull();
    expect(itemOf("bad", "{").problems[0]).toContain("not valid JSON");
    expect(itemOf("old", JSON.stringify({ steps: [] })).workflow).toBeNull();
    const broken = itemOf("b", JSON.stringify({ nodes: [{ id: "start", start: {} }, { id: "a", run: [] }] }));
    expect(broken.workflow?.edges).toEqual([]);
    expect(broken.problems).toContain('step "a": run must be a list like ["bun", "test"]');
    const good = itemOf("flow", JSON.stringify(WORKFLOW));
    expect(good.problems).toEqual([]);
    expect(good.text).toBe(JSON.stringify(WORKFLOW));
  });

  test("the switcher is as tall as its rows, up to eight", () => {
    expect(switcherHeight(9)).toBe(switcherHeight(8));
    expect(switcherHeight(2) - switcherHeight(1)).toBe(56);
    expect(switcherHeight(2)).toBeGreaterThanOrEqual(2 * 55 + 111);
  });
});

describe("running from the view", () => {
  test("inputs come from the workflow, with defaults, and the required ones must be filled", () => {
    const inputs = inputsOf(WORKFLOW);
    expect(inputs).toEqual([
      { name: "task", label: "Task", required: true, value: "" },
      { name: "branch", label: "branch", required: false, value: "main" },
    ]);
    expect(missingInputs(inputs, { task: " ", branch: "main" })).toEqual(["task"]);
    expect(runArgs("flow", inputs, { task: "Fix login", branch: "" }, "s1")).toEqual(["run", "flow", "--input", "task=Fix login", "--space", "s1", "--json"]);
    expect(inputsOf({ nodes: [] })).toEqual([]);
  });

  test("the popup's height follows the inputs and spaces, up to six spaces", () => {
    expect(runPopupHeight(2, 3) - runPopupHeight(1, 3)).toBe(RUN_POPUP.input);
    expect(runPopupHeight(0, 9)).toBe(runPopupHeight(0, 6));
    expect(runPopupHeight(0, 0)).toBe(runPopupHeight(0, 1));
  });

  test("an agent writes or changes a workflow from the format and checks it", () => {
    const author = authorPrompt({ bun: "/b/bun", repo: "/r", workflows: "/w" });
    expect(author).toContain("`/b/bun /r/scripts/workflow.ts format`");
    expect(author).toContain("ask me what the workflow should do");
    expect(author).toContain("/w/<name>.json");
    expect(author).toContain("`/b/bun /r/scripts/workflow.ts check <name>`");
    const edit = editPrompt({ bun: "/b/bun", repo: "/r", workflows: "/w", name: "flow" });
    expect(edit).toContain("/w/flow.json");
    expect(edit).toContain("check flow`");
  });

  test("the agent is the first one installed", () => {
    expect(chooseAgent([{ installed: false, run: ["codex"] }, { installed: true, run: ["claude"] }, { installed: true, run: ["pi"] }])).toEqual({ installed: true, run: ["claude"] });
    expect(chooseAgent([{ installed: true, run: [] }])).toBeNull();
    expect(chooseAgent(undefined)).toBeNull();
  });
});

describe("around the steps", () => {
  const node = (id: string) => WORKFLOW.nodes.find((one) => one.id === id)!;

  test("a loop's badge says how far it may go back, and how far this run went", () => {
    const route = { edge: WORKFLOW.edges[6] };
    expect(loopLabel(route, null)).toBe("up to 3×");
    expect(loopLabel(route, run())).toBe("up to 3×");
    expect(loopLabel(route, run({ loops: { "fix->test": 1 } }))).toBe("back 1 of 3");
    expect(loopLabel({ edge: { from: "a", to: "b" } }, null)).toBe("up to ?×");
  });

  test("an input takes the shape of the first image or file connected into it, else text", () => {
    const graph = graphOf({
      nodes: [
        { id: "start", start: {} },
        { id: "shot", agent: ["claude"], task: "Take it", gives: "image" },
        { id: "note", agent: ["claude"], task: "Say it" },
        { id: "save", write: "~/shot.png", text: "" },
        { id: "tell", notify: "Saved" },
      ],
      edges: [
        { from: "start", to: "shot" },
        { from: "start", to: "note" },
        { from: "note", to: "save" },
        { from: "shot", to: "save" },
      ],
    });
    expect(inShape(graph, "save")).toBe("image");
    expect(inShape(graph, "shot")).toBe("text");
    expect(inShape(graph, "tell")).toBe("text");
  });

  test("finding a step looks in its id and every text it holds, whatever the case", () => {
    expect(stepMatches(node("ship"), "ship")).toBe(true);
    expect(stepMatches(node("test"), "bun")).toBe(true);
    expect(stepMatches(node("review"), "review")).toBe(true);
    expect(stepMatches(node("ship"), "left")).toBe(true);
    expect(stepMatches(node("implement"), "opus")).toBe(false);
    expect(stepMatches(node("check"), "deploy")).toBe(false);
  });

  test("comments go to GitHub and each target the folder lists, and an unknown one keeps its name", () => {
    const tracker = { name: "tracker", label: "Tracker", icon: "check", argv: ["track", "{{on}}"] };
    expect(commentTargets(null).map((one: { name: string }) => one.name)).toEqual(["github"]);
    expect(commentTargets({ targets: [tracker] }).map((one: { name: string }) => one.name)).toEqual(["github", "tracker"]);
    const own = { name: "github", label: "GitHub Enterprise", icon: "github" };
    expect(commentTargets({ targets: [own, tracker] })).toEqual([own, tracker]);
    const targets = commentTargets({ targets: [tracker] });
    expect(targetNamed(targets, "tracker")).toBe(tracker);
    expect(targetNamed(targets, "wiki")).toEqual({ name: "wiki", label: "wiki", icon: "message-square" });
    expect(targetNamed(targets, undefined)).toEqual({ name: undefined, label: "Pick", icon: "message-square" });
  });

  test("a webhook's URL needs the listener's port", () => {
    expect(webhookUrl(7781, "daily/brief", { webhook: { secret: "abc123" } })).toBe("http://127.0.0.1:7781/hook/daily/brief/abc123");
    expect(webhookUrl(7781, "brief", {})).toBe("http://127.0.0.1:7781/hook/brief/");
    expect(webhookUrl(null, "brief", { webhook: { secret: "abc123" } })).toBeNull();
  });

  test("an event's program shows as the agent that runs it, else by its own name", () => {
    const agents = [
      { name: "Claude Code", run: ["/opt/bin/claude"] },
      { name: "Codex", run: ["codex", "--no-daemon"] },
    ];
    expect(programAgent(agents, "claude")).toEqual({ name: "Claude Code", program: agents[0] });
    expect(programAgent(agents, "codex")).toEqual({ name: "Codex", program: agents[1] });
    expect(programAgent(agents, "aider")).toEqual({ name: "aider", program: null });
    expect(programAgent(null, "claude")).toEqual({ name: "claude", program: null });
    expect(programAgent(agents, "")).toBeNull();
  });
});

