import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fill } from "../../lib/workflow.js";
import { scopeOf } from "../../lib/workflow-run.js";
import { writeAtomic } from "../files";
import type { Record_ } from "../workflow-run";
import type { Step } from "./step";

export type Notice = { id: string; title: string; body: string; level: string; node: string; at: number };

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

export async function notify(step: Step, node: any, record: Record_): Promise<void> {
  const scope = scopeOf(step.run);
  const notice: Notice = {
    id: `${step.run.id}:${node.id}:${record.attempt}:${record.epoch}`,
    title: fill(node.title ?? "", scope).trim() || (step.run.definition.title ?? step.run.workflow),
    body: fill(node.notify, scope).trim(),
    level: node.level ?? "info",
    node: node.id,
    at: step.now(),
  };
  const file = noticesFile(step.run.dir);
  writeAtomic(file, `${JSON.stringify([...readNotices(step.run.dir), notice], null, 2)}\n`);
  step.log(`  ${node.id}: ${notice.title}: ${notice.body.split("\n")[0]}`);
  record.output = notice.body;
}
