import { afterEach, describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { copyRepo, makeHomes, removeTempDirs, repo, run, tempDir } from "./helpers";
import { makeHerdrHome } from "./herdr-home";

afterEach(removeTempDirs);

const OURS = /^(mods\/nuoh-|layouts\/nuoh|keys\.json|programs\.json)/;

function allFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    return entry.isDirectory() ? allFiles(path) : [path];
  });
}

function snapshot(home: string): Record<string, string> {
  return Object.fromEntries(allFiles(home).map((path) => [relative(home, path), readFileSync(path, "utf8")]));
}

function mtimes(home: string): Record<string, number> {
  return Object.fromEntries(allFiles(home).map((path) => [relative(home, path), statSync(path).mtimeMs]));
}

function setup(root = copyRepo(), homes = makeHomes()) {
  const home = homes.herdrApp;
  makeHerdrHome(home);
  const fakeLog = join(homes.base, "fake-herdr-app.log");
  const env = { ...homes.env, PATH: `${join(repo, "tests/fixtures/fake-herdr-app")}:${homes.env.PATH}`, FAKE_HERDR_LOG: fakeLog, NUOH_RELOAD_MS: "0" };
  return {
    root,
    home,
    state: homes.state,
    apply: (args: string[] = [], extra: Record<string, string> = {}) => run(root, "layout.ts", ["apply", ...args], { ...env, ...extra }),
    uninstall: (extra: Record<string, string> = {}) => run(root, "layout.ts", ["uninstall"], { ...env, ...extra }),
    log: () => (existsSync(fakeLog) ? readFileSync(fakeLog, "utf8").trim().split("\n") : []),
    keys: () => JSON.parse(readFileSync(join(home, "keys.json"), "utf8")),
    record: () => JSON.parse(readFileSync(join(homes.state, "layout.json"), "utf8")),
    writeRecord: (record: unknown) => writeFileSync(join(homes.state, "layout.json"), JSON.stringify(record)),
    layout: () => JSON.parse(readFileSync(join(home, "layouts/nuoh.json"), "utf8")),
    syncProps: () => JSON.parse(readFileSync(join(home, "layouts/nuoh.json"), "utf8")).floating.at(-1).content.props,
    modMeta: (name: string) => JSON.parse(readFileSync(join(home, "mods", name, "mod.json"), "utf8")),
    simulateAppFiles() {
      for (const name of readdirSync(join(home, "mods")).filter((entry) => /^nuoh-/.test(entry))) {
        writeFileSync(join(home, "mods", name, "gpui-kit.d.ts"), "declare const kit: unknown;\n");
        writeFileSync(join(home, "mods", name, "jsconfig.json"), "{}\n");
      }
    },
  };
}

describe("apply", () => {
  test("installs the copies, the sync mod, the layout and its preview", () => {
    const { home, apply, layout } = setup();

    const result = apply();

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("applied");
    expect(existsSync(join(home, "mods/nuoh-sync/main.js"))).toBe(true);
    expect(existsSync(join(home, "mods/nuoh-git-graph/LICENSE"))).toBe(true);
    expect(existsSync(join(home, "mods/git-graph"))).toBe(false);

    expect(readdirSync(join(home, "mods")).filter((name) => name.startsWith("nuoh-")).sort()).toEqual([
      "nuoh-agent-actions",
      "nuoh-agent-list",
      "nuoh-canvas",
      "nuoh-changes",
      "nuoh-checks",
      "nuoh-comeback",
      "nuoh-copy-mode",
      "nuoh-files",
      "nuoh-git-graph",
      "nuoh-go-to",
      "nuoh-go-to-file",
      "nuoh-kit",
      "nuoh-markdown",
      "nuoh-menu",
      "nuoh-move-tab",
      "nuoh-navigation",
      "nuoh-new-menu",
      "nuoh-palette",
      "nuoh-pane-header",
      "nuoh-places",
      "nuoh-ports",
      "nuoh-rail",
      "nuoh-spaces-tree",
      "nuoh-sync",
      "nuoh-tabs",
      "nuoh-topbar",
      "nuoh-usage",
      "nuoh-workflow-worker",
      "nuoh-workflows",
      "nuoh-worktree",
    ]);
    expect(readdirSync(join(home, "layouts")).filter((name) => name.startsWith("nuoh")).sort()).toEqual(["nuoh.json", "nuoh.svg"]);
    expect(layout().floating.map((block: { content: { mod: string } }) => block.content.mod)).toEqual(["nuoh-changes", "nuoh-checks", "nuoh-usage", "nuoh-navigation", "nuoh-places", "nuoh-comeback", "nuoh-move-tab", "nuoh-workflow-worker", "nuoh-sync"]);
  });

  test("nuoh's keys take the rail's views in order", () => {
    const { apply, keys } = setup();

    apply();

    expect(keys()["layout:nuoh"]).toEqual({
      "cmd-shift-p": "mod.open:nuoh-palette",
      "cmd-n": "mod.open:nuoh-places",
      "cmd-o": "mod.open:nuoh-go-to-file",
      "cmd-p": "mod.open:nuoh-go-to",
      "cmd-t": "nuoh-places.tab",
      "cmd-shift-o": "mod.open:nuoh-markdown",
      "cmd-shift-m": "mod.open:nuoh-move-tab",
      "cmd-shift-r": "nuoh-changes.review",
      "ctrl-cmd-c": "mod.open:nuoh-copy-mode",
      "ctrl-cmd-left": "nuoh-navigation.back",
      "ctrl-cmd-right": "nuoh-navigation.forward",
      "cmd-shift-j": "nuoh-rail.waiting",
      "ctrl-cmd-1": { command: "layout.select", args: { stack: "views", child: "workspace" } },
      "ctrl-cmd-2": { command: "layout.select", args: { stack: "views", child: "workflows" } },
      "ctrl-cmd-3": { command: "layout.select", args: { stack: "views", child: "canvas" } },
    });
  });

  test("the Workflows canvas takes the keys Herdr binds globally only while it has the keyboard", () => {
    const { apply, keys } = setup();

    apply();

    expect(keys()["mod:nuoh-workflows"]).toEqual({
      "cmd-d": "nuoh-workflows.duplicate",
      "cmd-a": "nuoh-workflows.select-all",
      "cmd-g": "nuoh-workflows.group",
      "cmd-shift-g": "nuoh-workflows.ungroup",
      "cmd-=": "nuoh-workflows.zoom-in",
      "cmd-+": "nuoh-workflows.zoom-in",
      "cmd--": "nuoh-workflows.zoom-out",
    });
    expect(keys().global).toBeDefined();
  });

  test("the Canvas board takes duplicate, select all, paste and the zoom keys while it has the keyboard", () => {
    const { apply, keys } = setup();

    apply();

    expect(keys()["mod:nuoh-canvas"]).toEqual({
      "cmd-d": "nuoh-canvas.duplicate",
      "cmd-a": "nuoh-canvas.select-all",
      "cmd-v": "nuoh-canvas.paste",
      "cmd-=": "nuoh-canvas.zoom-in",
      "cmd-+": "nuoh-canvas.zoom-in",
      "cmd--": "nuoh-canvas.zoom-out",
    });
  });

  test("the Markdown viewer saves with cmd-s while it has the keyboard", () => {
    const { apply, keys } = setup();

    apply();

    expect(keys()["mod:nuoh-markdown"]).toEqual({ "cmd-s": "nuoh-markdown.save" });
  });

  test("apply installs the kit's icons once", () => {
    const { home, apply } = setup();

    apply();

    expect(existsSync(join(home, "mods/nuoh-kit/icons/eye.svg"))).toBe(true);
    expect(existsSync(join(home, "mods/nuoh-kit/kit.js"))).toBe(true);
    expect(existsSync(join(home, "mods/nuoh-markdown/icons"))).toBe(false);
  });

  test("stores absolute paths for the sync mod", () => {
    const { root, apply, syncProps } = setup();

    apply();

    expect(syncProps()).toEqual({ built: "0.1.10", repo: root, bun: process.execPath });
  });

  test("a recipe's key wins over a global key the layout replaces", () => {
    const { home, apply, keys } = setup();
    const table = keys();
    writeFileSync(join(home, "keys.json"), JSON.stringify({ ...table, global: { ...table.global, "cmd-shift-m": "app.palette" } }));

    apply();

    expect(keys()["layout:nuoh"]["cmd-shift-m"]).toBe("mod.open:nuoh-move-tab");
    expect(keys()["layout:nuoh"]["cmd-shift-p"]).toBe("mod.open:nuoh-palette");
  });

  test("keeps the rest of keys.json", () => {
    const { apply, keys } = setup();
    const before = keys();

    apply();

    expect(keys().global).toEqual(before.global);
    expect(keys().terminal).toEqual(before.terminal);
  });

  test("creates only our sections on a home without keys.json", () => {
    const { home, apply, keys } = setup();
    rmSync(join(home, "keys.json"));

    expect(apply().code).toBe(0);

    expect(Object.keys(keys())).toEqual(["layout:nuoh", "mod:nuoh-markdown", "mod:nuoh-workflows", "mod:nuoh-canvas"]);
  });

  test("never touches shipped files or layout state", () => {
    const { home, apply } = setup();
    mkdirSync(join(home, "layouts/.state"));
    writeFileSync(join(home, "layouts/.state/main.json"), "{}\n");
    const shipped = (files: Record<string, string>) => Object.fromEntries(Object.entries(files).filter(([path]) => !OURS.test(path)));
    const before = shipped(snapshot(home));

    apply();

    expect(shipped(snapshot(home))).toEqual(before);
  });

  test("uses the version passed by the sync mod", () => {
    const { apply, syncProps } = setup();

    apply(["--herdr-version", "9.9.9"]);

    expect(syncProps().built).toBe("9.9.9");
  });

  test("reads the version from the installed app otherwise", () => {
    const { apply, syncProps } = setup();

    apply([], { FAKE_HERDR_VERSION: "1.2.3" });

    expect(syncProps().built).toBe("1.2.3");
  });

  test("checks every mod it installs", () => {
    const { apply, log } = setup();

    apply();

    expect(log().filter((line) => line.startsWith("check "))).toHaveLength(30);
  });

  test("checks the mods side by side", () => {
    const { apply, log } = setup();
    apply([], { FAKE_HERDR_CHECK_SLEEP: "0.1" });

    const lines = log();
    expect(lines.filter((line) => line.startsWith("check "))).toHaveLength(30);
    const firstDone = lines.findIndex((line) => line.startsWith("checked "));
    expect(lines.slice(0, firstDone).filter((line) => line.startsWith("check ")).length).toBeGreaterThan(1);
  });

  test("records what it created", () => {
    const { apply, record } = setup();

    apply();

    expect(record().version).toBe("0.1.10");
    expect(record().mods).toHaveLength(30);
    expect(record().files.sort()).toEqual(["layouts/nuoh.json", "layouts/nuoh.svg"]);
    expect(record().sections).toEqual(["layout:nuoh", "mod:nuoh-markdown", "mod:nuoh-workflows", "mod:nuoh-canvas"]);
  });

  test("names the workflow runner in programs.json and keeps the person's entries", () => {
    const { home, apply, record } = setup();
    const theirs = { programs: { lazygit: { name: "Git", tile: "#f05032" } }, shells: ["xonsh"] };
    writeFileSync(join(home, "programs.json"), `${JSON.stringify(theirs, null, 2)}\n`);

    expect(apply().code).toBe(0);

    const programs = JSON.parse(readFileSync(join(home, "programs.json"), "utf8"));
    expect(programs.shells).toEqual(["xonsh"]);
    expect(programs.programs.lazygit).toEqual(theirs.programs.lazygit);
    expect(programs.programs.workflow).toEqual({ name: "Workflow", icon: "mods/nuoh-kit/icons/route.svg", tint: true });
    expect(record().programs).toEqual({ workflow: programs.programs.workflow });
  });

  test("makes programs.json when the home has none", () => {
    const { home, apply } = setup();
    rmSync(join(home, "programs.json"), { force: true });

    apply();

    expect(Object.keys(JSON.parse(readFileSync(join(home, "programs.json"), "utf8")).programs)).toEqual(["workflow"]);
  });

  test("leaves a workflow entry the person wrote or changed", () => {
    const { home, apply, record } = setup();
    writeFileSync(join(home, "programs.json"), JSON.stringify({ programs: { workflow: { name: "Mine" } } }));
    apply();
    expect(JSON.parse(readFileSync(join(home, "programs.json"), "utf8")).programs.workflow).toEqual({ name: "Mine" });
    expect(record().programs).toEqual({});

    rmSync(join(home, "programs.json"));
    apply(["--herdr-version", "0.1.11"]);
    const changed = JSON.parse(readFileSync(join(home, "programs.json"), "utf8"));
    changed.programs.workflow.name = "Flow";
    writeFileSync(join(home, "programs.json"), JSON.stringify(changed));
    apply(["--herdr-version", "0.1.12"]);

    expect(JSON.parse(readFileSync(join(home, "programs.json"), "utf8")).programs.workflow.name).toBe("Flow");
    expect(record().programs).toEqual({});
  });

  test("leaves a programs.json that isn't JSON as it is", () => {
    const { home, apply } = setup();
    writeFileSync(join(home, "programs.json"), "{ oops");

    const result = apply();

    expect(result.code).toBe(0);
    expect(result.stderr).toContain("programs.json");
    expect(readFileSync(join(home, "programs.json"), "utf8")).toBe("{ oops");
  });

  test("a second run with nothing changed writes nothing", () => {
    const { home, apply, log, simulateAppFiles } = setup();
    apply();
    simulateAppFiles();
    const before = mtimes(home);
    const checks = log().filter((line) => line.startsWith("check ")).length;

    const result = apply();

    expect(result.stdout).toContain("unchanged");
    expect(mtimes(home)).toEqual(before);
    expect(log().filter((line) => line.startsWith("check "))).toHaveLength(checks);
  });

  test("a new app version regenerates the copies", () => {
    const { apply, modMeta, syncProps } = setup();
    apply();

    expect(apply(["--herdr-version", "0.1.11"]).stdout).toContain("applied");

    expect(modMeta("nuoh-tabs").cloned_from.version).toBe("0.1.11");
    expect(syncProps().built).toBe("0.1.11");
  });

  test("a change in a shipped mod reaches its copy", () => {
    const { home, apply } = setup();
    apply();
    const path = join(home, "mods/tabs/main.js");
    writeFileSync(path, `${readFileSync(path, "utf8")}\nexport const fixed = true;\n`);

    apply();

    expect(readFileSync(join(home, "mods/nuoh-tabs/main.js"), "utf8")).toContain("fixed = true");
  });

  test("replaced copies lose the files the old version had", () => {
    const { home, apply, simulateAppFiles } = setup();
    apply();
    simulateAppFiles();
    writeFileSync(join(home, "mods/nuoh-tabs/stale.js"), "export {};\n");

    apply();

    expect(existsSync(join(home, "mods/nuoh-tabs/stale.js"))).toBe(false);
  });

  test("a mod no recipe generates anymore disappears on the next run", () => {
    const { home, apply, record, writeRecord } = setup();
    apply();
    mkdirSync(join(home, "mods/nuoh-old"));
    writeRecord({ ...record(), mods: [...record().mods, "nuoh-old"] });

    apply();

    expect(existsSync(join(home, "mods/nuoh-old"))).toBe(false);
    expect(record().mods).not.toContain("nuoh-old");
  });

  test("a layout apply no longer builds goes with its files, mods and keys, after the window leaves it", () => {
    const { home, apply, record, writeRecord, keys, log } = setup();
    apply();
    writeFileSync(join(home, "layouts/retired.json"), "{}\n");
    writeFileSync(join(home, "layouts/retired.svg"), "<svg/>\n");
    mkdirSync(join(home, "mods/retired-tabs"));
    writeFileSync(join(home, "keys.json"), JSON.stringify({ ...keys(), "layout:retired": { "cmd-,": "mod.open:retired-settings" } }));
    const old = record();
    writeRecord({ ...old, mods: [...old.mods, "retired-tabs"], files: [...old.files, "layouts/retired.json", "layouts/retired.svg"], sections: [...old.sections, "layout:retired"] });

    expect(apply([], { FAKE_HERDR_WINDOW: "retired" }).stdout).toContain("applied");

    for (const path of ["layouts/retired.json", "layouts/retired.svg", "mods/retired-tabs"]) expect(existsSync(join(home, path))).toBe(false);
    expect(Object.keys(keys())).not.toContain("layout:retired");
    expect(keys()["layout:nuoh"]).toBeDefined();
    expect(record().files.sort()).toEqual(["layouts/nuoh.json", "layouts/nuoh.svg"]);
    expect(record().sections).toEqual(["layout:nuoh", "mod:nuoh-markdown", "mod:nuoh-workflows", "mod:nuoh-canvas"]);
    expect(log()).toContain('do layout.switch {"name":"nuoh"}');
  });

  test("a layout no longer built that the window doesn't show goes without a switch", () => {
    const { home, apply, record, writeRecord, log } = setup();
    apply();
    writeFileSync(join(home, "layouts/retired.json"), "{}\n");
    writeRecord({ ...record(), files: [...record().files, "layouts/retired.json"] });

    expect(apply([], { FAKE_HERDR_WINDOW: "nuoh" }).stdout).toContain("applied");

    expect(existsSync(join(home, "layouts/retired.json"))).toBe(false);
    expect(log().filter((line) => line.startsWith("do "))).toEqual([]);
  });

  test("works when the home and the repo have spaces in their paths", () => {
    const base = join(tempDir(), "with space");
    const root = join(base, "the repo");
    mkdirSync(base);
    cpSync(copyRepo(), root, { recursive: true });
    const homes = makeHomes();
    const home = join(base, "the home");
    mkdirSync(home);
    homes.herdrApp = home;
    homes.env.HERDR_APP_HOME = home;
    const { apply, syncProps } = setup(root, homes);

    expect(apply().code).toBe(0);

    expect(syncProps().repo).toBe(root);
  });

  test("stops when the theme is not installed", () => {
    const { home, apply } = setup();
    rmSync(join(home, "themes/vjr.json"));

    const result = apply();

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("install-theme");
  });
});

describe("failures", () => {
  const ours = (home: string) => Object.fromEntries(Object.entries(snapshot(home)).filter(([path]) => OURS.test(path)));

  test("a recipe that no longer fits changes nothing", () => {
    const { home, apply } = setup();
    apply();
    const before = ours(home);
    writeFileSync(join(home, "frame/palette/main.js"), "changed");

    const result = apply(["--herdr-version", "0.1.11"]);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("recipe palette:");
    expect(ours(home)).toEqual(before);
  });

  test("a failed check changes nothing and names the mod", () => {
    const { home, apply, syncProps } = setup();
    apply();
    const before = ours(home);

    const result = apply(["--herdr-version", "0.1.11"], { FAKE_HERDR_CHECK_FAIL: "nuoh-tabs" });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("nuoh-tabs");
    expect(ours(home)).toEqual(before);
    expect(syncProps().built).toBe("0.1.10");
  });

  test("a check interrupted among the others passes when it runs alone", () => {
    const { apply, log, syncProps } = setup();
    apply();

    const result = apply(["--herdr-version", "0.1.11"], { FAKE_HERDR_CHECK_INTERRUPT: "nuoh-kit", FAKE_HERDR_CHECK_INTERRUPT_ONCE: "1" });

    expect(result.code).toBe(0);
    expect(log().filter((line) => line.startsWith("check ") && line.endsWith("/nuoh-kit"))).toHaveLength(3);
    expect(syncProps().built).toBe("0.1.11");
  });

  test("a check interrupted alone too changes nothing and names the mod", () => {
    const { home, apply, syncProps } = setup();
    apply();
    const before = ours(home);

    const result = apply(["--herdr-version", "0.1.11"], { FAKE_HERDR_CHECK_INTERRUPT: "nuoh-kit" });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("nuoh-kit failed herdr-app check: interrupted");
    expect(ours(home)).toEqual(before);
    expect(syncProps().built).toBe("0.1.10");
  });

  test("new errors after the swap restore the previous copies", () => {
    const { home, apply, modMeta, syncProps } = setup();
    apply();
    const before = ours(home);

    const result = apply(["--herdr-version", "0.1.11"], { FAKE_HERDR_WINDOW: "nuoh", FAKE_HERDR_STATUS_ERROR: "boom" });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("boom");
    expect(modMeta("nuoh-tabs").cloned_from.version).toBe("0.1.10");
    expect(syncProps().built).toBe("0.1.10");
    expect(ours(home)).toEqual(before);
  });

  test("a copy the shown layout still uses goes only after the new layout", () => {
    const { home, apply, record, writeRecord } = setup();
    apply();
    cpSync(join(home, "mods/nuoh-tabs"), join(home, "mods/nuoh-old"), { recursive: true });
    writeRecord({ ...record(), mods: [...record().mods, "nuoh-old"] });
    const shown = join(home, "layouts/nuoh.json");
    writeFileSync(shown, readFileSync(shown, "utf8").replace('"mod": "nuoh-agent-list"', '"mod": "nuoh-old"'));
    writeFileSync(join(home, "mods/nuoh-tabs/main.js"), "export default class Old {}\n");

    const result = apply([], { FAKE_HERDR_WINDOW: "nuoh" });

    expect(result.code).toBe(0);
    expect(existsSync(join(home, "mods/nuoh-old"))).toBe(false);
    expect(record().mods).not.toContain("nuoh-old");
  });

  test("errors that were already there do not block", () => {
    const { apply, syncProps } = setup();

    expect(apply([], { FAKE_HERDR_WINDOW: "nuoh", FAKE_HERDR_STATUS_ERROR_ALWAYS: "old" }).code).toBe(0);

    expect(syncProps().built).toBe("0.1.10");
  });

  test("invalid keys.json stops before any write", () => {
    const { home, apply } = setup();
    writeFileSync(join(home, "keys.json"), "{");

    const result = apply();

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("keys.json");
    expect(existsSync(join(home, "mods/nuoh-sync"))).toBe(false);
  });

  test("a folder that is not ours is never overwritten", () => {
    const { home, apply } = setup();
    mkdirSync(join(home, "mods/nuoh-tabs"));
    writeFileSync(join(home, "mods/nuoh-tabs/mine.js"), "");

    const result = apply();

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("not created by this repo");
    expect(existsSync(join(home, "mods/nuoh-tabs/mine.js"))).toBe(true);
    expect(existsSync(join(home, "mods/nuoh-sync"))).toBe(false);
  });

  test("a layout that is not ours is never overwritten", () => {
    const { home, apply } = setup();
    writeFileSync(join(home, "layouts/nuoh.json"), "mine");

    expect(apply().stderr).toContain("not created by this repo");

    expect(readFileSync(join(home, "layouts/nuoh.json"), "utf8")).toBe("mine");
    expect(existsSync(join(home, "mods/nuoh-sync"))).toBe(false);
  });

  test("files the app wrote into the repo's mods stay out of the install", () => {
    const { root, home, apply } = setup();
    writeFileSync(join(root, "mods/sync/gpui-kit.d.ts"), "declare const kit: unknown;\n");
    writeFileSync(join(root, "mods/sync/jsconfig.json"), "{}\n");

    apply();

    expect(readdirSync(join(home, "mods/nuoh-sync")).sort()).toEqual(["main.js", "mod.json"]);
  });

  test("a status it cannot read does not block the update", () => {
    const { apply, syncProps } = setup();

    const result = apply([], { FAKE_HERDR_WINDOW: "nuoh", FAKE_HERDR_STATUS_TEXT: "not json" });

    expect(result.code).toBe(0);
    expect(result.stderr).toContain("status");
    expect(syncProps().built).toBe("0.1.10");
  });

  test("a status with unexpected errors does not block the update", () => {
    const { apply } = setup();

    expect(apply([], { FAKE_HERDR_WINDOW: "nuoh", FAKE_HERDR_STATUS_TEXT: '{"errors":"none"}' }).code).toBe(0);
  });

  test(
    "a status that hangs does not hold the update",
    () => {
      const { apply } = setup();

      const started = Date.now();
      expect(apply([], { FAKE_HERDR_WINDOW: "nuoh", FAKE_HERDR_STATUS_HANG: "1", NUOH_STATUS_TIMEOUT_MS: "200" }).code).toBe(0);
      expect(Date.now() - started).toBeLessThan(10000);
    },
    { timeout: 12000 },
  );

  test("a run killed after the swap does not refuse its own mods", () => {
    const { home, apply, syncProps } = setup();

    const killed = apply([], { FAKE_HERDR_WINDOW: "nuoh", FAKE_HERDR_STATUS_KILL: "1" });

    expect(killed.code).not.toBe(0);
    expect(existsSync(join(home, "mods/nuoh-sync"))).toBe(true);
    expect(existsSync(join(home, "layouts/nuoh.json"))).toBe(false);

    expect(apply().code).toBe(0);
    expect(syncProps().built).toBe("0.1.10");
  });

  test("a copy moved aside by a killed run comes back", () => {
    const { home, state, apply, modMeta } = setup();
    apply();
    mkdirSync(join(state, "previous-999"));
    renameSync(join(home, "mods/nuoh-tabs"), join(state, "previous-999/nuoh-tabs"));

    expect(apply(["--herdr-version", "0.1.11"], { FAKE_HERDR_CHECK_FAIL: "nuoh-tabs" }).code).toBe(1);

    expect(modMeta("nuoh-tabs").cloned_from.version).toBe("0.1.10");
    expect(existsSync(join(state, "previous-999"))).toBe(false);
  });

  test("a failed first install leaves no mods and no record", () => {
    const { home, state, apply } = setup();

    expect(apply([], { FAKE_HERDR_WINDOW: "nuoh", FAKE_HERDR_STATUS_ERROR: "boom" }).code).toBe(1);

    expect(readdirSync(join(home, "mods")).filter((name) => name.startsWith("nuoh-"))).toEqual([]);
    expect(existsSync(join(state, "layout.json"))).toBe(false);
  });

  test("a rollback keeps the record it found", () => {
    const { apply, record } = setup();
    apply();
    const before = record();

    apply(["--herdr-version", "0.1.11"], { FAKE_HERDR_WINDOW: "nuoh", FAKE_HERDR_STATUS_ERROR: "boom" });

    expect(record()).toEqual(before);
  });

  test("the log records how long each run took", () => {
    const { state, apply } = setup();

    apply();

    expect(readFileSync(join(state, "layout.log"), "utf8")).toMatch(/applied \d+ms/);
  });

  test("a running apply makes the second one exit quietly", () => {
    const { home, state, apply } = setup();
    mkdirSync(state, { recursive: true });
    writeFileSync(join(state, "layout.lock"), String(process.pid));

    const result = apply();

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("busy");
    expect(existsSync(join(home, "mods/nuoh-sync"))).toBe(false);
    expect(existsSync(join(state, "layout.lock"))).toBe(true);
  });

  test("a lock left by a dead process does not block", () => {
    const { home, state, apply } = setup();
    mkdirSync(state, { recursive: true });
    writeFileSync(join(state, "layout.lock"), "999999");

    expect(apply().code).toBe(0);

    expect(existsSync(join(home, "mods/nuoh-sync"))).toBe(true);
    expect(existsSync(join(state, "layout.lock"))).toBe(false);
  });

  test("the lock goes away after a failure", () => {
    const { state, apply } = setup();

    apply([], { FAKE_HERDR_CHECK_FAIL: "nuoh-sync" });

    expect(existsSync(join(state, "layout.lock"))).toBe(false);
  });

  test("leftovers from a killed run are removed", () => {
    const { state, apply } = setup();
    mkdirSync(join(state, "build-999"), { recursive: true });
    mkdirSync(join(state, "previous-999"), { recursive: true });

    apply();

    expect(readdirSync(state).filter((name) => /^(build|previous)-/.test(name))).toEqual([]);
  });

  test("failures are logged", () => {
    const { state, apply } = setup();

    apply([], { FAKE_HERDR_CHECK_FAIL: "nuoh-sync" });

    expect(readFileSync(join(state, "layout.log"), "utf8")).toContain("failed");
  });
});

describe("uninstall", () => {
  test("removes everything recorded and keeps the rest", () => {
    const { home, state, apply, uninstall, keys } = setup();
    const global = keys().global;
    apply();

    expect(uninstall().code).toBe(0);

    expect(readdirSync(join(home, "mods")).filter((name) => name.startsWith("nuoh-"))).toEqual([]);
    for (const file of ["nuoh.json", "nuoh.svg"]) expect(existsSync(join(home, "layouts", file))).toBe(false);
    expect(keys()["layout:nuoh"]).toBeUndefined();
    expect(keys()["mod:nuoh-workflows"]).toBeUndefined();
    expect(keys().global).toEqual(global);
    expect(existsSync(join(home, "themes/vjr.json"))).toBe(true);
    expect(existsSync(join(home, "mods/tabs/main.js"))).toBe(true);
    expect(existsSync(join(state, "layout.json"))).toBe(false);
    expect(existsSync(join(home, "programs.json"))).toBe(false);
  });

  test("takes out of programs.json only the entry it added, as it added it", () => {
    const { home, apply, uninstall } = setup();
    writeFileSync(join(home, "programs.json"), JSON.stringify({ programs: { lazygit: { name: "Git" } } }));
    apply();

    uninstall();

    expect(JSON.parse(readFileSync(join(home, "programs.json"), "utf8"))).toEqual({ programs: { lazygit: { name: "Git" } } });
  });

  test("leaves our layout first when the window shows it", () => {
    const { apply, uninstall, log } = setup();
    apply();

    uninstall({ FAKE_HERDR_WINDOW: "nuoh" });

    expect(log()).toContain('do layout.switch {"name":"main"}');
  });

  test("stays on another layout when the window shows one", () => {
    const { apply, uninstall, log } = setup();
    apply();

    uninstall({ FAKE_HERDR_WINDOW: "terminals" });

    expect(log().filter((line) => line.startsWith("do "))).toEqual([]);
  });

  test("does nothing without a record", () => {
    const { home, uninstall } = setup();
    const before = snapshot(home);

    expect(uninstall().code).toBe(0);

    expect(snapshot(home)).toEqual(before);
  });
});
