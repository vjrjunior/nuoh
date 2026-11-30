import { kit } from "../recipes/kit";
import { PREFIX } from "../recipes/recipe";

export type Entries = Record<string, unknown>;
export type Merged = { text: string | null; owned: Entries; warning?: string };

const PROGRAMS: Entries = {
  workflow: { name: "Workflow", icon: `mods/${PREFIX}${kit.name}/icons/route.svg`, tint: true },
};

function isTable(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function read(text: string | null): { table: Record<string, unknown>; programs: Record<string, unknown> } | null {
  if (text === null) return { table: {}, programs: {} };
  let table: unknown;
  try {
    table = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isTable(table)) return null;
  const programs = table.programs ?? {};
  if (!isTable(programs)) return null;
  return { table, programs };
}

function write(table: Record<string, unknown>): string {
  return `${JSON.stringify(table, null, 2)}\n`;
}

export function mergePrograms(text: string | null, owned: Entries, wanted: Entries = PROGRAMS): Merged {
  const parsed = read(text);
  if (!parsed) return { text: null, owned, warning: "programs.json is not a JSON object with a programs table: left it as it is" };
  const programs = { ...parsed.programs };
  const next: Entries = {};
  for (const [name, entry] of Object.entries(wanted)) {
    const current = programs[name];
    if (current === undefined || (Object.hasOwn(owned, name) && same(current, owned[name]))) {
      programs[name] = entry;
      next[name] = entry;
    }
  }
  for (const [name, entry] of Object.entries(owned)) {
    if (!Object.hasOwn(wanted, name) && same(programs[name], entry)) delete programs[name];
  }
  const merged = write({ ...parsed.table, programs });
  return { text: merged === text ? text : merged, owned: next };
}

export function removePrograms(text: string | null, owned: Entries): string | null | undefined {
  const parsed = read(text);
  if (!parsed || text === null) return undefined;
  const programs = { ...parsed.programs };
  for (const [name, entry] of Object.entries(owned)) if (same(programs[name], entry)) delete programs[name];
  const table = { ...parsed.table, programs };
  if (Object.keys(programs).length === 0 && Object.keys(table).length === 1) return null;
  return write(table);
}
