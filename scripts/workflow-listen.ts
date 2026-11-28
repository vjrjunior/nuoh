import { timingSafeEqual } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { nodeKind } from "../lib/workflow.js";
import { Busy, type Dirs, type Io, listWorkflows, startRun } from "./workflow-run";

export const BODY_MAX = 64 * 1024;
export const PORT = 7781;
const HOOK = /^\/hook\/((?:[a-z0-9][a-z0-9_-]*\/)?[a-z0-9][a-z0-9_-]*)\/([A-Za-z0-9_-]+)\/?$/i;

export type Answer = { status: number; body: Record<string, unknown> };

function same(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    timingSafeEqual(left, left);
    return false;
  }
  return timingSafeEqual(left, right);
}

function inputsFrom(body: string, declared: Record<string, unknown>): Record<string, string> {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return {};
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const inputs: Record<string, string> = {};
  for (const [key, given] of Object.entries(value as Record<string, unknown>)) {
    if (!Object.hasOwn(declared, key) || given === null || given === undefined) continue;
    inputs[key] = typeof given === "string" ? given : JSON.stringify(given);
  }
  return inputs;
}

export async function answerHook(io: Io, dirs: Dirs, method: string, path: string, body: string): Promise<Answer> {
  if (method !== "POST") return { status: 405, body: { error: "POST only" } };
  const match = HOOK.exec(path);
  if (!match) return { status: 404, body: { error: "no such hook" } };
  const [, name, secret] = match;
  if (Buffer.byteLength(body) > BODY_MAX) return { status: 413, body: { error: `the body is over ${BODY_MAX} bytes` } };
  const item = listWorkflows(dirs).find((one: any) => one.name === name);
  const hooks = (item?.workflow?.nodes ?? []).filter((node: any) => nodeKind(node) === "webhook");
  if (!item?.workflow || hooks.length === 0) return { status: 404, body: { error: "no such hook" } };
  const node = hooks.find((one: any) => same(String(one.webhook?.secret ?? ""), secret));
  if (!node) return { status: 403, body: { error: "wrong secret" } };
  try {
    const run = await startRun(io, dirs, name, inputsFrom(body, item.workflow.inputs ?? {}), { trigger: node.id, event: { body } });
    return { status: 202, body: { run: run.id } };
  } catch (error) {
    if (error instanceof Busy) return { status: 409, body: { error: error.message } };
    return { status: 422, body: { error: error instanceof Error ? error.message : String(error) } };
  }
}

export function listen(io: Io, dirs: Dirs, port: number): void {
  const status = (fields: Record<string, unknown>) => writeFileSync(join(dirs.runs, "listener.json"), `${JSON.stringify({ port, pid: process.pid, at: Date.now(), ...fields })}\n`);
  try {
    Bun.serve({
      hostname: "127.0.0.1",
      port,
      maxRequestBodySize: BODY_MAX + 1,
      async fetch(request) {
        const url = new URL(request.url);
        const length = Number(request.headers.get("content-length") ?? 0);
        const body = length > BODY_MAX ? "x".repeat(BODY_MAX + 1) : await request.text();
        const answer = await answerHook(io, dirs, request.method, url.pathname, body);
        return Response.json(answer.body, { status: answer.status });
      },
    });
  } catch (error) {
    status({ error: `can't listen on 127.0.0.1:${port}: ${error instanceof Error ? error.message : String(error)}` });
    throw error;
  }
  status({});
  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"] as const)
    process.on(signal, () => {
      rmSync(join(dirs.runs, "listener.json"), { force: true });
      process.exit(0);
    });
  io.print(`Listening for workflow webhooks on http://127.0.0.1:${port}/hook/<workflow>/<secret>`);
}
