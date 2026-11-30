import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fill, givenPath } from "../../lib/workflow.js";
import { scopeOf } from "../../lib/workflow-run.js";
import { expandHome } from "../../lib/paths.js";
import type { Io, Record_, Run } from "../workflow-run";

export const POLL_MS = 1000;

export class Stopped extends Error {}

export type Step = {
  run: Run;
  graph: any;
  io: Io;
  gates: Map<string, (decision: string) => void>;
  stopping: string | null;
  log(text: string): void;
  save(): void;
  now(): number;
  status(): void;
  live(address: string): Promise<boolean>;
};

export function file(step: Step, node: any, record: Record_, extension: string): string {
  return join(step.run.dir, `${node.id}-${record.attempt}.${extension}`);
}

export function cwd(step: Step, node: any): string {
  return expandHome(node.cwd ? fill(node.cwd, scopeOf(step.run)) : step.run.folder, step.io.home());
}

export function check(step: Step): void {
  if (step.stopping) throw new Stopped(step.stopping);
}

export function given(step: Step, node: any, text: string, gives: string): { ok: true; path: string } | { ok: false; error: string } {
  const found = givenPath(text, cwd(step, node), gives, step.io.home());
  if (!found.ok) return found;
  if (!existsSync(found.path)) return { ok: false, error: `${found.path} isn't there` };
  return found;
}

export function keep(step: Step, node: any, record: Record_, gives: string, path: string): void {
  record.gives = gives;
  record.output = path;
  if (gives !== "image") return;
  const ext = path.split(".").pop()!.toLowerCase();
  const image = `data/nuoh-workflows/${step.run.id}/${node.id}.${ext}`;
  try {
    mkdirSync(dirname(join(step.io.appHome(), image)), { recursive: true });
    copyFileSync(path, join(step.io.appHome(), image));
    record.image = image;
  } catch (error) {
    step.log(`  ${node.id}: no thumbnail: ${error instanceof Error ? error.message : String(error)}`);
  }
}
