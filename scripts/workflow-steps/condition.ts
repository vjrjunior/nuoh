import { evaluate } from "../../lib/workflow.js";
import { scopeOf } from "../../lib/workflow-run.js";
import type { Record_ } from "../workflow-run";
import type { Step } from "./step";

export function condition(step: Step, node: any, record: Record_): void {
  const yes = evaluate(node.condition, scopeOf(step.run));
  record.output = yes ? "yes" : "no";
  record.fields = { branch: record.output };
}
