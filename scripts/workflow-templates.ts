import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { isTrigger, isWorkflowName, nodeKind, parseWorkflow, slug } from "../lib/workflow.js";
import { readLocalConfig } from "./config";
import type { Dirs } from "./workflow-run";

export type Template = { id: string; title: string; about: string; icon: string; from: string | null; file: string };

export const TEMPLATES = join(import.meta.dir, "../templates/workflows");
const ICON: Record<string, string> = { schedule: "clock", webhook: "webhook", event: "zap", file: "file-plus" };
const BLANK = { title: "New workflow", inputs: {}, nodes: [{ id: "start", start: {}, at: [0, 0] }], edges: [] };

function iconOf(workflow: any): string {
  const trigger = (workflow.nodes ?? []).find((node: any) => isTrigger(node));
  if (trigger) return ICON[nodeKind(trigger) ?? ""] ?? "route";
  return (workflow.nodes ?? []).some((node: any) => nodeKind(node) === "approve") ? "git-pull-request" : "route";
}

function templatesIn(dir: string, from: string | null): Template[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json") && isWorkflowName(file.slice(0, -5)))
    .sort()
    .flatMap((file) => {
      const parsed: any = parseWorkflow(readFileSync(join(dir, file), "utf8"));
      if (!parsed.ok) return [];
      const name = file.slice(0, -5);
      return [{ id: from ? `${from}/${name}` : name, title: parsed.workflow.title ?? name, about: parsed.workflow.about ?? "", icon: iconOf(parsed.workflow), from, file: join(dir, file) }];
    });
}

export function listTemplates(root = TEMPLATES): Template[] {
  let extras: { path: string }[] = [];
  try {
    extras = readLocalConfig().extras;
  } catch {
    extras = [];
  }
  return [...templatesIn(root, null), ...extras.flatMap((extra) => templatesIn(join(extra.path, "workflows/templates"), slug(basename(extra.path))))];
}

function short(folder: string): string {
  const home = homedir();
  return folder === home ? "~" : folder.startsWith(`${home}/`) ? `~/${folder.slice(home.length + 1)}` : folder;
}

export function secret(): string {
  const letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => letters[byte % letters.length]).join("");
}

export function newWorkflow(dirs: Dirs, { template = null, folder = null, here = null }: { template?: Template | null; folder?: string | null; here?: string | null }): string {
  const value: any = template ? JSON.parse(readFileSync(template.file, "utf8")) : structuredClone(BLANK);
  for (const node of value.nodes ?? []) {
    if (!isTrigger(node)) continue;
    if (here) node.folder = short(here);
    if (nodeKind(node) === "webhook") node.webhook = { secret: secret() };
  }
  if (folder && !isWorkflowName(folder)) throw new Error(`"${folder}" can't name a folder`);
  const dir = folder ? join(dirs.workflows, folder) : dirs.workflows;
  mkdirSync(dir, { recursive: true });
  const base = slug(value.title ?? "workflow");
  let name = base;
  for (let n = 2; existsSync(join(dir, `${name}.json`)); n += 1) name = `${base}-${n}`;
  writeFileSync(join(dir, `${name}.json`), `${JSON.stringify(value, null, 2)}\n`);
  return folder ? `${folder}/${name}` : name;
}
