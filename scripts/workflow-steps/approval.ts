import { fill } from "../../lib/workflow.js";
import { scopeOf } from "../../lib/workflow-run.js";
import type { Record_ } from "../workflow-run";
import { Stopped, type Step } from "./step";

export async function approval(step: Step, node: any, record: Record_): Promise<void> {
  const scope = scopeOf(step.run);
  record.status = "approval";
  step.save();
  step.log(`  ${node.id}: ${fill(node.approve, scope)}`);
  if (node.show) step.log(fill(node.show, scope));
  step.log(step.gates.size ? `  Type a ${node.id} to approve or r ${node.id} to reject, then Enter.` : "  Type a to approve or r to reject, then Enter.");
  const answer = await new Promise<string>((resolve) => {
    step.gates.set(node.id, resolve);
    step.status();
  });
  step.gates.delete(node.id);
  if (answer === "reject") throw new Stopped("rejected");
  record.status = "running";
  record.output = "approved";
  step.status();
}
