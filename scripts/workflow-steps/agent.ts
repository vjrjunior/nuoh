import { existsSync, readFileSync, rmSync } from "node:fs";
import { agentMessage, cap, fill, givesOf, readAnswer, retryMessage, RUN_LABEL } from "../../lib/workflow.js";
import { agentTerminal, nodeInputs, scopeOf } from "../../lib/workflow-run.js";
import type { Record_ } from "../workflow-run";
import { check, cwd, file, given, keep, POLL_MS, type Step } from "./step";

export const READY_MS = 120_000;
export const SCREEN_MS = 5000;
const TRUST = /trust (this|the files in this) folder|do you trust/i;

export async function agent(step: Step, node: any, record: Record_): Promise<void> {
  const run = step.run;
  const scope = scopeOf(run);
  const limit = node.timeout ? { at: step.now() + node.timeout * 1000, seconds: node.timeout } : null;
  if (!record.sent) {
    let terminal: string | null;
    if (node.continue) {
      terminal = agentTerminal(run, run.definition, node.continue);
      if (!terminal || !(await step.live(terminal))) throw new Error(`the agent of ${node.continue} is gone`);
    } else {
      terminal = await step.io.start({
        argv: node.agent,
        cwd: cwd(step, node),
        labels: { "herdr.space": run.space, ...(run.tab ? { "herdr.tab": run.tab } : {}), [RUN_LABEL]: `${run.id}:${node.id}` },
        child: true,
      });
      record.terminal = terminal;
      step.save();
      step.log(`  ${node.agent.join(" ")} in ${terminal}`);
      await ready(step, terminal);
    }
    record.terminal = terminal;
    record.file = file(step, node, record, node.answer ? "json" : "md");
    rmSync(record.file, { force: true });
    record.turn = (await step.io.get(terminal))?.turn ?? 0;
    const message = agentMessage({ title: run.definition.title ?? run.workflow, step: node.id, task: fill(node.task, scope), file: record.file, answer: node.answer, gives: givesOf(node), inputs: nodeInputs(step.graph, run, node.id) });
    await step.io.send(terminal, message);
    record.sent = true;
    step.save();
  }
  const terminal = record.terminal as string;
  const path = record.file as string;
  await settle(step, terminal, record.turn ?? 0, limit);
  let answer = answerOf(step, node, path);
  if (!answer.ok) {
    step.log(`  ${node.id}: ${answer.error ?? "no answer yet"}; asking once more`);
    const turn = (await step.io.get(terminal))?.turn ?? 0;
    await step.io.send(terminal, retryMessage({ file: path, answer: node.answer, error: answer.error, gives: givesOf(node) }));
    await settle(step, terminal, turn, limit);
    answer = answerOf(step, node, path);
  }
  if (!answer.ok) {
    const tail = (await step.io.screen(terminal, 40)).trim();
    throw new Error(`${node.id} wrote no usable answer${answer.error ? ` (${answer.error})` : ""}${tail ? `\n${tail}` : ""}`);
  }
  record.output = cap(answer.text);
  if (answer.fields) record.fields = answer.fields;
  if (answer.path) keep(step, node, record, givesOf(node), answer.path);
}

function answerOf(step: Step, node: any, path: string): { ok: boolean; text: string; fields?: Record<string, unknown>; error?: string; path?: string } {
  if (!existsSync(path)) return { ok: false, text: "" };
  const text = readFileSync(path, "utf8");
  const gives = givesOf(node);
  if (gives !== "text") {
    const found = given(step, node, text, gives);
    return found.ok ? { ok: true, text: found.path, path: found.path } : { ok: false, text, error: found.error };
  }
  if (!node.answer) return text.trim() ? { ok: true, text } : { ok: false, text };
  const read = readAnswer(text, node.answer);
  return read.ok ? { ok: true, text, fields: read.fields } : { ok: false, text, error: read.error };
}

async function ready(step: Step, terminal: string): Promise<void> {
  const since = step.now();
  let looked = -Infinity;
  for (;;) {
    check(step);
    const info = await step.io.get(terminal);
    if (!info || info.state !== "live") throw new Error(`the agent in ${terminal} exited before it was ready\n${(await step.io.screen(terminal, 20)).trim()}`);
    if (info.reported && info.status === "idle") return;
    if (step.now() - looked >= SCREEN_MS) {
      looked = step.now();
      if (TRUST.test(await step.io.screen(terminal, 40))) throw new Error(`the agent in ${terminal} asks whether to trust ${step.run.folder}: answer it there, then retry`);
    }
    if (step.now() - since > READY_MS) throw new Error(`the agent in ${terminal} never reported ready: agent steps are for agents`);
    await step.io.sleep(POLL_MS);
  }
}

async function settle(step: Step, terminal: string, before: number, limit: { at: number; seconds: number } | null): Promise<void> {
  let told = false;
  for (;;) {
    check(step);
    if (limit && step.now() > limit.at) throw new Error(`timed out after ${limit.seconds}s`);
    const info = await step.io.get(terminal);
    if (!info || info.state !== "live") throw new Error(`the agent in ${terminal} exited`);
    if (info.turn > before && (info.status === "idle" || info.status === "done")) {
      if (await step.io.waitChildren(terminal)) return;
      continue;
    }
    if (info.status === "blocked" && !told) step.log(`  the agent in ${terminal} waits for you`);
    told = info.status === "blocked";
    if (info.status === "working") await step.io.waitTurn(terminal);
    else await step.io.sleep(POLL_MS);
  }
}
