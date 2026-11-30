import type { Record_ } from "../workflow-run";
import type { Step } from "./step";

export function eventText(event: Record<string, unknown> | undefined): Record<string, string> {
  return Object.fromEntries(Object.entries(event ?? {}).map(([key, value]) => [key, typeof value === "string" ? value : JSON.stringify(value)]));
}

export function trigger(step: Step, kind: string | null, record: Record_): void {
  if (kind === "start") record.output = Object.entries(step.run.inputs).map(([name, value]) => `${name}: ${value}`).join("\n");
  else {
    record.fields = eventText(step.run.event);
    record.output = kind === "webhook" ? String(record.fields.body ?? "") : Object.entries(record.fields).map(([name, value]) => `${name}: ${value}`).join("\n");
  }
}
