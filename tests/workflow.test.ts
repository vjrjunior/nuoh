import { describe, expect, spyOn, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  agentMessage,
  agentRoot,
  ancestors,
  cap,
  branchName,
  folderOfKey,
  givesOf,
  givenPath,
  isWorkflowKey,
  parseRunId,
  repoKey,
  runBase,
  commentPath,
  evaluate,
  fill,
  graphOf,
  OUTPUT_CAP,
  parseExpression,
  reach,
  readAnswer,
  resolveInputs,
  retryMessage,
  takesOf,
  typeProblem,
  templateRefs,
  webhookSecret,
  workflowList,
  worktreeFolder,
} from "../lib/workflow.js";
import { checkWorkflow, parseWorkflow, warnings } from "../lib/workflow-check.js";
import {
  activeIn,
  agentTerminal,
  current,
  loopsExhausted,
  loopsTaken,
  nodeInputs,
  readyNodes,
  reuseFor,
  runSummary,
  scopeOf,
  staleNodes,
  takeLoop,
} from "../lib/workflow-run.js";
import { repo } from "./helpers";

const fixture = (name: string) => readFileSync(join(repo, "tests/fixtures/workflows", name), "utf8");
const EXAMPLE = JSON.parse(fixture("implement-review.json"));
const start = { id: "start", start: {} };
const agent = (id: string, extra = {}) => ({ id, agent: ["claude"], task: "Do it", ...extra });
const flow = (nodes: unknown[], edges: unknown[] = [], extra = {}) => ({ nodes: [start, ...nodes], edges, ...extra });
const problems = (value: unknown) => checkWorkflow(value).join("\n");
const record = (id: string, status: string, extra = {}) => ({ id, status, attempt: 1, epoch: 0, started: 0, ...extra });

describe("templates", () => {
  test("{{}} and {{ }} are text, not templates", () => {
    expect(templateRefs("{{}} {{ }} {{ input.task }}")).toEqual(["input.task"]);
    expect(fill("a {{}} b {{ }} c {{input.task}}", { input: { task: "x" } })).toBe("a {{}} b {{ }} c x");
  });
});

describe("webhookSecret", () => {
  test("is 24 letters and digits from the system's random source, never Math.random", () => {
    const random = spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random");
    });
    const bytes = spyOn(crypto, "getRandomValues");
    try {
      const secret = webhookSecret();
      expect(secret).toMatch(/^[A-Za-z0-9]{24}$/);
      expect(bytes).toHaveBeenCalled();
      expect(webhookSecret()).not.toBe(secret);
    } finally {
      random.mockRestore();
      bytes.mockRestore();
    }
  });

  test("skips the bytes that would favour the first letters", () => {
    let calls = 0;
    const bytes = spyOn(crypto, "getRandomValues").mockImplementation(((array: Uint8Array) => {
      array.fill(calls++ === 0 ? 255 : 1);
      return array;
    }) as never);
    try {
      expect(webhookSecret(4)).toBe("bbbb");
      expect(calls).toBe(2);
    } finally {
      bytes.mockRestore();
    }
  });
});

describe("workflowList", () => {
  test("keeps the .json files whose names the runner takes, at the top and one folder down", () => {
    const top = ["flow.json", "My Flow.json", "notes.txt", "a", ".x", "b"];
    expect(workflowList(top, { a: ["b.json", "My B.json", "c.txt"], ".x": ["c.json"], b: null })).toEqual({ folders: ["a"], keys: ["flow", "a/b"] });
  });

  test("lists the top's workflows before the folders', each sorted", () => {
    expect(workflowList(["z.json", "y", "a.json", "x"], { y: ["b.json", "a.json"], x: [] })).toEqual({ folders: ["x", "y"], keys: ["a", "z", "y/a", "y/b"] });
  });
});

describe("checkWorkflow", () => {
  test("notes are notes, text, rectangles or ink with a place, a tone of the theme and an id no step has", () => {
    const base = { nodes: [{ id: "start", start: {} }], edges: [] };
    const notes = [
      { id: "n1", kind: "note", at: [0, 0], size: [160, 104], text: "Ask Codex", tone: "accent" },
      { id: "t1", kind: "text", at: [0, 200], text: "Review stage" },
      { id: "r1", kind: "rect", at: [0, 300], size: [200, 120], tone: "muted" },
      { id: "i1", kind: "ink", points: [[0, 0], [10, 4]], tone: "done" },
    ];
    expect(checkWorkflow({ ...base, notes, groups: [{ id: "g", nodes: ["n1", "start"] }] })).toEqual([]);
    expect(checkWorkflow({ ...base, notes: [{ id: "start", kind: "blob", at: [0] }, { id: "i", kind: "ink", points: [[0, 0]], tone: "pink" }, { kind: "note" }] })).toEqual([
      'note "start": another note or step has this id',
      'note "start": kind must be note, text, rect or ink',
      'note "start": at must be [x, y]',
      'note "i": points must be a list of at least two [x, y]',
      'note "i": tone must be one of accent, working, done, blocked, muted',
      "note 3 needs an id",
    ]);
  });

  test("groups name steps that exist, each step in one group, and locked is true or false", () => {
    const base = { nodes: [{ id: "start", start: {} }, { id: "a", run: ["x"] }, { id: "b", run: ["y"] }], edges: [{ from: "start", to: "a" }, { from: "a", to: "b" }] };
    expect(checkWorkflow({ ...base, locked: true, groups: [{ id: "g", title: "Pair", nodes: ["a", "b"] }] })).toEqual([]);
    expect(checkWorkflow({ ...base, locked: "yes", groups: [{ id: "g", nodes: ["a", "zzz"] }, { id: "g", nodes: ["a"] }, { nodes: ["b"] }, { id: "h", nodes: [] }] })).toEqual([
      'group "g": there is no step or note "zzz"',
      'two groups are called "g"',
      'step "a" is in two groups, "g" and "g"',
      "group 3 needs an id",
      'group "h": nodes must list at least one step',
      "locked must be true or false",
    ]);
  });

  test("the implement-review example is valid", () => {
    expect(parseWorkflow(fixture("implement-review.json"))).toMatchObject({ ok: true });
  });

  test("the broken example names each problem", () => {
    expect(parseWorkflow(fixture("broken.json")).problems).toEqual([
      'step "fix": continue must name a step that comes before it',
      'step "fix": {{review.summary}}: step "review" doesn\'t come before this one',
      'step "review": answer field "blocking" must be text, number, boolean or a|b|c, with ? when optional',
      'clean → fix: a connection out of a condition needs branch "yes" or "no"',
      "clean → fix goes back: give it max, how many times it may go back",
    ]);
  });

  test("a file in the first format is turned away with a pointer to the new one", () => {
    expect(checkWorkflow({ steps: [] })).toEqual(["this is the first format, with steps: workflows now have nodes and edges (run workflow format)"]);
  });

  test("needs nodes and exactly one start", () => {
    expect(checkWorkflow({ nodes: [] })).toEqual(["nodes must be a list with at least a start"]);
    expect(problems({ nodes: [agent("a")] })).toContain("add a start step: the run begins there");
    expect(problems({ nodes: [start, { id: "again", start: {} }] })).toContain("a workflow has one start step");
    expect(problems(flow([agent("a")], [{ from: "a", to: "start" }]))).toContain("a → start: nothing connects into start");
  });

  test("refuses unknown fields and checks places and sizes", () => {
    const text = problems(flow([agent("a", { model: "opus", at: [1], size: [300, "x"] })], [{ from: "start", to: "a", label: "x" }], { name: "x" }));
    expect(text).toContain('unknown field "name"');
    expect(text).toContain('step "a": a agent step has no field "model"');
    expect(text).toContain('step "a": at must be [x, y]');
    expect(text).toContain('step "a": size must be [width, height]');
    expect(text).toContain('connection 1: unknown field "label"');
    expect(checkWorkflow(flow([agent("a", { at: [10, 20], size: [300, 180] })], [{ from: "start", to: "a" }]))).toEqual([]);
  });

  test("each step has one kind and a usable, unique id", () => {
    const text = problems(flow([{ id: "a", agent: ["claude"], run: ["ls"], task: "x" }, { id: "1x", run: ["ls"] }, { id: "run", run: ["ls"] }, { id: "b", run: ["ls"] }, { id: "b", run: ["ls"] }]));
    expect(text).toContain('step "a": give exactly one of start, agent, continue, run, approve, condition');
    expect(text).toContain('step "1x": id must start with a letter');
    expect(text).toContain('step "run": "run" is taken');
    expect(text).toContain('step "b": another step has this id');
  });

  test("the kinds' own fields are checked", () => {
    const text = problems(flow([{ id: "a", agent: "claude", task: "" }, { id: "b", run: [] }, { id: "c", approve: " " }, { id: "d", condition: "> 2" }, { id: "e", start: true }]));
    expect(text).toContain('step "a": agent must be a list like ["claude"]');
    expect(text).toContain('step "a": task must be text');
    expect(text).toContain('step "b": run must be a list like ["bun", "test"]');
    expect(text).toContain('step "c": approve must be the question');
    expect(text).toContain('step "d": condition: expected a value');
    expect(text).toContain('step "e": start must be {}');
  });

  test("outputs: notify, write and comment check their fields and send nothing on", () => {
    const run = { id: "brief", run: ["echo", "hi"] };
    const ok = flow(
      [run, { id: "tell", notify: "{{brief.output}}", title: "Brief", level: "success" }, { id: "save", write: "~/notes/{{run.workflow}}.md", text: "{{brief.output}}", mode: "append" }, { id: "post", comment: "github", on: "{{brief.output}}", text: "Done" }, { id: "task", comment: "tasks", on: "CU-1", text: "Done" }],
      [{ from: "start", to: "brief" }, ...["tell", "save", "post", "task"].map((to) => ({ from: "brief", to }))],
    );
    expect(checkWorkflow(ok)).toEqual([]);
    const text = problems(
      flow(
        [run, { id: "a", notify: " ", level: "loud" }, { id: "b", write: "/etc/x", text: 1, mode: "overwrite" }, { id: "c", comment: "git hub", on: "", text: "" }, { id: "d", comment: "github", on: "main", text: "x" }, { id: "e", notify: "x", task: "y" }],
        [{ from: "start", to: "brief" }, { from: "brief", to: "a" }, { from: "a", to: "b" }],
      ),
    );
    expect(text).toContain('step "a": notify must be the text to show');
    expect(text).toContain('step "a": level must be info, success, warning, error');
    expect(text).toContain('step "b": write must be a path in the home folder, like ~/notes/brief.md');
    expect(text).toContain('step "b": text must be what to write');
    expect(text).toContain('step "b": mode must be replace or append');
    expect(text).toContain('step "c": comment must name where it goes, like "github"');
    expect(text).toContain('step "c": on must say what to comment on');
    expect(text).toContain('step "c": text must be the comment');
    expect(text).toContain('step "d": on must be an issue or pull request number, or its URL');
    expect(text).toContain('step "e": a notify step has no field "task"');
    expect(text).toContain("a → b: an output sends nothing on, so nothing connects out of it");
  });

  test("triggers: each checks its own fields, says where its run goes and gives the inputs the run needs", () => {
    const inputs = { task: { label: "Task", required: true } };
    const fine = flow(
      [
        { id: "nightly", schedule: { at: ["02:00"], days: ["mon"] }, late: "1h", folder: "~/app", inputs: { task: "deps" } },
        { id: "hook", webhook: { secret: "abcdefghijklmnop" }, folder: "/srv/app" },
        { id: "after", event: { on: ["done", "blocked"], program: "claude", folder: "~/app", title: "review" }, folder: "~/app", inputs: { task: "x" }, overlap: true },
        { id: "drop", file: { folder: "~/Downloads", match: "*.pdf" }, folder: "~/app", inputs: { task: "{{drop.path}}" } },
        { id: "say", run: ["echo", "{{nightly.time}} {{hook.body}} {{after.title}} {{drop.name}}"] },
      ],
      [{ from: "nightly", to: "say" }, { from: "hook", to: "say" }, { from: "after", to: "say" }, { from: "drop", to: "say" }],
      { inputs },
    );
    expect(checkWorkflow(fine)).toEqual([]);
    const text = problems(
      flow(
        [
          { id: "a", schedule: { at: ["9:00"] }, folder: "app", late: "soon" },
          { id: "b", webhook: { secret: "short" }, folder: "~/app" },
          { id: "c", event: { on: ["finished"], when: 1 }, folder: "~/app", inputs: { task: "x", other: "y" } },
          { id: "d", file: { folder: "Downloads", match: "a/b" }, folder: "~/app", inputs: { task: 3 } },
          { id: "e", webhook: { secret: "abcdefghijklmnop" }, folder: "~/app" },
          { id: "f", webhook: { secret: "abcdefghijklmnop" }, folder: "~/app" },
          { id: "g", run: ["echo", "{{a.body}}"] },
        ],
        [{ from: "a", to: "g" }, { from: "g", to: "e" }],
        { inputs },
      ),
    );
    expect(text).toContain('step "a": folder must say where the run goes, like ~/code/app');
    expect(text).toContain('step "a": give input "task", which the run needs');
    expect(text).toContain('step "a": schedule at: "9:00" is not a time like 09:00');
    expect(text).toContain('step "a": late must be minutes or hours, like 2h');
    expect(text).toContain('step "b": webhook must be { "secret": "..." }, 16 or more letters, digits, - and _');
    expect(text).not.toContain('step "b": give input');
    expect(text).toContain('step "c": event has no field "when"');
    expect(text).toContain('step "c": event on must list done, blocked, idle');
    expect(text).toContain('step "c": the workflow has no input "other"');
    expect(text).toContain('step "d": file folder must be a folder, like ~/Downloads');
    expect(text).toContain('step "d": file match must be a name pattern, like *.pdf');
    expect(text).toContain('step "d": input "task" must be text');
    expect(text).toContain("two webhooks share a secret: give each its own");
    expect(text).toContain('step "g": {{a.body}}: trigger "a" gives output, time, missed');
    expect(text).toContain("g → e: nothing connects into a trigger");
  });

  test("a step only a trigger reaches is not stranded, and a trigger's run skips the other entries", () => {
    const value = flow([{ id: "hook", webhook: { secret: "abcdefghijklmnop" }, folder: "~/app" }, agent("a")], [{ from: "hook", to: "a" }]);
    expect(warnings(value)).toEqual([]);
    const graph = graphOf(value);
    expect(graph.entries).toEqual(["start", "hook"]);
    expect(readyNodes(graph, { steps: [], epoch: {}, trigger: "hook", only: "a" })).toEqual(["hook"]);
  });

  test("every template in templates/workflows is a valid workflow", () => {
    const dir = join(repo, "templates/workflows");
    const files = readdirSync(dir).filter((file) => file.endsWith(".json"));
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const file of files) expect([file, checkWorkflow(JSON.parse(readFileSync(join(dir, file), "utf8")))]).toEqual([file, []]);
  });

  test("a worktree is on or off, or a branch name from the run's workflow, number and inputs", () => {
    expect(checkWorkflow(flow([], [], { worktree: true }))).toEqual([]);
    expect(checkWorkflow(flow([], [], { worktree: "feat/{{input.topic}}-{{run.number}}", inputs: { topic: { label: "Topic" } } }))).toEqual([]);
    expect(problems(flow([], [], { worktree: "" }))).toContain("worktree must be true, false or a branch name");
    expect(problems(flow([], [], { worktree: "x/{{run.dir}}/{{input.nope}}" }))).toContain("worktree: {{run.dir}} is not an input, run.workflow or run.number");
    const run = { workflow: "implement", number: 4, inputs: { topic: "Fix the login!" } };
    expect(branchName({ worktree: true }, run)).toBe("wf/implement-4");
    expect(branchName({ worktree: "feat/{{input.topic}}" }, run)).toBe("feat/Fix-the-login");
    expect(branchName({ worktree: "../{{input.none}}//x..y.lock" }, run)).toBe("x.y");
    expect(branchName({ worktree: "{{input.none}}" }, run)).toBe("wf/implement-4");
    expect(worktreeFolder("/home/me/.herdr/worktrees/", "app", "wf/implement-4")).toBe("/home/me/.herdr/worktrees/app/wf-implement-4");
  });

  test("a workflow's key has at most one folder or a repository, and its runs' ids read back", () => {
    expect(["flow", "daily/brief", "@nuoh/release"].map(isWorkflowKey)).toEqual([true, true, true]);
    expect(["a/b/c", "@nuoh", "daily/", "bad name", "@a/b/c"].map(isWorkflowKey)).toEqual([false, false, false, false, false]);
    expect(folderOfKey("daily/brief")).toBe("daily");
    expect(folderOfKey("@nuoh/release")).toBeNull();
    expect(repoKey("My Repo.git", "release")).toBe("@my-repo-git/release");
    expect(runBase("daily/brief")).toBe("daily.brief");
    expect(parseRunId("daily.brief-12")).toEqual({ key: "daily/brief", number: 12 });
    expect(parseRunId("@nuoh.release-1")).toEqual({ key: "@nuoh/release", number: 1 });
    expect(parseRunId("flow-3")).toEqual({ key: "flow", number: 3 });
    expect(parseRunId("listener.json")).toBeNull();
  });

  test("a GitHub comment goes to the issue comments of a number or an issue or pull request URL", () => {
    expect(commentPath("42")).toBe("repos/{owner}/{repo}/issues/42/comments");
    expect(commentPath("#7")).toBe("repos/{owner}/{repo}/issues/7/comments");
    expect(commentPath("https://github.com/acme/app/pull/42")).toBe("repos/acme/app/issues/42/comments");
    expect(commentPath("https://github.com/acme/app/issues/3#issuecomment-1")).toBe("repos/acme/app/issues/3/comments");
    expect(commentPath("main")).toBeNull();
    expect(commentPath("https://gitlab.com/a/b/-/issues/1")).toBeNull();
  });

  test("templates point at inputs, run fields and steps that come before", () => {
    const text = problems(
      flow(
        [
          agent("a", { task: "{{input.task}} {{input.nope}} {{run.dir}} {{run.nope}}", answer: { score: "number" } }),
          { id: "t", run: ["echo", "{{a.score}} {{a.exit}} {{a.missing}} {{later.output}}"] },
          agent("later", { task: "{{t.exit}} {{side.output}} {{nothing.output}} {{a.b.c}}" }),
          agent("side"),
        ],
        [
          { from: "start", to: "a" },
          { from: "a", to: "t" },
          { from: "t", to: "later" },
          { from: "start", to: "side" },
        ],
        { inputs: { task: { required: true } } },
      ),
    );
    expect(text).toContain('{{input.nope}}: there is no input "nope"');
    expect(text).toContain("{{run.nope}}: run has id, dir, folder, space, workflow, number");
    expect(text).toContain("{{a.exit}}: only a run step has exit");
    expect(text).toContain('{{a.missing}}: step "a" answers no field "missing"');
    expect(text).toContain('{{later.output}}: step "later" doesn\'t come before this one');
    expect(text).toContain('{{side.output}}: step "side" doesn\'t come before this one');
    expect(text).toContain('{{nothing.output}}: there is no step "nothing"');
    expect(text).toContain("{{a.b.c}} is not a known value");
    expect(text).not.toContain("{{input.task}}");
    expect(text).not.toContain("{{t.exit}}");
  });

  test("continue names an agent step before it", () => {
    const text = problems(flow([{ id: "t", run: ["ls"] }, { id: "a", continue: "t", task: "x" }, { id: "b", continue: "zzz", task: "x" }], [{ from: "start", to: "t" }, { from: "t", to: "a" }]));
    expect(text).toContain('step "a": continue must name an agent step');
    expect(text).toContain('step "b": continue names no step "zzz"');
  });

  test("connections: branches only and always out of a condition, no duplicates", () => {
    const text = problems(
      flow(
        [agent("a"), { id: "c", condition: "{{a.output}} set" }, agent("b")],
        [
          { from: "start", to: "a", branch: "yes" },
          { from: "a", to: "c" },
          { from: "c", to: "b", branch: "maybe" },
          { from: "c", to: "b", branch: "maybe" },
          { from: "x", to: "a" },
        ],
      ),
    );
    expect(text).toContain("start → a: only a condition's connections have a branch");
    expect(text).toContain('c → b: a connection out of a condition needs branch "yes" or "no"');
    expect(text).toContain("c → b: this connection is there twice");
    expect(text).toContain('connection 5: there is no step "x"');
  });

  test("a connection that goes back needs max, and only such a one may have it", () => {
    const text = problems(flow([agent("a"), agent("b")], [{ from: "start", to: "a", max: 2 }, { from: "a", to: "b" }, { from: "b", to: "a" }]));
    expect(text).toContain("start → a: max only goes on a connection that goes back");
    expect(text).toContain("b → a goes back: give it max");
    expect(checkWorkflow(flow([agent("a")], [{ from: "start", to: "a" }, { from: "a", to: "a", max: 2 }]))).toEqual([]);
  });

  test("answer fields take the four types", () => {
    expect(checkWorkflow(flow([agent("a", { answer: { a: "text", b: "number?", c: "boolean", d: "low|high?" } })], [{ from: "start", to: "a" }]))).toEqual([]);
    expect(problems(flow([agent("a", { answer: { output: "text" } })]))).toContain('answer field "output" is not a usable name');
  });
});

describe("warnings", () => {
  test("name agents that act without asking and steps start never reaches", () => {
    expect(warnings(flow([agent("a", { agent: ["claude", "--dangerously-skip-permissions"] }), agent("lost")], [{ from: "start", to: "a" }]))).toEqual([
      'step "a" runs its agent with --dangerously-skip-permissions: it acts without asking',
      'step "lost" is not connected from start or a trigger: it never runs',
    ]);
  });
});

describe("the graph", () => {
  const graph = graphOf(EXAMPLE);

  test("orders the steps and finds the loop", () => {
    expect(graph.order).toEqual(["start", "implement", "test", "review", "clean", "ship", "fix", "pr"]);
    expect([...graph.loops].map((index: number) => `${graph.edges[index].from}->${graph.edges[index].to}`)).toEqual(["fix->test"]);
    expect(graph.forwardIn.get("test").map((edge: any) => edge.from)).toEqual(["implement"]);
    expect(graph.loopIn.get("test").map((edge: any) => edge.from)).toEqual(["fix"]);
  });

  test("ancestors, what a step reaches and the agent a continue talks to", () => {
    expect([...ancestors(graph, "fix")].sort()).toEqual(["clean", "implement", "review", "start", "test"]);
    expect([...reach(graph, "test")].sort()).toEqual(["clean", "fix", "pr", "review", "ship", "test"]);
    expect(agentRoot(graph, "pr")).toBe("implement");
    expect(agentRoot(graph, "test")).toBeNull();
  });
});

describe("running the graph", () => {
  const graph = graphOf(EXAMPLE);
  const run = (steps: any[], extra = {}) => ({ id: "flow-1", inputs: { task: "x" }, epoch: {}, loops: {}, steps, ...extra });

  test("a step is ready once every step before it is through", () => {
    expect(readyNodes(graph, run([]))).toEqual(["start"]);
    expect(readyNodes(graph, run([record("start", "done"), record("implement", "running")]))).toEqual([]);
    expect(readyNodes(graph, run([record("start", "done"), record("implement", "done")]))).toEqual(["test"]);
  });

  test("a condition opens one branch; the other's step has no active input", () => {
    const state = run([record("start", "done"), record("implement", "done"), record("test", "done"), record("review", "done"), record("clean", "done", { output: "no" })]);
    expect(readyNodes(graph, state)).toEqual(["ship", "fix"]);
    expect(activeIn(graph, state, "ship")).toEqual([]);
    expect(activeIn(graph, state, "fix").map((edge: any) => edge.from)).toEqual(["clean"]);
  });

  test("taking a loop counts it and runs everything after its target again", () => {
    const state: any = run([record("start", "done"), record("implement", "done"), record("test", "done"), record("review", "done"), record("clean", "done", { output: "no" }), record("ship", "skipped"), record("fix", "done")]);
    const [loop] = loopsTaken(graph, state, "fix");
    expect(loop).toMatchObject({ from: "fix", to: "test", max: 3 });
    takeLoop(graph, state, loop);
    expect(state.loops).toEqual({ "fix->test": 1 });
    expect(state.epoch).toEqual({ test: 1, review: 1, clean: 1, ship: 1, fix: 1, pr: 1 });
    expect(current(state, "test")).toBeNull();
    expect(current(state, "implement")?.status).toBe("done");
    expect(readyNodes(graph, state)).toEqual(["test"]);
    state.loops = { "fix->test": 3 };
    expect(loopsExhausted(graph, state, "fix").map((edge: any) => edge.to)).toEqual(["test"]);
  });

  test("an agent gets the answers of the agent and command steps that connect into it", () => {
    const state = run([record("start", "done", { output: "task: x" }), record("implement", "done", { output: "Did it" }), record("test", "done", { output: "1 fail", exit: 1 })]);
    expect(nodeInputs(graph, state, "review")).toEqual([{ id: "test", kind: "run", output: "1 fail" }]);
    expect(nodeInputs(graph, state, "implement")).toEqual([]);
    const looped = run([...state.steps, record("fix", "done", { output: "Fixed" })]);
    expect(nodeInputs(graph, looped, "test")).toEqual([
      { id: "implement", kind: "agent", output: "Did it" },
      { id: "fix", kind: "continue", output: "Fixed" },
    ]);
  });

  test("a continue step talks to the terminal its agent first had", () => {
    const state = run([record("implement", "done", { terminal: "t1" }), record("fix", "done", { terminal: "t1" })]);
    expect(agentTerminal(state, EXAMPLE, "pr")).toBe("t1");
    expect(agentTerminal(run([]), EXAMPLE, "pr")).toBeNull();
  });

  test("the summary says where a run waits", () => {
    const state = run([record("start", "done"), record("ship", "approval"), record("pr", "running")], { status: "approval", definition: EXAMPLE, workflow: "flow", number: 1 });
    expect(runSummary(state)).toMatchObject({ status: "approval", step: "ship", steps: ["ship", "pr"], title: "Implement, review, fix" });
  });
});

describe("reusing results", () => {
  const previous = {
    definition: EXAMPLE,
    steps: [record("start", "done"), record("implement", "done", { output: "Did it" }), record("test", "done"), record("review", "failed"), record("clean", "skipped")],
  };

  test("a step is stale when it or its connections in changed, and so is what comes after it", () => {
    const changed = structuredClone(EXAMPLE);
    changed.nodes.find((node: any) => node.id === "test").run = ["bun", "test", "--bail"];
    changed.nodes.find((node: any) => node.id === "implement").at = [999, 999];
    expect([...staleNodes(EXAMPLE, changed)].sort()).toEqual(["clean", "fix", "pr", "review", "ship", "test"]);
    expect([...staleNodes(EXAMPLE, EXAMPLE)]).toEqual([]);
  });

  test("run from a step keeps the fresh results before it; start is always settled again", () => {
    const { steps, problems: found } = reuseFor(previous, EXAMPLE, { from: "review" });
    expect(found).toEqual([]);
    expect(steps.map((step: any) => [step.id, step.reused, step.epoch])).toEqual([
      ["implement", true, 0],
      ["test", true, 0],
    ]);
  });

  test("one step alone needs a fresh result from each step before it except start", () => {
    expect(reuseFor(previous, EXAMPLE, { only: "review" }).problems).toEqual([]);
    expect(reuseFor(previous, EXAMPLE, { only: "clean" }).problems).toEqual(["clean needs a fresh result from review first: run the workflow, or run from review"]);
    expect(reuseFor(previous, EXAMPLE, { from: "nope" }).problems).toEqual(['Implement, review, fix has no step "nope"']);
    expect(reuseFor(null, EXAMPLE, { only: "implement" })).toEqual({ steps: [], problems: [] });
  });

  test("a run of one step settles start first, then that step", () => {
    const graph = graphOf(EXAMPLE);
    const run = { only: "implement", epoch: {}, steps: [] as any[] };
    expect(readyNodes(graph, run)).toEqual(["start"]);
    run.steps.push(record("start", "done"));
    expect(readyNodes(graph, run)).toEqual(["implement"]);
  });
});

describe("expressions and templates", () => {
  const scope = {
    input: { task: "Fix login" },
    run: { id: "flow-3", dir: "/runs/flow-3", folder: "/r/app", space: "s1", workflow: "flow", number: 3 },
    steps: { review: { output: "{}", fields: { blocking: 2, summary: "Two bugs", level: "high", note: null, ok: false } }, test: { output: "1 fail", exit: 1, fields: {} }, empty: { output: "", fields: {} } },
  };

  test("compare numbers, text and booleans; and binds tighter than or", () => {
    expect(evaluate("{{review.blocking}} > 0", scope)).toBe(true);
    expect(evaluate("{{review.level}} = HIGH", scope)).toBe(true);
    expect(evaluate("{{review.ok}} = false", scope)).toBe(true);
    expect(evaluate("{{test.output}} contains FAIL", scope)).toBe(true);
    expect(evaluate("{{review.note}} unset", scope)).toBe(true);
    expect(evaluate("{{empty.output}}", scope)).toBe(false);
    expect(evaluate("{{test.exit}} = 0 and {{review.blocking}} > 0 or {{review.level}} = high", scope)).toBe(true);
    expect(() => parseExpression("{{a.b}} > 1 1")).toThrow('unexpected "1"');
  });

  test("templates fill values and leave missing ones empty", () => {
    expect(templateRefs("{{ input.task }} and {{review.summary}}")).toEqual(["input.task", "review.summary"]);
    expect(fill("{{input.task}} #{{run.number}}: {{review.blocking}} {{nope.output}}|", scope)).toBe("Fix login #3: 2 |");
  });

  test("scope takes each step's latest done or skipped record", () => {
    const value = scopeOf({ id: "r", inputs: {}, steps: [record("test", "done", { output: "fail" }), record("test", "done", { output: "pass" }), record("fix", "skipped")] });
    expect(value.steps.test.output).toBe("pass");
    expect(value.steps.fix).toEqual({ output: "", fields: {} });
  });
});

describe("what a step gives and takes", () => {
  const shot = agent("shot", { gives: "image" });
  const ship = { id: "ship", approve: "Ship it?" };

  test("agents and commands give text unless they say image or file; agents and commands take anything, a file write text or a file, the rest text", () => {
    expect(givesOf(agent("a"))).toBe("text");
    expect(givesOf(shot)).toBe("image");
    expect(givesOf({ id: "c", run: ["make"], gives: "file" })).toBe("file");
    expect(givesOf(ship)).toBe("text");
    expect(takesOf(agent("a"))).toEqual(["text", "image", "file"]);
    expect(takesOf({ id: "w", write: "~/a.md", text: "" })).toEqual(["text", "file"]);
    expect(takesOf(ship)).toEqual(["text"]);
    expect(typeProblem(shot, ship)).toBe("ship takes text; shot gives an image");
    expect(typeProblem({ id: "f", run: ["make"], gives: "file" }, { id: "n", notify: "x" })).toBe("n takes text; f gives a file");
    expect(typeProblem(shot, agent("b"))).toBeNull();
  });

  test("check refuses an unknown type, fields with a path, and a connection whose types don't match", () => {
    expect(problems(flow([agent("a", { gives: "video" })], [{ from: "start", to: "a" }]))).toContain('step "a": gives must be text, image or file');
    expect(problems(flow([agent("a", { gives: "file", answer: { ok: "boolean" } })], [{ from: "start", to: "a" }]))).toContain('step "a": a step that gives a file answers with its path, not with fields');
    expect(problems(flow([{ id: "n", notify: "x", gives: "image" }], [{ from: "start", to: "n" }]))).toContain('a notify step has no field "gives"');
    expect(problems(flow([shot, ship], [{ from: "start", to: "shot" }, { from: "shot", to: "ship" }]))).toContain("shot → ship: ship takes text; shot gives an image");
    expect(problems(flow([shot, agent("b")], [{ from: "start", to: "shot" }, { from: "shot", to: "b" }]))).toBe("");
  });

  test("a path given back is read from the first line, against the step's folder, and an image needs an image's extension", () => {
    expect(givenPath("  shots/login.png\nmore text", "/app", "image")).toEqual({ ok: true, path: "/app/shots/login.png" });
    expect(givenPath("/tmp/notes.md", "/app", "file")).toEqual({ ok: true, path: "/tmp/notes.md" });
    expect(givenPath("", "/app", "file")).toEqual({ ok: false, error: "it names no file" });
    expect(givenPath("shots/login.txt", "/app", "image")).toEqual({ ok: false, error: "shots/login.txt isn't a PNG, JPEG, GIF or WebP image" });
  });

  test("the message asks for the path, and a step after gets the image or file as a path", () => {
    expect(agentMessage({ title: "Flow", step: "shot", task: "Take it", file: "/r/shot-1.md", gives: "image", inputs: [] })).toBe(
      'Workflow "Flow", step "shot".\n\nTake it\n\nWhen you finish, write your answer to /r/shot-1.md: only the path of the image you made, nothing else. The workflow reads only that file.',
    );
    expect(agentMessage({ title: "Flow", step: "ship", task: "Look", file: "/r/ship-1.md", inputs: [{ id: "shot", output: "/app/login.png", gives: "image" }, { id: "plan", output: "/app/plan.md", gives: "file" }] })).toContain(
      "--- image from shot: /app/login.png ---\n\n--- file from plan: /app/plan.md ---",
    );
    expect(retryMessage({ file: "/r/shot-1.md", gives: "image", error: "it names no file" })).toBe("Your answer in /r/shot-1.md cannot be used: it names no file. Write only the path of the image there.");
  });
});

describe("answers and inputs", () => {
  const answer = { blocking: "number", summary: "text", level: "low|high", ok: "boolean", note: "text?" };

  test("reads a JSON object, fenced or with text around it, and says what is wrong", () => {
    expect(readAnswer('```json\n{"blocking": "2", "summary": "Two", "level": "HIGH", "ok": "false"}\n```', answer)).toEqual({ ok: true, fields: { blocking: 2, summary: "Two", level: "high", ok: false, note: null } });
    expect(readAnswer("nothing", answer)).toEqual({ ok: false, error: "it holds no JSON object" });
    expect(readAnswer('{"summary": "x", "level": "low", "ok": true}', answer)).toEqual({ ok: false, error: "blocking is missing" });
  });

  test("the message carries the task, the inputs and where to answer", () => {
    expect(agentMessage({ title: "Flow", step: "review", task: " Review it ", file: "/r/review-1.json", answer: { blocking: "number" }, inputs: [{ id: "test", output: "1 fail\n" }] })).toBe(
      'Workflow "Flow", step "review".\n\nReview it\n\n--- input from test ---\n1 fail\n\nWhen you finish, write your answer to /r/review-1.json as one JSON object with these fields: blocking (number). Put nothing else in that file.',
    );
    expect(retryMessage({ file: "/r/a-1.md" })).toBe("The workflow found no answer in /r/a-1.md. Write your answer there now.");
    expect(cap("x".repeat(OUTPUT_CAP + 1))).toEndWith(`[cut at ${OUTPUT_CAP} characters]`);
  });

  test("inputs get defaults and refuse missing and unknown ones", () => {
    const workflow = { inputs: { task: { required: true }, branch: { default: "main" } } };
    expect(resolveInputs(workflow, { task: "x" })).toEqual({ inputs: { task: "x", branch: "main" }, problems: [] });
    expect(resolveInputs(workflow, { other: "y" }).problems).toEqual(['the workflow has no input "other"', 'input "task" is required']);
  });
});
