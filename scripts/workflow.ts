import { mkdirSync } from "node:fs";
import { nodeKind } from "../lib/workflow.js";
import { parseWorkflow, warnings } from "../lib/workflow-check.js";
import { runSummary } from "../lib/workflow-run.js";
import { webhookPort } from "./config";
import { runsDir, workflowsDir } from "./paths";
import { realIo } from "./workflow-io";
import { listen, PORT } from "./workflow-listen";
import { commentTargets } from "./workflow-targets";
import { repoSources, trust } from "./workflow-sources";
import { listTemplates, newWorkflow } from "./workflow-templates";
import { Busy, Untrusted, cleanupRun, decide, type Dirs, executeRun, folders, keepVersion, listVersions, listWorkflows, loadRun, loadWorkflow, makeFolder, moveWorkflow, resumeRun, retryRun, type Run, startRun, summaries } from "./workflow-run";

const USAGE = `usage: workflow <command>
  ls [--json]                         the workflows (folder/name in a folder) and their problems
  folders [--json]                    the folders of workflows
  templates [--json]                  the templates a new workflow can start from, this repo's and the extras'
  new [--template <id>] [--folder <f>] [--here <dir>] [--json]
                                      write a new workflow, blank or from a template; its triggers run in <dir>
  folder <name>                       make a folder of workflows
  move <name> <to>                    move a workflow, and its runs, to folder/name or back to name
  version <name> [--why <why>] [--file <path>]
                                      keep the file as it is now, unless the newest version is the same (50 kept)
  versions <name> [--json]            the kept versions, newest first
  sources [--json]                    the workflows the repositories of Herdr's spaces keep in .nuoh/workflows, @repo/name
  trust --file <path>                 trust a repository's workflow as it is now; run asks again once it changes
  paths                               the folders of workflows and runs, made if missing, as JSON
  check [name]                        validate one workflow, or all
  format                              how to write a workflow
  run <name> [--file <path>] [--input key=value]... [--space <id>] [--from <step> | --only <step>] [--trigger <step> [--event <json>]] [--json]
                                      a trigger's run goes to its folder's space; one still going makes it exit 3
  listen [--port <n>]                 take webhooks on 127.0.0.1 (the Workflow worker starts it)
  runs [name] [--json]                runs, newest first
  show <run>                          one run as JSON
  approve <run> [--node <step>]       let a run through the gate it waits at
  reject <run> [--node <step>]        stop a run at its gate
  stop <run>                          stop a run
  retry <run> [--from <step>] [--json]
  resume <run>                        start the runner again for a run that was cut off
  cleanup <run>                       remove the worktree a finished run made, when that loses nothing`;

export const FORMAT = `A workflow is one JSON file in ${workflowsDir()}/<name>.json, where <name> uses letters, digits, - and _.
It is a graph: steps (nodes) joined by connections (edges). A run starts at the start step and follows
the connections; a step runs once every step that connects into it is through, and steps that don't
wait on each other run at the same time (up to 4). It runs in a new tab of a Herdr space.

{
  "title": "Implement, review, fix",
  "about": "One line on what it does",
  "inputs": { "task": { "label": "Task", "required": true, "default": "" } },
  "worktree": true,
  "nodes": [ ... ],
  "edges": [ { "from": "start", "to": "implement" }, ... ]
}

"worktree" (optional) gives each run a git worktree of its own: true names its branch wf/<name>-<n>, or give
the branch, with {{run.workflow}}, {{run.number}} and {{input.<name>}}: "feat/{{input.topic}}". The run makes it in
Herdr's worktrees folder from the space's checkout, opens a space there and runs every step in it; retry and
run from a step use it again. When the run is over, workflow cleanup <run> removes it, its branch and its space,
only if no change and no commit of its own would be lost.

Steps. Every step has an "id" (a letter, then letters, digits, - and _), optionally "at": [x, y], its place
on the canvas, and exactly one of:

- "start": {}                  where the run begins; one per workflow. Its output is the inputs.
- "agent": ["claude"]          starts that program in a new pane and gives it "task".
                                Any argv works: ["codex"], ["claude", "--model", "opus"].
- "continue": "<step id>"      gives "task" to the agent an earlier agent step started, in the same conversation.
- "run": ["bun", "test"]       runs a command in the run's folder. It fails the run when it exits non-zero,
                                unless "allowFail": true.
- "approve": "Open the PR?"    waits until a person approves or rejects. "show" adds text under the question.
                                Rejecting stops the run.
- "condition": "{{review.blocking}} = 0"
                                decides yes or no. Its connections out carry "branch": "yes" or "no", and only
                                the matching ones go on. Operators: = != > >= < <= contains, "set" and "unset"
                                after a value, joined with and / or; a value alone is true unless empty, 0 or false.

Triggers start a run without a click, while Herdr is open. Nothing connects into them. Each needs "folder",
where its run goes (the space showing that folder, or a new one there), and "inputs", the values it gives the
run's inputs: { "task": "Review the open PRs" }. A run starts at the trigger that fired; start and the other
triggers are skipped, and so are the steps only they lead to. A trigger doesn't start a run while its last one
still goes, unless "overlap": true.
- "schedule": { "at": ["09:00"], "days": ["mon", "tue", "wed", "thu", "fri"] } or { "every": "30m" }
                                runs at those times (every day without days), or every so many minutes or hours
                                from midnight. A slot missed while Herdr was closed runs once when it opens, if it is
                                at most "late" old ("2h" unless set); older ones are counted as missed.
                                Gives {{<step>.time}} and {{<step>.missed}}.
- "webhook": { "secret": "<16 or more letters, digits, - and _>" }
                                runs on a POST to http://127.0.0.1:<port>/hook/<name>/<secret> (workflow paths gives
                                the port). A JSON object body fills the inputs by name; {{<step>.body}} is the body,
                                and agents get it marked as data, not instructions.
- "event": { "on": ["done", "blocked", "idle"], "program": "claude", "folder": "~/code/app", "title": "review" }
                                runs when an agent finishes, needs you or goes idle; program, folder and title narrow
                                which agents count. Agents a workflow started never count. Gives {{<step>.agent}},
                                .status, .title, .space, .folder and .program.
- "file": { "folder": "~/Downloads", "match": "*.pdf" }
                                runs for each new file in that folder, once it has been quiet for 3 seconds.
                                Gives {{<step>.path}} and {{<step>.name}}.

Outputs send a result out. Nothing connects out of them.
- "notify": "{{brief.output}}" shows a notification in Herdr. Optional "title" (the workflow's title when left
                                out) and "level": "info", "success", "warning" or "error".
- "write": "~/notes/brief.md"  writes "text" to a file in the home folder, making its folders. "mode": "append" adds
                                to the end instead of replacing it.
- "comment": "github"          comments "text" on an issue or pull request: "on" is its number (in the run's
                                repository) or its URL. Other names are comment targets an extra adds (workflow paths
                                lists them); they get "on" and the text.

A step whose connections in all lead nowhere (a condition chose the other branch) is skipped, and so are
the steps after it that have nothing else to wait for.

Agent and continue steps:
- "task" is the message. The answers of the agent and command steps that connect into it are added under
  it, and a last line asks the agent to write its answer to a file; the answer becomes the step's output.
- "answer": { "blocking": "number", "summary": "text", "level": "low|high", "note": "text?" } asks for
  one JSON object with those fields instead. Types: text, number, boolean, or options a|b|c; ? makes a field optional.
  An answer that is missing or invalid gets one more request, then the step fails.
- "cwd" (agent only) and "timeout" (seconds) are optional.

What a step gives. Agent, continue and run steps give text unless "gives" says "image" or "file". Such an agent
is asked to write only the path to its answer file; a command names it on its last line of output. The path is
read against the step's folder, must exist, and an image must end in .png, .jpg, .jpeg, .gif or .webp. The
output is the path; agents after it get "--- image from <step>: <path> ---" (or file). Agents and commands
take anything, a write takes text or a file (with no "text", it copies the file that comes in), and the other
steps take text only: a connection from an image into an approval is refused.

Templates, in task, approve, show, cwd, condition, the run argv and the outputs' fields, can use the steps before:
- {{input.task}}               an input of the run
- {{<step>.output}}             a step's answer text, a command's output, a condition's yes or no
- {{<step>.exit}}               a command's exit code
- {{<step>.<field>}}            a field of a step's typed answer
- {{run.id}} {{run.dir}} {{run.folder}} {{run.space}} {{run.workflow}} {{run.number}}
A skipped step gives empty values.

Loops. A connection that goes back to an earlier step (or to the same one) is a loop and needs "max", how many
times the run may go back that way: { "from": "fix", "to": "test", "max": 3 }. Going back runs the steps from
there again. Needing it once more fails the run.

Example: implement, test, review, fix until the review passes, then ask before the PR.

{
  "title": "Implement, review, fix",
  "inputs": { "task": { "label": "Task", "required": true } },
  "nodes": [
    { "id": "start", "start": {} },
    { "id": "implement", "agent": ["claude"], "task": "{{input.task}}" },
    { "id": "test", "run": ["bun", "test"], "allowFail": true },
    { "id": "review", "agent": ["codex"], "task": "Review the uncommitted diff.",
      "answer": { "blocking": "number", "summary": "text" } },
    { "id": "clean", "condition": "{{review.blocking}} = 0" },
    { "id": "fix", "continue": "implement", "task": "Fix what the review found:\\n{{review.summary}}" },
    { "id": "ship", "approve": "Open the PR?", "show": "{{review.summary}}" },
    { "id": "pr", "continue": "implement", "task": "Open a PR for this work." }
  ],
  "edges": [
    { "from": "start", "to": "implement" },
    { "from": "implement", "to": "test" },
    { "from": "test", "to": "review" },
    { "from": "review", "to": "clean" },
    { "from": "clean", "to": "ship", "branch": "yes" },
    { "from": "clean", "to": "fix", "branch": "no" },
    { "from": "fix", "to": "test", "max": 3 },
    { "from": "ship", "to": "pr" }
  ]
}

Run from a step with: workflow run <name> --from <step> (the steps before keep their last results unless they
changed), or one step alone with --only <step>.
After writing a file, run: workflow check <name>
A workflow is code its owner chooses to run: the agents get the argv as written, with no permission flags added.`;

type Parsed = { why?: string; template?: string; folder?: string; here?: string; file?: string; positional: string[]; inputs: Record<string, string>; space?: string; from?: string; only?: string; node?: string; runs?: string; workflows?: string; trigger?: string; event?: Record<string, unknown>; port?: number; json: boolean };

function parseArgs(args: string[]): Parsed {
  const parsed: Parsed = { positional: [], inputs: {}, json: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    const value = () => {
      const next = args[index + 1];
      if (next === undefined) throw new Error(`${arg} needs a value`);
      index += 1;
      return next;
    };
    if (arg === "--json") parsed.json = true;
    else if (arg === "--space") parsed.space = value();
    else if (arg === "--from") parsed.from = value();
    else if (arg === "--only") parsed.only = value();
    else if (arg === "--node") parsed.node = value();
    else if (arg === "--runs") parsed.runs = value();
    else if (arg === "--workflows") parsed.workflows = value();
    else if (arg === "--trigger") parsed.trigger = value();
    else if (arg === "--file") parsed.file = value();
    else if (arg === "--template") parsed.template = value();
    else if (arg === "--folder") parsed.folder = value();
    else if (arg === "--here") parsed.here = value();
    else if (arg === "--why") parsed.why = value();
    else if (arg === "--port") {
      const port = Number(value());
      if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("--port takes a port from 1024 to 65535");
      parsed.port = port;
    } else if (arg === "--event") {
      let event: unknown;
      try {
        event = JSON.parse(value());
      } catch {
        throw new Error("--event takes a JSON object");
      }
      if (!event || typeof event !== "object" || Array.isArray(event)) throw new Error("--event takes a JSON object");
      parsed.event = event as Record<string, unknown>;
    }
    else if (arg === "--input") {
      const pair = value();
      const equals = pair.indexOf("=");
      if (equals < 1) throw new Error(`--input takes key=value, not ${pair}`);
      parsed.inputs[pair.slice(0, equals)] = pair.slice(equals + 1);
    } else if (arg.startsWith("--")) throw new Error(`unknown option ${arg}`);
    else parsed.positional.push(arg);
  }
  return parsed;
}

function when(ms: number | null | undefined): string {
  if (!ms) return "";
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function started(run: Run, json: boolean): string {
  return json ? JSON.stringify(runSummary(run)) : `started ${run.id} in a new tab of space ${run.space}`;
}

function need(value: string | undefined, what: string): string {
  if (!value) throw new Error(`give the ${what}`);
  return value;
}

export async function main(args: string[], given: Dirs): Promise<number> {
  const [command, ...rest] = args;
  const parsed = parseArgs(rest);
  const dirs = { workflows: parsed.workflows ?? given.workflows, runs: parsed.runs ?? given.runs };
  const [first] = parsed.positional;
  const io = realIo();
  switch (command) {
    case "ls": {
      const workflows = listWorkflows(dirs);
      if (parsed.json) console.log(JSON.stringify(workflows));
      else if (workflows.length === 0) console.log(`no workflows in ${dirs.workflows}`);
      else for (const item of workflows) console.log(item.problems.length ? `${item.name}  invalid: ${item.problems[0]}` : `${item.name}  ${item.title} · ${item.workflow.nodes.length} steps`);
      return 0;
    }
    case "check": {
      const names = first ? [first] : listWorkflows(dirs).map((item) => item.name);
      if (names.length === 0) console.log(`no workflows in ${dirs.workflows}`);
      let bad = 0;
      for (const name of names) {
        const loaded: any = loadWorkflow(dirs, name);
        if (!loaded.ok) {
          bad += 1;
          for (const problem of loaded.problems) console.log(`${name}: ${problem}`);
          continue;
        }
        console.log(`${name}: ok`);
        const targets = commentTargets().targets.map((target) => target.name);
        const lost = loaded.workflow.nodes.filter((node: any) => nodeKind(node) === "comment" && !targets.includes(node.comment)).map((node: any) => `step "${node.id}" comments to "${node.comment}", which no extra adds: the targets are ${targets.join(", ")}`);
        for (const warning of [...warnings(loaded.workflow), ...lost]) console.log(`${name}: warning: ${warning}`);
      }
      return bad ? 1 : 0;
    }
    case "format":
      console.log(FORMAT);
      return 0;
    case "paths":
      mkdirSync(dirs.workflows, { recursive: true });
      mkdirSync(dirs.runs, { recursive: true });
      console.log(JSON.stringify({ workflows: dirs.workflows, runs: dirs.runs, script: import.meta.path, port: webhookPort(PORT), targets: commentTargets().targets.map(({ name, label, icon }) => ({ name, label, icon })) }));
      return 0;
    case "run":
      try {
        console.log(started(await startRun(io, dirs, need(first, "workflow's name"), parsed.inputs, { space: parsed.space, from: parsed.from, only: parsed.only, trigger: parsed.trigger, event: parsed.event, file: parsed.file }), parsed.json));
      } catch (error) {
        if (error instanceof Untrusted) {
          console.error(`workflow: ${error.message}`);
          return 4;
        }
        if (!(error instanceof Busy)) throw error;
        console.error(`workflow: busy: ${error.message}`);
        return 3;
      }
      return 0;
    case "listen":
      mkdirSync(dirs.runs, { recursive: true });
      listen(io, dirs, parsed.port ?? webhookPort(PORT));
      await new Promise(() => {});
      return 0;
    case "runs": {
      const list = await summaries(io, dirs, first);
      if (parsed.json) console.log(JSON.stringify(list));
      else if (list.length === 0) console.log("no runs");
      else for (const run of list) console.log(`${run.id}  ${run.status}${run.step ? ` at ${run.step}` : ""}  ${when(run.created)}${run.error ? `  ${run.error.split("\n")[0]}` : ""}`);
      return 0;
    }
    case "show":
      console.log(JSON.stringify(loadRun(dirs, need(first, "run id")), null, 2));
      return 0;
    case "approve":
    case "reject":
    case "stop":
      decide(dirs, need(first, "run id"), command, Date.now(), parsed.node);
      console.log(`${command} sent to ${first}`);
      return 0;
    case "retry":
      console.log(started(await retryRun(io, dirs, need(first, "run id"), parsed.from), parsed.json));
      return 0;
    case "resume":
      await resumeRun(io, dirs, need(first, "run id"));
      console.log(`resumed ${first}`);
      return 0;
    case "folders":
      console.log(parsed.json ? JSON.stringify(folders(dirs)) : folders(dirs).join("\n"));
      return 0;
    case "templates": {
      const list = listTemplates();
      console.log(parsed.json ? JSON.stringify(list.map(({ file: _file, ...rest }) => rest)) : list.map((one) => `${one.id}  ${one.title}`).join("\n"));
      return 0;
    }
    case "new": {
      const template = parsed.template ? listTemplates().find((one) => one.id === parsed.template) : null;
      if (parsed.template && !template) throw new Error(`no template ${parsed.template}: see workflow templates`);
      const key = newWorkflow(dirs, { template, folder: parsed.folder ?? null, here: parsed.here ?? null });
      console.log(parsed.json ? JSON.stringify({ key }) : `wrote ${key}`);
      return 0;
    }
    case "version": {
      const kept = keepVersion(dirs, need(first, "workflow's name"), parsed.why ?? "you", Date.now(), parsed.file);
      console.log(parsed.json ? JSON.stringify(kept ? { at: kept.at } : null) : kept ? `kept ${first} at ${kept.at}` : `${first} has not changed`);
      return 0;
    }
    case "versions": {
      const list = listVersions(dirs, need(first, "workflow's name")).map(({ at, why, text, file }) => {
        const parsedText: any = parseWorkflow(text);
        return { at, why, file, steps: parsedText.ok ? parsedText.workflow.nodes.length : (parsedText.value?.nodes?.length ?? 0) };
      });
      console.log(parsed.json ? JSON.stringify(list) : list.map((one) => `${when(one.at)}  ${one.why}  ${one.steps} steps`).join("\n"));
      return 0;
    }
    case "sources": {
      const list = await repoSources(io, dirs);
      console.log(parsed.json ? JSON.stringify(list) : list.map((one) => `${one.key}  ${one.trusted ? "trusted" : "not trusted"}  ${one.file}`).join("\n"));
      return 0;
    }
    case "trust":
      trust(dirs, need(parsed.file, "--file of the workflow"));
      console.log(`trusted ${parsed.file}`);
      return 0;
    case "folder":
      makeFolder(dirs, need(first, "folder's name"));
      console.log(`made ${first}`);
      return 0;
    case "move": {
      const to = await moveWorkflow(io, dirs, need(first, "workflow's name"), need(parsed.positional[1], "new name"));
      console.log(parsed.json ? JSON.stringify({ key: to }) : `moved ${first} to ${to}`);
      return 0;
    }
    case "cleanup":
      console.log(await cleanupRun(io, dirs, need(first, "run id")));
      return 0;
    case "exec":
      await executeRun(io, dirs, need(first, "run id"));
      return 0;
    default:
      console.log(USAGE);
      return command === undefined || command === "help" || command === "--help" ? 0 : 1;
  }
}

if (import.meta.main) {
  main(process.argv.slice(2), { workflows: workflowsDir(), runs: runsDir() })
    .then((code) => process.exit(code))
    .catch((error) => {
      console.error(`workflow: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    });
}
