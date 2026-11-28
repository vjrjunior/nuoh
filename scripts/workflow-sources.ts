import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { isWorkflowName, nodeKind, repoKey, slug } from "../lib/workflow.js";
import type { Dirs, Io } from "./workflow-run";

export type RepoSource = { key: string; file: string; repo: string; repoName: string; trusted: boolean };

export const REPO_FOLDER = ".nuoh/workflows";

function trustFile(dirs: Dirs): string {
  return join(dirname(dirs.runs), "workflow-trust.json");
}

function readTrust(dirs: Dirs): Record<string, string> {
  try {
    const value = JSON.parse(readFileSync(trustFile(dirs), "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function digest(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function isTrusted(dirs: Dirs, file: string): boolean {
  if (!existsSync(file)) return false;
  return readTrust(dirs)[file] === digest(readFileSync(file, "utf8"));
}

export function trust(dirs: Dirs, file: string): void {
  if (!existsSync(file)) throw new Error(`no workflow ${file}`);
  const next = { ...readTrust(dirs), [file]: digest(readFileSync(file, "utf8")) };
  const path = trustFile(dirs);
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`);
  renameSync(temp, path);
}

export function repoProblems(workflow: any): string[] {
  return (workflow?.nodes ?? []).some((node: any) => nodeKind(node) === "webhook") ? ["a repository's workflow can't have a webhook: its secret would be in git"] : [];
}

export async function repoSources(io: Io, dirs: Dirs): Promise<RepoSource[]> {
  let spaces: { folder: string; machine: string | null }[] = [];
  try {
    spaces = await io.spaces();
  } catch {
    return [];
  }
  const mains = new Set<string>();
  for (const space of spaces) {
    if (space.machine || !space.folder || !existsSync(space.folder)) continue;
    const result = await io.git(["rev-parse", "--path-format=absolute", "--git-common-dir"], space.folder);
    if (result.code === 0) mains.add(result.stdout.trim().replace(/\/\.git\/?$/, ""));
  }
  const out: RepoSource[] = [];
  for (const main of [...mains].sort()) {
    const dir = join(main, REPO_FOLDER);
    if (!existsSync(dir)) continue;
    const repoName = slug(basename(main));
    for (const file of readdirSync(dir).filter((one) => one.endsWith(".json") && isWorkflowName(one.slice(0, -5))).sort()) {
      const path = join(dir, file);
      out.push({ key: repoKey(repoName, file.slice(0, -5)), file: path, repo: main, repoName, trusted: isTrusted(dirs, path) });
    }
  }
  return out;
}
