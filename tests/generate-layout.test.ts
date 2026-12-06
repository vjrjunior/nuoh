import { afterEach, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Copy, exact, kitImport, pattern, type Recipe, RecipeError, span } from "../recipes/recipe";
import { generateWith } from "../scripts/generate-layout";
import { modsIn, removeTempDirs, repo as realRepo, tempDir } from "./helpers";
import { makeHerdrHome } from "./herdr-home";

afterEach(removeTempDirs);

const recipe: Recipe = {
  name: "sample",
  mods: [
    { name: "tabs", from: "mods" },
    { name: "menu", from: "mods" },
    { name: "new-menu", from: "mods" },
    { name: "picker", from: "mods" },
    { name: "pane", from: "mods" },
    { name: "workspace-chrome", from: "mods" },
    { name: "palette", from: "frame" },
    { name: "git-graph", from: "repo" },
  ],
  apply(context) {
    context.replacements["app.palette"] = "palette";
  },
};

const withKit: Recipe = { name: "kit", mods: [{ name: "kit", from: "repo" }], apply() {} };
const userRecipe: Recipe = { name: "user", mods: [{ name: "user", from: "repo" }], apply() {} };

const broken: Recipe = {
  name: "broken",
  mods: [{ name: "tabs", from: "mods" }],
  apply(context) {
    exact(context.copies.tabs as Copy, "missing", "x");
  },
};

function setup(overrides: Record<string, string> = {}) {
  const home = tempDir();
  const repo = tempDir();
  makeHerdrHome(home, overrides);
  mkdirSync(join(repo, "recipes"), { recursive: true });
  copyFileSync(join(realRepo, "recipes/skeleton.json"), join(repo, "recipes/skeleton.json"));
  mkdirSync(join(repo, "mods/git-graph"), { recursive: true });
  writeFileSync(join(repo, "mods/git-graph/main.js"), "export default class Graph {}\n");
  writeFileSync(join(repo, "mods/git-graph/graph.js"), "export const graph = 1;\n");
  writeFileSync(join(repo, "mods/git-graph/mod.json"), '{ "place": "none" }\n');
  mkdirSync(join(repo, "mods/sync"), { recursive: true });
  writeFileSync(join(repo, "mods/sync/main.js"), "export default class Sync {}\n");
  writeFileSync(join(repo, "mods/sync/mod.json"), '{ "place": "none" }\n');
  const kitImport = 'import { KIT } from "../../kit/kit.js";\n';
  mkdirSync(join(repo, "kit/icons"), { recursive: true });
  writeFileSync(join(repo, "kit/kit.js"), 'export const KIT = { name: "kit" };\n');
  writeFileSync(join(repo, "kit/icons/eye.svg"), '<svg xmlns="http://www.w3.org/2000/svg"></svg>\n');
  for (const name of ["kit", "user"]) {
    mkdirSync(join(repo, "mods", name), { recursive: true });
    writeFileSync(join(repo, "mods", name, "main.js"), `${kitImport}export default class Mod {}\n`);
    writeFileSync(join(repo, "mods", name, "mod.json"), '{ "place": "none" }\n');
  }
  const generate = (recipes: Recipe[] = [recipe]) => generateWith(recipes, { home, version: "0.1.10", repo, bun: "/bin/bun" });
  return { home, repo, generate };
}

const sample = (): Copy => ({ name: "sample", files: { "main.js": "alpha beta alpha" }, meta: {} });

describe("copies", () => {
  test("copies only the mod's code and mod.json", () => {
    const generated = setup().generate();
    expect(Object.keys(generated.mods["nuoh-tabs"] ?? {}).sort()).toEqual(["main.js", "mod.json"]);
  });

  test("reads frame screens from the frame folder", () => {
    const generated = setup().generate();
    expect(generated.mods["nuoh-palette"]?.["main.js"]).toContain("Type a command");
  });

  test("reads repo sources from the repo's mods folder", () => {
    const generated = setup().generate();
    expect(generated.mods["nuoh-git-graph"]?.["graph.js"]).toBeDefined();
  });

  test("a repo mod's own icons are installed with it, and only its SVGs", () => {
    const { repo, generate } = setup();
    mkdirSync(join(repo, "mods/git-graph/icons"), { recursive: true });
    writeFileSync(join(repo, "mods/git-graph/icons/lane.svg"), '<svg xmlns="http://www.w3.org/2000/svg"></svg>\n');
    writeFileSync(join(repo, "mods/git-graph/icons/LICENSE-lanes"), "MIT\n");
    const files = generate().mods["nuoh-git-graph"] ?? {};
    expect(files["icons/lane.svg"]).toContain("<svg");
    expect(Object.keys(files).filter((name) => name.startsWith("icons/"))).toEqual(["icons/lane.svg"]);
  });

  test("a repo mod's license goes with it", () => {
    const { repo, generate } = setup();
    writeFileSync(join(repo, "mods/git-graph/LICENSE"), "MIT\n");
    expect(generate().mods["nuoh-git-graph"]?.LICENSE).toBe("MIT\n");
    expect(generate().mods["nuoh-tabs"]?.LICENSE).toBeUndefined();
  });

  test("records where each copy came from", () => {
    const generated = setup().generate();
    expect(JSON.parse(generated.mods["nuoh-tabs"]?.["mod.json"] ?? "{}").cloned_from).toEqual({ name: "tabs", version: "0.1.10" });
  });

  test("names the mod when a source is missing", () => {
    const { home, generate } = setup();
    rmSync(join(home, "mods/tabs"), { recursive: true });
    expect(() => generate()).toThrow(/tabs/);
  });
});

describe("the kit", () => {
  const modsOf = (...recipes: Recipe[]) => setup().generate(recipes).mods;

  test("a repo mod that imports the kit gets its own copy of it", () => {
    const mods = modsOf(withKit, userRecipe);
    expect(mods["nuoh-user"]?.["main.js"]).toContain('from "./kit.js"');
    expect(mods["nuoh-user"]?.["main.js"]).not.toContain("../../kit/kit.js");
    expect(mods["nuoh-user"]?.["kit.js"]).toContain('{ name: "nuoh-kit" }');
  });

  test("the kit mod carries the icons", () => {
    expect(modsOf(withKit, userRecipe)["nuoh-kit"]?.["icons/eye.svg"]).toContain("<svg");
  });

  test("a mod without the kit import gets no kit", () => {
    expect(modsOf(withKit, userRecipe, recipe)["nuoh-git-graph"]?.["kit.js"]).toBeUndefined();
  });

  test("a mod that uses the kit in a layout without the kit refuses", () => {
    expect(() => setup().generate([userRecipe])).toThrow("user uses the kit, but nuoh has no kit");
  });

  test("a single-quoted kit import is rewritten too", () => {
    const { repo, generate } = setup();
    writeFileSync(join(repo, "mods/user/main.js"), "import { KIT } from '../../kit/kit.js';\nexport default class Mod {}\n");
    const mods = generate([withKit, userRecipe]).mods;
    expect(mods["nuoh-user"]?.["main.js"]).toContain("from './kit.js'");
    expect(mods["nuoh-user"]?.["main.js"]).not.toContain("kit/kit.js");
    expect(mods["nuoh-user"]?.["kit.js"]).toContain("nuoh-kit");
  });

  test("a mod that imports another kit module gets it and the kit modules it imports, and the others don't", () => {
    const { repo, generate } = setup();
    writeFileSync(join(repo, "kit/table.js"), "export default {};\n");
    writeFileSync(join(repo, "kit/types.js"), 'import TABLE from "./table.js";\nimport { KIT } from "./kit.js";\nexport const typeIcon = () => KIT.name;\n');
    writeFileSync(join(repo, "mods/user/main.js"), 'import { typeIcon } from "../../kit/types.js";\nexport default class Mod {}\n');
    const mods = generate([withKit, userRecipe]).mods;
    expect(Object.keys(mods["nuoh-user"] ?? {}).sort()).toEqual(["kit.js", "main.js", "mod.json", "table.js", "types.js"]);
    expect(mods["nuoh-user"]?.["main.js"]).toContain('from "./types.js"');
    expect(mods["nuoh-user"]?.["kit.js"]).toContain('{ name: "nuoh-kit" }');
    expect(mods["nuoh-kit"]?.["types.js"]).toBeUndefined();
  });

  test("a kit module the kit doesn't have, or one a mod also names, refuses", () => {
    const { repo, generate } = setup();
    writeFileSync(join(repo, "mods/user/main.js"), 'import { x } from "../../kit/nothing.js";\nexport default class Mod {}\n');
    expect(() => generate([withKit, userRecipe])).toThrow("user: kit/nothing.js not found");
    writeFileSync(join(repo, "mods/user/main.js"), 'import { KIT } from "../../kit/kit.js";\nexport default class Mod {}\n');
    writeFileSync(join(repo, "mods/user/kit.js"), "export const own = 1;\n");
    expect(() => generate([withKit, userRecipe])).toThrow("user/kit.js has the name of a module in kit/");
  });

  test("the kit mod carries the type icons beside its own", () => {
    const { repo, generate } = setup();
    mkdirSync(join(repo, "kit/file-icons"), { recursive: true });
    writeFileSync(join(repo, "kit/file-icons/typescript.svg"), '<svg id="ts"/>\n');
    writeFileSync(join(repo, "kit/file-icons/LICENSE-x"), "MIT\n");
    const kit = generate([withKit, userRecipe]).mods["nuoh-kit"] ?? {};
    expect(Object.keys(kit).filter((name) => name.endsWith(".svg")).sort()).toEqual(["file-icons/typescript.svg", "icons/eye.svg"]);
  });

  test("a kit import by another path refuses", () => {
    const { repo, generate } = setup();
    writeFileSync(join(repo, "mods/user/main.js"), 'import { KIT } from "../kit/kit.js";\nexport default class Mod {}\n');
    expect(() => generate([withKit, userRecipe])).toThrow('import the kit as "../../kit/kit.js"');
  });

  const GPUI = 'import { View } from "gpui-kit";';
  const patchTabs = (line: string): Recipe => ({
    name: "tabs-patch",
    mods: [
      { name: "tabs", from: "mods" },
      { name: "palette", from: "frame" },
    ],
    apply({ copies }) {
      exact(copies.tabs as Copy, GPUI, `${GPUI}\n${line}`);
    },
  });

  test("a copy of Herdr's mods that a recipe patches to import the kit gets its own copy of it", () => {
    const { repo, generate } = setup();
    writeFileSync(join(repo, "kit/table.js"), "export default {};\n");
    writeFileSync(join(repo, "kit/types.js"), 'import TABLE from "./table.js";\nimport { KIT } from "./kit.js";\nexport const typeIcon = () => KIT.name;\n');
    const mods = generate([withKit, patchTabs('import { KIT } from "../../kit/kit.js";\nimport { typeIcon } from "../../kit/types.js";')]).mods;
    const tabs = mods["nuoh-tabs"] ?? {};
    expect(tabs["main.js"]).toContain(`${GPUI}\nimport { KIT } from "./kit.js";\nimport { typeIcon } from "./types.js";`);
    expect(tabs["main.js"]).not.toContain("../../kit/");
    expect(tabs["kit.js"]).toContain('{ name: "nuoh-kit" }');
    expect(Object.keys(tabs).sort()).toEqual(["kit.js", "main.js", "mod.json", "table.js", "types.js"]);
    expect(mods["nuoh-kit"]?.["icons/eye.svg"]).toContain("<svg");
  });

  test("a copy of Herdr's mods without a kit import comes out as the recipes left it", () => {
    const { home, generate } = setup();
    const mods = generate([withKit, patchTabs("const patched = 1;")]).mods;
    const tabs = readFileSync(join(home, "mods/tabs/main.js"), "utf8").replace(GPUI, `${GPUI}\nconst patched = 1;`);
    expect(mods["nuoh-tabs"]?.["main.js"]).toBe(tabs);
    expect(Object.keys(mods["nuoh-tabs"] ?? {}).sort()).toEqual(["main.js", "mod.json"]);
    expect(mods["nuoh-palette"]?.["main.js"]).toBe(readFileSync(join(home, "frame/palette/main.js"), "utf8"));
    expect(Object.keys(mods["nuoh-palette"] ?? {}).sort()).toEqual(["main.js", "mod.json"]);
  });

  test("a repo mod that a recipe patches to import the kit gets its own copy of it", () => {
    const { generate } = setup();
    const patchGraph: Recipe = {
      name: "graph-patch",
      mods: [{ name: "git-graph", from: "repo" }],
      apply({ copies }) {
        exact(copies["git-graph"] as Copy, "export default class Graph {}", 'import { KIT } from "../../kit/kit.js";\nexport default class Graph {}');
      },
    };
    const graph = generate([withKit, patchGraph]).mods["nuoh-git-graph"] ?? {};
    expect(graph["main.js"]).toContain('import { KIT } from "./kit.js";');
    expect(graph["kit.js"]).toContain('{ name: "nuoh-kit" }');
  });

  test("a repo mod that has the kit and gets another kit module from a recipe keeps one copy of each", () => {
    const { repo, generate } = setup();
    writeFileSync(join(repo, "kit/table.js"), "export default {};\n");
    writeFileSync(join(repo, "kit/types.js"), 'import TABLE from "./table.js";\nimport { KIT } from "./kit.js";\nexport const typeIcon = () => KIT.name;\n');
    const patchUser: Recipe = {
      name: "user-patch",
      mods: [{ name: "user", from: "repo" }],
      apply({ copies }) {
        exact(copies.user as Copy, "export default class Mod {}", 'import { typeIcon } from "../../kit/types.js";\nexport default class Mod {}');
      },
    };
    const user = generate([withKit, userRecipe, patchUser]).mods["nuoh-user"] ?? {};
    expect(Object.keys(user).sort()).toEqual(["kit.js", "main.js", "mod.json", "table.js", "types.js"]);
    expect(user["main.js"]).toContain('import { typeIcon } from "./types.js";');
  });

  test("a copy of Herdr's mods that imports the kit refuses as a repo mod does", () => {
    const { generate } = setup();
    expect(() => generate([patchTabs('import { KIT } from "../../kit/kit.js";')])).toThrow("tabs uses the kit, but nuoh has no kit");
    expect(() => generate([withKit, patchTabs('import { KIT } from "../kit/kit.js";')])).toThrow('tabs/main.js: import the kit as "../../kit/kit.js"');
    expect(() => generate([withKit, patchTabs('import { x } from "../../kit/nothing.js";')])).toThrow("tabs: kit/nothing.js not found");
  });
});

describe("exact and pattern", () => {
  test("exact replaces the expected occurrences", () => {
    const copy = sample();
    exact(copy, "alpha", "gamma", 2);
    expect(copy.files["main.js"]).toBe("gamma beta gamma");
  });

  test("exact keeps dollar signs in the replacement", () => {
    const copy = sample();
    exact(copy, "beta", "$&", 1);
    expect(copy.files["main.js"]).toBe("alpha $& alpha");
  });

  test("exact throws when the count differs", () => {
    expect(() => exact(sample(), "missing", "x")).toThrow(RecipeError);
  });

  test("pattern returns how many matches it replaced", () => {
    const copy = sample();
    expect(pattern([copy], /alpha/g, "x")).toBe(2);
    expect(copy.files["main.js"]).toBe("x beta x");
  });

  test("pattern throws below the minimum", () => {
    expect(() => pattern([sample()], /missing/g, "x", 1)).toThrow(RecipeError);
  });

  test("pattern without a minimum accepts no matches", () => {
    expect(pattern([sample()], /missing/g, "x")).toBe(0);
  });
});

describe("kitImport", () => {
  const herdrTabs = (): Copy => ({ name: "tabs", files: { "main.js": 'import { View, div } from "gpui-kit";\nimport { h_flex } from "gpui-base";\nconst a = 1;\n' }, meta: {} });

  test("puts the kit's import right after the copy's gpui-kit import", () => {
    const copy = herdrTabs();
    kitImport(copy, ["segment"]);
    expect(copy.files["main.js"]).toBe('import { View, div } from "gpui-kit";\nimport { segment } from "../../kit/kit.js";\nimport { h_flex } from "gpui-base";\nconst a = 1;\n');
  });

  test("merges new names into the import a recipe before it wrote, so no name comes twice", () => {
    const copy = herdrTabs();
    kitImport(copy, ["segment", "statusDot"]);
    kitImport(copy, ["segment"]);
    kitImport(copy, ["icon", "statusDot", "icon"]);
    const text = copy.files["main.js"] ?? "";
    expect(text).toContain('import { View, div } from "gpui-kit";\nimport { segment, statusDot, icon } from "../../kit/kit.js";\nimport { h_flex }');
    expect(text.split("kit/kit.js").length - 1).toBe(1);
  });

  test("reads a kit import written over several lines", () => {
    const copy: Copy = { name: "tabs", files: { "main.js": 'import { View } from "gpui-kit";\nimport {\n  segment,\n  icon,\n} from "../../kit/kit.js";\n' }, meta: {} };
    kitImport(copy, ["icon", "chip"]);
    expect(copy.files["main.js"]).toBe('import { View } from "gpui-kit";\nimport { segment, icon, chip } from "../../kit/kit.js";\n');
  });

  test("patches the file it is given, main.js by default", () => {
    const copy: Copy = { name: "menu", files: { "main.js": "const a = 1;\n", "list.js": 'import { div } from "gpui-kit";\n' }, meta: {} };
    kitImport(copy, ["menuItem"], "list.js");
    expect(copy.files["list.js"]).toBe('import { div } from "gpui-kit";\nimport { menuItem } from "../../kit/kit.js";\n');
    expect(copy.files["main.js"]).toBe("const a = 1;\n");
  });

  test("a copy without one gpui-kit import, or with two kit imports, fails the recipe", () => {
    const none: Copy = { name: "tabs", files: { "main.js": 'import { View } from "gpui";\n' }, meta: {} };
    expect(() => kitImport(none, ["segment"])).toThrow(new RecipeError('tabs/main.js: expected 1 import from "gpui-kit", found 0'));
    const two: Copy = { name: "tabs", files: { "main.js": 'import { View } from "gpui-kit";\nimport { div } from "gpui-kit";\n' }, meta: {} };
    expect(() => kitImport(two, ["segment"])).toThrow(RecipeError);
    const kits: Copy = { name: "tabs", files: { "main.js": 'import { a } from "../../kit/kit.js";\nimport { b } from "../../kit/kit.js";\n' }, meta: {} };
    expect(() => kitImport(kits, ["segment"])).toThrow("expected at most 1 import from the kit, found 2");
    expect(() => kitImport(herdrTabs(), ["segment"], "other.js")).toThrow("tabs: no other.js");
  });
});

describe("span", () => {
  test("replaces from the first anchor through the first end after it", () => {
    const copy: Copy = { name: "sample", files: { "main.js": "a.on_click(); start .x().on_click(go).y()" }, meta: {} };
    span(copy, "start", ".on_click(", "new(");
    expect(copy.files["main.js"]).toBe("a.on_click(); new(go).y()");
  });

  test("keeps dollar signs in the replacement", () => {
    const copy: Copy = { name: "sample", files: { "main.js": "start middle end" }, meta: {} };
    span(copy, "start", "end", "$&");
    expect(copy.files["main.js"]).toBe("$&");
  });

  test("fails unless the start is there once and the end follows it", () => {
    expect(() => span({ name: "sample", files: { "main.js": "start start end" }, meta: {} }, "start", "end", "x")).toThrow('sample: expected 1 of "start", found 2');
    expect(() => span(sample(), "missing", "beta", "x")).toThrow(RecipeError);
    expect(() => span({ name: "sample", files: { "main.js": "end start" }, meta: {} }, "start", "end", "x")).toThrow('sample: expected "end" after "start"');
  });
});

describe("references", () => {
  test("rewires mod and name references to the copies", () => {
    const generated = setup().generate();
    expect(generated.mods["nuoh-tabs"]?.["main.js"]).toContain('mod: "nuoh-menu"');
    expect(generated.mods["nuoh-workspace-chrome"]?.["main.js"]).toContain('{ name: "nuoh-picker" }');
  });

  test("keeps references to mods without a copy", () => {
    const generated = setup().generate();
    expect(generated.mods["nuoh-palette"]?.["main.js"]).toContain('mod: "prompt"');
    expect(generated.mods["nuoh-workspace-chrome"]?.["main.js"]).toContain('{ name: "machine-add" }');
  });

  test("ignores names inherited from Object", () => {
    const { generate } = setup({ "mods/tabs/main.js": 'run({ name: "constructor" })' });
    expect(generate().mods["nuoh-tabs"]?.["main.js"]).toContain('{ name: "constructor" }');
  });

  test("fails on a reference written in another quote style", () => {
    const { generate } = setup({ "mods/tabs/main.js": "openOverlay({ mod: 'menu' })" });
    expect(() => generate()).toThrow(/menu/);
  });

  test("names the recipe in a failure", () => {
    expect(() => setup().generate([broken])).toThrow(/recipe broken:/);
  });

  test("translates replacements to the copy names", () => {
    expect(setup().generate().replacements).toEqual({ "app.palette": "mod.open:nuoh-palette" });
  });

  test("translates recipe keys to the copy names", () => {
    const withKey: Recipe = {
      name: "key",
      mods: [{ name: "picker", from: "mods" }],
      apply(context) {
        context.keys["cmd-shift-m"] = "picker";
      },
    };
    expect(setup().generate().keys).toEqual({});
    expect(setup().generate([withKey]).keys).toEqual({ "cmd-shift-m": "mod.open:nuoh-picker" });
  });

  test("a recipe's command key goes through as it is", () => {
    const select = { command: "layout.select", args: { stack: "views", child: "picker" } };
    const withCommand: Recipe = {
      name: "command-key",
      mods: [{ name: "picker", from: "mods" }],
      apply(context) {
        context.keys["ctrl-cmd-1"] = select;
      },
    };
    expect(setup().generate([withCommand]).keys).toEqual({ "ctrl-cmd-1": select });
  });
});

describe("mod commands", () => {
  test("a recipe's key that runs a mod's command names its copy", () => {
    const withCommand: Recipe = {
      name: "mod-key",
      mods: [{ name: "picker", from: "mods" }],
      apply(context) {
        context.keys["cmd-shift-j"] = { mod: "picker", command: "next" };
      },
    };
    expect(setup().generate([withCommand]).keys).toEqual({ "cmd-shift-j": "nuoh-picker.next" });
  });

  test("a key that runs a command of a mod with no copy fails the build", () => {
    const withCommand: Recipe = {
      name: "mod-key",
      mods: [],
      apply(context) {
        context.keys["cmd-shift-j"] = { mod: "rail", command: "waiting" };
      },
    };
    expect(() => setup().generate([withCommand])).toThrow("a key runs rail.waiting, and rail has no copy");
  });

  test("a copy's palette names its own commands by the copy, and leaves app commands", () => {
    const { repo, generate } = setup();
    writeFileSync(
      join(repo, "mods/git-graph/mod.json"),
      JSON.stringify({ place: "none", palette: [{ title: "Refresh", command: "git-graph.refresh" }, { title: "Files", command: "mod.open", args: { name: "files" } }] }),
    );
    const palette = JSON.parse(generate().mods["nuoh-git-graph"]?.["mod.json"] ?? "{}").palette;
    expect(palette).toEqual([
      { title: "Refresh", command: "nuoh-git-graph.refresh" },
      { title: "Files", command: "mod.open", args: { name: "files" } },
    ]);
  });
});

describe("layout", () => {
  test("adds the theme, preview, source version and sync block to the layout", () => {
    const { repo, generate } = setup();
    const layout = JSON.parse(generate().layoutText);
    expect(layout.theme).toEqual({ light: "paper", dark: "vjr" });
    expect(layout.preview).toBe("layouts/nuoh.svg");
    expect(layout.cloned_from).toEqual({ name: "main", version: "0.1.10" });
    expect(layout.floating).toEqual([
      {
        id: "sync",
        content: { mod: "nuoh-sync", props: { built: "0.1.10", repo, bun: "/bin/bun" } },
        edge: "right",
        align: "end",
      },
    ]);
  });

  test("points the layout at the copies, including the pane header", () => {
    const mods = modsIn(JSON.parse(setup().generate().layoutText));
    expect(mods).toContain("nuoh-tabs");
    expect(mods).toContain("nuoh-pane");
    expect(mods).not.toContain("tabs");
  });

  test("keeps shipped mods that have no copy", () => {
    expect(modsIn(JSON.parse(setup().generate().layoutText))).toContain("files");
  });

  test("rewires a terminal menu set by a recipe", () => {
    const withMenu: Recipe = {
      name: "terminal-menu",
      mods: [{ name: "menu", from: "mods" }],
      apply(context) {
        context.layout.terminal_menu = "menu";
      },
    };
    expect(JSON.parse(setup().generate([withMenu]).layoutText).terminal_menu).toBe("nuoh-menu");
  });

  test("rewires the link handlers set by a recipe, leaving shipped ones", () => {
    const withLinks: Recipe = {
      name: "links",
      mods: [{ name: "picker", from: "mods" }],
      apply(context) {
        context.layout.link_handlers = ["picker", "browser"];
      },
    };
    expect(JSON.parse(setup().generate([withLinks]).layoutText).link_handlers).toEqual(["nuoh-picker", "browser"]);
  });

  test("leaves the installed main layout untouched", () => {
    const { home, generate } = setup();
    const before = readFileSync(join(home, "layouts/main.json"), "utf8");
    generate();
    expect(readFileSync(join(home, "layouts/main.json"), "utf8")).toBe(before);
  });

  test("a source read twice by two recipes is copied once", () => {
    const other: Recipe = { name: "other", mods: [{ name: "tabs", from: "mods" }], apply() {} };
    const generated = setup().generate([recipe, other]);
    expect(Object.keys(generated.mods).filter((name) => name === "nuoh-tabs")).toHaveLength(1);
  });
});

describe("shared modules", () => {
  function withLib(main: string) {
    const made = setup();
    mkdirSync(join(made.repo, "lib"), { recursive: true });
    writeFileSync(join(made.repo, "lib/paths.js"), 'export const base = "base";\n');
    writeFileSync(join(made.repo, "lib/claude.js"), 'import { base } from "./paths.js";\nexport const claude = base;\n');
    writeFileSync(join(made.repo, "mods/user/main.js"), `import { KIT } from "../../kit/kit.js";\n${main}export default class Mod {}\n`);
    return made;
  }

  test("a mod that imports from lib gets a copy of the module and of what it imports", () => {
    const { generate } = withLib('import { claude } from "../../lib/claude.js";\nexport { base } from "../../lib/paths.js";\n');
    const user = generate([withKit, userRecipe]).mods["nuoh-user"];
    expect(user?.["main.js"]).toContain('import { claude } from "./claude.js"');
    expect(user?.["main.js"]).toContain('export { base } from "./paths.js"');
    expect(user?.["main.js"]).not.toContain("../../lib/");
    expect(user?.["claude.js"]).toContain("export const claude");
    expect(user?.["paths.js"]).toContain("export const base");
  });

  test("a module in a folder of lib is installed as folder-name, with its siblings", () => {
    const { repo, generate } = withLib('import { draw } from "../../lib/board/draw.js";\n');
    mkdirSync(join(repo, "lib/board"), { recursive: true });
    writeFileSync(join(repo, "lib/board/draw.js"), 'import { size } from "./size.js";\nexport const draw = size;\n');
    writeFileSync(join(repo, "lib/board/size.js"), "export const size = 1;\n");
    const user = generate([withKit, userRecipe]).mods["nuoh-user"];
    expect(user?.["main.js"]).toContain('import { draw } from "./board-draw.js"');
    expect(user?.["board-draw.js"]).toContain('import { size } from "./board-size.js"');
    expect(user?.["board-size.js"]).toContain("export const size = 1");
  });

  test("a mod that imports nothing from lib gets none of it", () => {
    const { generate } = withLib("");
    expect(Object.keys(generate([withKit, userRecipe]).mods["nuoh-user"] ?? {}).sort()).toEqual(["kit.js", "main.js", "mod.json"]);
  });

  function withExtra(main: string) {
    const made = withLib("");
    const extra = tempDir();
    mkdirSync(join(extra, "mods/work"), { recursive: true });
    mkdirSync(join(extra, "lib"), { recursive: true });
    writeFileSync(join(extra, "mods/work/main.js"), `${main}export default class Work {}\n`);
    writeFileSync(join(extra, "mods/work/mod.json"), '{ "place": "none" }\n');
    writeFileSync(join(extra, "lib/paths.js"), 'export const base = "extra";\n');
    writeFileSync(join(extra, "lib/tasks.js"), 'import { claude } from "./claude.js";\nexport const tasks = claude;\n');
    const work: Recipe = { name: "work", mods: [{ name: "work", from: "repo", root: extra }], apply() {} };
    return { ...made, extra, work };
  }

  test("an extra's mod takes a lib module from the extra before the layout's", () => {
    const { generate, work } = withExtra('import { tasks } from "../../lib/tasks.js";\nimport { base } from "../../lib/paths.js";\n');
    const mod = generate([work]).mods["nuoh-work"];
    expect(mod?.["tasks.js"]).toContain("export const tasks");
    expect(mod?.["paths.js"]).toContain('"extra"');
    expect(mod?.["claude.js"]).toContain("export const claude");
  });

  test("the layout's own mods never see an extra's lib", () => {
    const { repo, generate, work } = withExtra('import { base } from "../../lib/paths.js";\n');
    writeFileSync(join(repo, "mods/user/main.js"), 'import { KIT } from "../../kit/kit.js";\nimport { base } from "../../lib/paths.js";\nexport default class Mod {}\n');
    const { mods } = generate([withKit, userRecipe, work]);
    expect(mods["nuoh-user"]?.["paths.js"]).toContain('"base"');
    expect(mods["nuoh-work"]?.["paths.js"]).toContain('"extra"');
  });

  test("a lib module found nowhere names where it looked", () => {
    const { generate, work, extra } = withExtra('import { gone } from "../../lib/gone.js";\n');
    expect(() => generate([work])).toThrow(`work: lib/gone.js not found in ${join(extra, "lib")}`);
  });

  test("a mod with a file named like a lib module refuses", () => {
    const { repo, generate } = withLib('import { claude } from "../../lib/claude.js";\n');
    writeFileSync(join(repo, "mods/user/paths.js"), "export const mine = 1;\n");
    expect(() => generate([withKit, userRecipe])).toThrow("user/paths.js has the name of a module in lib/");
  });
});
