import { writeFileSync } from "node:fs";
import { commentPath, fill } from "../../lib/workflow.js";
import { scopeOf } from "../../lib/workflow-run.js";
import type { Record_ } from "../workflow-run";
import { file, type Step } from "./step";

export const COMMENT_MS = 60_000;

function lastLine(text: string): string {
  return (
    text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .at(-1) ?? ""
  );
}

export async function comment(step: Step, node: any, record: Record_): Promise<void> {
  const scope = scopeOf(step.run);
  const on = fill(node.on, scope).trim();
  const text = fill(node.text, scope);
  let argv: string[];
  let cwd = step.run.folder;
  if (node.comment === "github") {
    const path = commentPath(on);
    if (!path) throw new Error(`"${on}" is not an issue or pull request number, or its URL`);
    argv = ["gh", "api", path, "-F", "body=@-", "--jq", ".html_url"];
  } else {
    const targets = await step.io.targets();
    const target = targets.find((one) => one.name === node.comment);
    if (!target) throw new Error(`there is no comment target "${node.comment}": the targets are ${targets.map((one) => one.name).join(", ")}`);
    argv = target.argv.map((part) => part.replaceAll("{{on}}", on));
    if (target.dir) cwd = target.dir;
  }
  step.log(`  comment on ${on} (${node.comment})`);
  const result = await step.io.spawn(argv, cwd, COMMENT_MS, text);
  const log = file(step, node, record, "log");
  writeFileSync(log, result.output);
  record.file = log;
  if (result.exit !== 0) throw new Error(`${argv[0]} exited with ${result.exit}${lastLine(result.output) ? `: ${lastLine(result.output)}` : ""}`);
  record.output = lastLine(result.output) || "Commented";
}
