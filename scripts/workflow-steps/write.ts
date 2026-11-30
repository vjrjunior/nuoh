import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fill } from "../../lib/workflow.js";
import { nodeInputs, scopeOf } from "../../lib/workflow-run.js";
import { expandHome } from "../../lib/paths.js";
import type { Record_ } from "../workflow-run";
import type { Step } from "./step";

export async function write(step: Step, node: any, record: Record_): Promise<void> {
  const scope = scopeOf(step.run);
  const home = resolve(step.io.home());
  const path = resolve(expandHome(fill(node.write, scope).trim(), home));
  if (!path.startsWith(home + sep)) throw new Error(`${path} is not in the home folder`);
  const text = fill(node.text ?? "", scope);
  const incoming = text.trim() ? null : nodeInputs(step.graph, step.run, node.id).find((input) => input.gives === "file");
  mkdirSync(dirname(path), { recursive: true });
  if (incoming) {
    if (node.mode === "append") appendFileSync(path, readFileSync(incoming.output));
    else copyFileSync(incoming.output, path);
  } else if (node.mode === "append") appendFileSync(path, text.endsWith("\n") ? text : `${text}\n`);
  else writeFileSync(path, text);
  step.log(`  ${node.mode === "append" ? "added to" : "wrote"} ${path}`);
  record.file = path;
  record.output = path;
}
