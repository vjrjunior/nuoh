import { writeFileSync } from "node:fs";
import { cap, fill, givesOf } from "../../lib/workflow.js";
import { scopeOf } from "../../lib/workflow-run.js";
import type { Record_ } from "../workflow-run";
import { cwd, file, given, keep, type Step } from "./step";

export async function command(step: Step, node: any, record: Record_): Promise<void> {
  const scope = scopeOf(step.run);
  const argv = node.run.map((part: string) => fill(part, scope));
  step.log(`  $ ${argv.join(" ")}`);
  const result = await step.io.spawn(argv, cwd(step, node), node.timeout ? node.timeout * 1000 : null);
  const path = file(step, node, record, "log");
  writeFileSync(path, result.output);
  record.file = path;
  record.output = cap(result.output);
  record.exit = result.exit;
  if (result.exit !== 0 && !node.allowFail) throw new Error(`${argv.join(" ")} exited with ${result.exit}`);
  const gives = givesOf(node);
  if (gives === "text") return;
  const last = result.output.trim().split("\n").at(-1) ?? "";
  const found = given(step, node, last, gives);
  if (!found.ok) throw new Error(`${node.id} gave no usable ${gives}: ${found.error}`);
  keep(step, node, record, gives, found.path);
}
