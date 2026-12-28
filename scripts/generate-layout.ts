import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { recipesWith } from "../recipes/order";
import { type Copy, type Editor, type KeyCommand, LAYOUT, type LayoutNode, type ModCommand, type ModSource, PREFIX, type Recipe, RecipeError, type RecipeContext } from "../recipes/recipe";

export type GenerateOptions = { home: string; version: string; repo: string; bun: string; editor?: Editor; skeleton?: string };
export type Generated = {
  layoutText: string;
  mods: Record<string, Record<string, string>>;
  replacements: Record<string, string>;
  keys: Record<string, string | KeyCommand>;
  modKeys: Record<string, Record<string, string>>;
};

const REFERENCE = /(\bmod:\s*"|\{\s*name:\s*")([a-z-]+)"/g;
const LEFTOVER = /(openOverlay\(\{[^)]*\bmod:\s*|"mod\.open",\s*\{\s*name:\s*)['`]([a-z-]+)['`]/g;

function sourceFolder(source: ModSource, options: GenerateOptions): string {
  if (source.from === "repo") return join(source.root ?? options.repo, "mods", source.name);
  return join(options.home, source.from, source.name);
}

const KIT_SPECIFIER = /(["'`])((?:[^"'`\n]*\/)?kit\/([a-z-]+\.js))\1/g;
const KIT_SIBLING = /(["'`])\.\/([a-z-]+\.js)\1/g;
const KIT_FOLDERS = ["icons", "file-icons"];

function installKit(mod: string, options: GenerateOptions, files: Record<string, string>): void {
  const wanted: string[] = [];
  for (const [file, text] of Object.entries(files)) {
    for (const match of text.matchAll(KIT_SPECIFIER)) {
      if (match[2] !== `../../kit/${match[3]}`) throw new RecipeError(`${mod}/${file}: import the kit as "../../kit/${match[3]}"`);
    }
    files[file] = text.replace(KIT_SPECIFIER, (_whole, quote: string, _path: string, name: string) => {
      wanted.push(name);
      return `${quote}./${name}${quote}`;
    });
  }
  const own = new Set(Object.keys(files));
  const added = new Set<string>();
  while (wanted.length > 0) {
    const name = wanted.pop() as string;
    if (added.has(name)) continue;
    const path = join(options.repo, "kit", name);
    if (!existsSync(path)) throw new RecipeError(`${mod}: kit/${name} not found`);
    const text = readFileSync(path, "utf8");
    if (own.has(name) && files[name] !== text) throw new RecipeError(`${mod}/${name} has the name of a module in kit/`);
    added.add(name);
    files[name] = text;
    for (const match of text.matchAll(KIT_SIBLING)) wanted.push(match[2] as string);
  }
}

function installKitIcons(options: GenerateOptions, files: Record<string, string>): void {
  for (const folder of KIT_FOLDERS) {
    const icons = join(options.repo, "kit", folder);
    if (!existsSync(icons)) continue;
    for (const icon of readdirSync(icons).filter((name) => name.endsWith(".svg"))) files[`${folder}/${icon}`] = readFileSync(join(icons, icon), "utf8");
  }
}

const LIB_SPECIFIER = /(["'`])\.\.\/\.\.\/lib\/((?:[a-z-]+\/)?[a-z-]+\.js)\1/g;
const LIB_SIBLING = /(["'`])\.\/([a-z-]+\.js)\1/g;

const installedName = (path: string): string => path.replace("/", "-");

function installLib(source: ModSource, options: GenerateOptions, files: Record<string, string>): void {
  const wanted: string[] = [];
  for (const [file, text] of Object.entries(files)) {
    files[file] = text.replace(LIB_SPECIFIER, (_whole, quote: string, path: string) => {
      wanted.push(path);
      return `${quote}./${installedName(path)}${quote}`;
    });
  }
  const own = new Set(Object.keys(files));
  const added = new Set<string>();
  const folders = [...(source.root ? [join(source.root, "lib")] : []), join(options.repo, "lib")];
  while (wanted.length > 0) {
    const path = wanted.pop() as string;
    const name = installedName(path);
    if (added.has(name)) continue;
    if (own.has(name)) throw new RecipeError(`${source.name}/${name} has the name of a module in lib/`);
    const folder = folders.find((root) => existsSync(join(root, path)));
    if (!folder) throw new RecipeError(`${source.name}: lib/${path} not found in ${folders.join(" or ")}`);
    const inside = path.includes("/") ? path.slice(0, path.indexOf("/")) : null;
    let text = readFileSync(join(folder, path), "utf8");
    for (const match of text.matchAll(LIB_SIBLING)) wanted.push(inside ? `${inside}/${match[2]}` : (match[2] as string));
    if (inside) text = text.replace(LIB_SIBLING, (_whole, quote: string, sibling: string) => `${quote}./${inside}-${sibling}${quote}`);
    added.add(name);
    files[name] = text;
  }
}

function readCopy(source: ModSource, options: GenerateOptions): Copy {
  const folder = sourceFolder(source, options);
  if (!existsSync(join(folder, "main.js"))) throw new RecipeError(`mod ${source.name} not found in ${folder}`);
  const files: Record<string, string> = {};
  for (const name of readdirSync(folder)) {
    if (name.endsWith(".js") || name.endsWith(".sh")) files[name] = readFileSync(join(folder, name), "utf8");
  }
  if (source.from === "repo") {
    if (existsSync(join(folder, "LICENSE"))) files.LICENSE = readFileSync(join(folder, "LICENSE"), "utf8");
    const icons = join(folder, "icons");
    if (existsSync(icons)) {
      for (const icon of readdirSync(icons).filter((name) => name.endsWith(".svg"))) files[`icons/${icon}`] = readFileSync(join(icons, icon), "utf8");
    }
    installKit(source.name, options, files);
    if (source.name === "kit") installKitIcons(options, files);
    installLib(source, options, files);
  }
  return { name: source.name, files, meta: JSON.parse(readFileSync(join(folder, "mod.json"), "utf8")) };
}

function rewireFiles(copies: Record<string, Copy>, prefix: string): void {
  for (const copy of Object.values(copies)) {
    for (const [file, text] of Object.entries(copy.files)) {
      const rewired = text.replace(REFERENCE, (whole, start: string, name: string) => (Object.hasOwn(copies, name) ? `${start}${prefix}${name}"` : whole));
      for (const match of rewired.matchAll(LEFTOVER)) {
        if (Object.hasOwn(copies, match[2] as string)) throw new RecipeError(`${copy.name}/${file}: cannot rewire the reference to ${match[2]}`);
      }
      copy.files[file] = rewired;
    }
  }
}

function rewireLayout(node: unknown, copies: Record<string, Copy>, prefix: string): void {
  if (Array.isArray(node)) {
    for (const child of node) rewireLayout(child, copies, prefix);
    return;
  }
  if (node === null || typeof node !== "object") return;
  const fields = node as LayoutNode;
  const named = (value: unknown) => (typeof value === "string" && Object.hasOwn(copies, value) ? `${prefix}${value}` : value);
  for (const [key, value] of Object.entries(fields)) {
    if (key === "mod" || key === "terminal_menu") fields[key] = named(value);
    else if (key === "link_handlers" && Array.isArray(value)) fields[key] = value.map(named);
    else rewireLayout(value, copies, prefix);
  }
}

function rewirePalettes(copies: Record<string, Copy>, prefix: string): void {
  for (const copy of Object.values(copies)) {
    if (!Array.isArray(copy.meta.palette)) continue;
    copy.meta.palette = copy.meta.palette.map((entry: Record<string, unknown>) => {
      if (typeof entry?.command !== "string") return entry;
      if (entry.command.startsWith(`${copy.name}.`)) return { ...entry, command: `${prefix}${entry.command}` };
      const args = entry.args as { name?: string } | undefined;
      if (entry.command === "mod.open" && args?.name && Object.hasOwn(copies, args.name)) return { ...entry, args: { ...args, name: `${prefix}${args.name}` } };
      return entry;
    });
  }
}

function keyAction(action: string | KeyCommand | ModCommand, copies: Record<string, Copy>): string | KeyCommand {
  if (typeof action === "string") return `mod.open:${PREFIX}${action}`;
  if (!("mod" in action)) return action;
  if (!Object.hasOwn(copies, action.mod)) throw new RecipeError(`a key runs ${action.mod}.${action.command}, and ${action.mod} has no copy`);
  return `${PREFIX}${action.mod}.${action.command}`;
}

function modSection(mod: string, bound: Record<string, string>, copies: Record<string, Copy>): Record<string, string> {
  if (!Object.hasOwn(copies, mod)) throw new RecipeError(`keys are bound for ${mod}, and ${mod} has no copy`);
  return Object.fromEntries(Object.entries(bound).map(([key, command]) => [key, `${PREFIX}${mod}.${command}`]));
}

function applyRecipes(recipes: Recipe[], context: Omit<RecipeContext, "options">): void {
  for (const recipe of recipes) {
    try {
      recipe.apply({ ...context, options: recipe.options ?? {} });
    } catch (error) {
      throw new RecipeError(`recipe ${recipe.name}: ${(error as Error).message}`);
    }
  }
}

function modFiles(copy: Copy, version: string): Record<string, string> {
  const meta = { ...copy.meta, cloned_from: { name: copy.name, version } };
  return { ...copy.files, "mod.json": `${JSON.stringify(meta, null, 2)}\n` };
}

const SYNC: ModSource = { name: "sync", from: "repo" };

function finishLayout(layout: LayoutNode, options: GenerateOptions): LayoutNode {
  const sync = { id: "sync", content: { mod: SYNC.name, props: { built: options.version, repo: options.repo, bun: options.bun } }, edge: "right", align: "end" };
  return {
    ...layout,
    cloned_from: { name: "main", version: options.version },
    theme: { light: "paper", dark: "vjr" },
    preview: `layouts/${LAYOUT}.svg`,
    floating: [...((layout.floating as unknown[] | undefined) ?? []), sync],
  };
}

export function generateWith(recipes: Recipe[], options: GenerateOptions): Generated {
  const main: LayoutNode = JSON.parse(readFileSync(options.skeleton ?? join(options.repo, "recipes/skeleton.json"), "utf8"));
  const sources: Record<string, ModSource> = {};
  for (const source of [...recipes.flatMap((recipe) => recipe.mods), SYNC]) sources[source.name] ??= source;
  const copies: Record<string, Copy> = Object.fromEntries(Object.values(sources).map((source) => [source.name, readCopy(source, options)]));
  const replacements: Record<string, string> = {};
  const keys: Record<string, string | KeyCommand | ModCommand> = {};
  const modKeys: Record<string, Record<string, string>> = {};
  applyRecipes(recipes, { copies, layout: main, replacements, keys, modKeys, repo: options.repo, bun: options.bun, editor: options.editor });
  for (const copy of Object.values(copies)) {
    installKit(copy.name, options, copy.files);
    if (copy.files["kit.js"] !== undefined && !Object.hasOwn(copies, "kit")) throw new RecipeError(`${copy.name} uses the kit, but ${LAYOUT} has no kit`);
  }
  const layout = finishLayout(main, options);
  rewireFiles(copies, PREFIX);
  rewirePalettes(copies, PREFIX);
  rewireLayout(layout, copies, PREFIX);
  return {
    layoutText: `${JSON.stringify(layout, null, 2)}\n`,
    mods: Object.fromEntries(Object.values(copies).map((copy) => [`${PREFIX}${copy.name}`, modFiles(copy, options.version)])),
    replacements: Object.fromEntries(Object.entries(replacements).map(([action, mod]) => [action, `mod.open:${PREFIX}${mod}`])),
    keys: Object.fromEntries(Object.entries(keys).map(([key, action]) => [key, keyAction(action, copies)])),
    modKeys: Object.fromEntries(Object.entries(modKeys).map(([mod, bound]) => [`${PREFIX}${mod}`, modSection(mod, bound, copies)])),
  };
}

export function generate(extras: Recipe[], options: GenerateOptions): Generated {
  return generateWith(recipesWith(extras), options);
}
