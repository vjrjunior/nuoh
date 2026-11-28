import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readLocalConfig } from "./config";

export type Target = { name: string; label: string; icon: string; argv: string[]; dir: string | null };

export const GITHUB: Target = { name: "github", label: "GitHub", icon: "github", argv: [], dir: null };
const NAME = /^[a-z0-9][a-z0-9_-]*$/i;
const ICON = /^[a-z0-9][a-z0-9-]*$/;

export function targetsIn(dir: string): { targets: Target[]; problems: string[] } {
  const file = join(dir, "workflows/targets.json");
  if (!existsSync(file)) return { targets: [], problems: [] };
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    return { targets: [], problems: [`${file} is not valid JSON: ${(error as Error).message}`] };
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return { targets: [], problems: [`${file}: expected an object of targets`] };
  const targets: Target[] = [];
  const problems: string[] = [];
  for (const [name, entry] of Object.entries(value as Record<string, unknown>)) {
    const given = entry as { label?: unknown; icon?: unknown; argv?: unknown };
    const argv = given?.argv;
    if (!NAME.test(name) || name === GITHUB.name) problems.push(`${file}: "${name}" can't name a target`);
    else if (!Array.isArray(argv) || argv.length === 0 || !argv.every((part) => typeof part === "string" && part !== "")) problems.push(`${file}: ${name} needs argv, a list like ["bun", "scripts/comment.ts", "{{on}}"]`);
    else
      targets.push({
        name,
        label: typeof given.label === "string" && given.label ? given.label : name,
        icon: typeof given.icon === "string" && ICON.test(given.icon) ? given.icon : "message-square",
        argv: (argv as string[]).map((part, index) => (index === 0 && part === "bun" ? process.execPath : part)),
        dir,
      });
  }
  return { targets, problems };
}

export function commentTargets(): { targets: Target[]; problems: string[] } {
  const targets: Target[] = [GITHUB];
  const problems: string[] = [];
  let extras: { path: string }[] = [];
  try {
    extras = readLocalConfig().extras;
  } catch (error) {
    problems.push((error as Error).message);
  }
  for (const extra of extras) {
    const found = targetsIn(extra.path);
    for (const target of found.targets) {
      if (targets.some((one) => one.name === target.name)) problems.push(`${extra.path}: another extra already has a target named ${target.name}`);
      else targets.push(target);
    }
    problems.push(...found.problems);
  }
  return { targets, problems };
}
