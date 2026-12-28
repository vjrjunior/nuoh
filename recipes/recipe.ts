export type ModSource = { name: string; from: "mods" | "frame" | "repo"; root?: string };
export type Editor = { name: string; argv: string[] };
export type Copy = { name: string; files: Record<string, string>; meta: Record<string, unknown> };
export type LayoutNode = Record<string, unknown>;
export type KeyCommand = { command: string; args?: Record<string, unknown> };
export type ModCommand = { mod: string; command: string };
export type RecipeContext = {
  copies: Record<string, Copy>;
  layout: LayoutNode;
  replacements: Record<string, string>;
  keys: Record<string, string | KeyCommand | ModCommand>;
  modKeys: Record<string, Record<string, string>>;
  repo?: string;
  bun?: string;
  editor?: Editor;
  options: Record<string, unknown>;
};
export type Recipe = { name: string; mods: ModSource[]; options?: Record<string, unknown>; apply(context: RecipeContext): void };

export const LAYOUT = "nuoh";
export const PREFIX = "nuoh-";

export class RecipeError extends Error {}

export function findNode(node: LayoutNode, id: string): LayoutNode {
  const found = search(node, id);
  if (!found) throw new RecipeError(`layout node ${id} not found`);
  return found;
}

function search(node: LayoutNode, id: string): LayoutNode | null {
  if (node.id === id) return node;
  for (const child of (node.children as LayoutNode[] | undefined) ?? []) {
    const found = search(child, id);
    if (found) return found;
  }
  return null;
}

const count = (copy: Copy, text: string): number => Object.values(copy.files).reduce((total, file) => total + file.split(text).length - 1, 0);

export function exact(copy: Copy, from: string, to: string, expected = 1): void {
  const found = count(copy, from);
  if (found !== expected) throw new RecipeError(`${copy.name}: expected ${expected} of ${JSON.stringify(from)}, found ${found}`);
  for (const [name, text] of Object.entries(copy.files)) copy.files[name] = text.replaceAll(from, () => to);
}

const KIT_IMPORT = /^import \{([^}]*)\} from "\.\.\/\.\.\/kit\/kit\.js";$/gm;
const GPUI_IMPORT = /^import [^\n]* from "gpui-kit";$/gm;

export function kitImport(copy: Copy, names: string[], file = "main.js"): void {
  const text = copy.files[file];
  if (text === undefined) throw new RecipeError(`${copy.name}: no ${file}`);
  const kit = [...text.matchAll(KIT_IMPORT)];
  if (kit.length > 1) throw new RecipeError(`${copy.name}/${file}: expected at most 1 import from the kit, found ${kit.length}`);
  const have = (kit[0]?.[1] ?? "").split(",").map((name) => name.trim()).filter(Boolean);
  const line = `import { ${[...new Set([...have, ...names])].join(", ")} } from "../../kit/kit.js";`;
  if (kit.length === 1) {
    copy.files[file] = text.replace(KIT_IMPORT, () => line);
    return;
  }
  const gpui = [...text.matchAll(GPUI_IMPORT)].length;
  if (gpui !== 1) throw new RecipeError(`${copy.name}/${file}: expected 1 import from "gpui-kit", found ${gpui}`);
  copy.files[file] = text.replace(GPUI_IMPORT, (found) => `${found}\n${line}`);
}

const HERDR_IMPORT = /^import \{([^}\n]*)\} from "herdr";$/m;

export function herdrImport(copy: Copy, needed: string[]): void {
  pattern([copy], HERDR_IMPORT, (_whole, names) => {
    const listed = names.split(",").map((name) => name.trim()).filter(Boolean);
    return `import { ${[...listed, ...needed.filter((name) => !listed.includes(name))].join(", ")} } from "herdr";`;
  }, 1);
}

export function span(copy: Copy, from: string, until: string, to: string): void {
  const found = count(copy, from);
  if (found !== 1) throw new RecipeError(`${copy.name}: expected 1 of ${JSON.stringify(from)}, found ${found}`);
  for (const [name, text] of Object.entries(copy.files)) {
    const start = text.indexOf(from);
    if (start < 0) continue;
    const end = text.indexOf(until, start + from.length);
    if (end < 0) throw new RecipeError(`${copy.name}: expected ${JSON.stringify(until)} after ${JSON.stringify(from)}`);
    copy.files[name] = `${text.slice(0, start)}${to}${text.slice(end + until.length)}`;
  }
}

export function pattern(copies: Copy[], regex: RegExp, to: string | ((...groups: string[]) => string), minimum = 0): number {
  let total = 0;
  for (const copy of copies) {
    for (const [name, text] of Object.entries(copy.files)) {
      copy.files[name] = text.replace(regex, (...groups: string[]) => {
        total += 1;
        return typeof to === "string" ? to : to(...groups);
      });
    }
  }
  if (total < minimum) throw new RecipeError(`expected at least ${minimum} of ${regex}, found ${total}`);
  return total;
}
