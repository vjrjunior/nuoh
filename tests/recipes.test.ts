import { afterEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { findNode } from "../lib/layout-tree.js";
import { addView, addWorker, railViews } from "../recipes/rail";
import { type Copy, exact, kitImport, type LayoutNode, type Recipe } from "../recipes/recipe";
import { type Generated, generate as generateLayout } from "../scripts/generate-layout";
import { editFile, modsIn, removeTempDirs, repo, tempDir } from "./helpers";
import { makeHerdrHome } from "./herdr-home";

afterEach(removeTempDirs);

function generateIn(home: string, extras: Recipe[] = [], skeleton?: string) {
  return generateLayout(extras, { home, version: "0.1.10", repo, bun: "/bin/bun", skeleton });
}

function generateOn(edit: (text: string) => string): Generated {
  const home = tempDir();
  makeHerdrHome(home);
  const skeleton = join(tempDir(), "skeleton.json");
  writeFileSync(skeleton, edit(readFileSync(join(repo, "recipes/skeleton.json"), "utf8")));
  return generateIn(home, [], skeleton);
}

const renamed = (id: string) => (text: string) => text.replace(`"id": "${id}"`, `"id": "${id}-renamed"`);

let plain: Generated | undefined;

function generate(overrides: Record<string, string> = {}): Generated {
  if (Object.keys(overrides).length === 0 && plain) return plain;
  const home = tempDir();
  makeHerdrHome(home, overrides);
  const generated = generateIn(home);
  if (Object.keys(overrides).length === 0) plain = generated;
  return generated;
}

const meta = (generated: Generated, mod: string) => JSON.parse(generated.mods[`nuoh-${mod}`]?.["mod.json"] ?? "{}");

const graphChild = (generated: Generated) => findNode(JSON.parse(generated.layoutText), "panel-body")?.children.find((child: { id: string }) => child.id === "graph");

describe("the rail's helpers", () => {
  const railed = (): LayoutNode => ({
    id: "root",
    type: "row",
    children: [
      { id: "rail", type: "block", content: { mod: "rail", props: { views: [{ id: "workspace", label: "Workspace", icon: "terminal" }] } } },
      { id: "views", type: "stack", active: "workspace", children: [{ id: "workspace", type: "row" }] },
    ],
  });
  const stack = (layout: LayoutNode) => (findNode(layout, "views")?.children ?? []).map((child: LayoutNode) => child.id);

  test("addView puts a bar and a body in the stack and a tile on the rail, in the same place", () => {
    const layout = railed();
    addView(layout, { id: "notes", label: "Notes", icon: "file-text", props: { repo: "/r" } });
    addView(layout, { id: "home", label: "Home", icon: "brain" }, "first");
    addView(layout, { id: "flows", label: "Flows", icon: "route", mod: "workflows" }, { after: "workspace" });
    expect(stack(layout)).toEqual(["home", "workspace", "flows", "notes"]);
    expect(railViews(layout).map((view) => view.id)).toEqual(["home", "workspace", "flows", "notes"]);
    expect(findNode(layout, "notes")).toEqual({
      id: "notes",
      type: "column",
      gap: 8,
      resizable: false,
      children: [
        { id: "notes-bar", type: "block", size: { px: 46 }, window_drag: true, content: { mod: "notes", props: { role: "bar", repo: "/r" } } },
        { id: "notes-body", type: "block", content: { mod: "notes", props: { role: "body", repo: "/r" } } },
      ],
    });
    expect(findNode(layout, "flows-body")?.content).toEqual({ mod: "workflows", props: { role: "body" } });
  });

  test("addView after a view the stack doesn't have fails the recipe", () => {
    expect(() => addView(railed(), { id: "x", label: "X", icon: "x" }, { after: "gone" })).toThrow("x goes after gone, which is not there");
  });

  test("addWorker floats a block at the bottom left, after the ones there", () => {
    const layout = railed();
    addWorker(layout, "a", { mod: "a" });
    addWorker(layout, "b", { mod: "b", props: { role: "watch" } });
    expect(layout.floating).toEqual([
      { id: "a", content: { mod: "a" }, edge: "left", align: "end" },
      { id: "b", content: { mod: "b", props: { role: "watch" } }, edge: "left", align: "end" },
    ]);
  });
});

describe("palette", () => {
  test("the palette shows keys from its own layout section", () => {
    expect(generate().mods["nuoh-palette"]?.["main.js"]).toContain('if (section !== "global" && section !== "layout:nuoh") continue;');
  });

  test("the copied palette opens where the original does", () => {
    expect(JSON.parse(generate().mods["nuoh-palette"]?.["mod.json"] ?? "{}").overlay).toEqual({
      kind: "popup",
      at: "top",
      offset: 60,
      width: 620,
      height: 410,
    });
  });

  test("the palette key opens the copy", () => {
    expect(generate().replacements["app.palette"]).toBe("mod.open:nuoh-palette");
  });

  test("names Check for updates and Restart Herdr, before Quit Herdr", () => {
    expect(generate().mods["nuoh-palette"]?.["main.js"]).toContain(
      '["app.check_updates", {}, "App", "Check for updates", "update version release"],\n  ["app.restart", {}, "App", "Restart Herdr", "reload relaunch restart"],\n  ["app.quit", {}, "App", "Quit Herdr", "exit"],',
    );
  });

  test("a palette that changed fails the recipe", () => {
    expect(() => generate({ "frame/palette/main.js": "changed" })).toThrow(/recipe palette:/);
    const home = tempDir();
    makeHerdrHome(home);
    const text = readFileSync(join(home, "frame/palette/main.js"), "utf8").replace('"Quit Herdr"', '"Quit"');
    expect(() => generate({ "frame/palette/main.js": text })).toThrow(/recipe palette: palette: expected 1 of .*app\.quit/);
  });
});

describe("git-graph-panel", () => {
  test("shows a Graph button with the kit's git-graph icon, which the kit carries", () => {
    const tabs = "nuoh-tabs";
    const generated = generate();
    expect(generated.mods[tabs]?.["main.js"]).toContain('panelButton("graph", "Graph", "git-graph")');
    expect(generated.mods["nuoh-kit"]?.["icons/git-graph.svg"]).toContain("<svg");
    expect(generated.mods[tabs]?.["main.js"]).toContain('[...(shared("workspace.panels") ?? ["files", "changes"]), "graph"]');
  });

  test("the Graph draws its icons from its own copy, which carries the license", () => {
    const graph = generate().mods["nuoh-git-graph"] ?? {};
    expect(graph["menu.js"]).toContain("`mods/nuoh-git-graph/icons/${name}.svg`");
    expect(graph["icons/graph.svg"]).toContain("<svg");
    expect(graph.LICENSE).toBe(readFileSync(join(repo, "mods/git-graph/LICENSE"), "utf8"));
  });

  test("the Graph re-reads its folder on its timer only while its block shows", () => {
    const graph = generate().mods["nuoh-git-graph"]?.["graph.js"] ?? "";
    expect(graph).toContain('cx.timer.every(15000, (cx) => { if (!this.folder && !blockShown(layout(), "graph")) return; if (!this.watching');
    expect(graph).toContain("const blockShown = (node, id) => {");
    expect(readFileSync(join(repo, "mods/git-graph/graph.js"), "utf8")).not.toContain("blockShown");
  });

  test("git-graph never asks GitHub for a new release", () => {
    expect(readFileSync(join(repo, "mods/git-graph/update.js"), "utf8")).toContain("const CHECK = false;");
  });

  test("the Graph button comes right after Changes", () => {
    expect(generate().mods["nuoh-tabs"]?.["main.js"]).toContain(
      'panelButton("changes", "Changes", "git-compare")))\n      .child(panelButton("graph"',
    );
  });

  test("a layout without panel-body fails the recipe", () => {
    expect(() => generateOn(() => '{ "id": "root", "children": [] }')).toThrow(/recipe git-graph-panel:/);
  });

  test("a tab bar that changed fails the recipe", () => {
    expect(() => generate({ "mods/tabs/main.js": "changed" })).toThrow(/recipe git-graph-panel:/);
  });
});

describe("ports", () => {
  const nuohTabs = () => generate().mods["nuoh-tabs"]?.["main.js"] ?? "";

  test("puts the Ports panel in panel-body, after Herdr's panels", () => {
    const body = findNode(JSON.parse(generate().layoutText), "panel-body");
    expect(body?.children.map((child: { id: string }) => child.id)).toEqual(["files", "changes", "graph", "ports"]);
    expect(findNode(body, "ports")).toEqual({ id: "ports", type: "block", content: { mod: "nuoh-ports" } });
  });

  test("its button comes right after Graph, with the kit's listening icon, and the tab bar remembers it per space", () => {
    const tabs = nuohTabs();
    expect(tabs).toContain('panelButton("graph", "Graph", "git-graph"))\n      .child(panelButton("ports", "Ports", "radio"))');
    expect(tabs).toContain('want = [...enabled, "ports"].includes(stored) ? stored : null;');
    expect(tabs.indexOf('panelButton("ports"')).toBeLessThan(tabs.indexOf(")\n      .when(w?.buttons,"));
  });

  test("the panel is nuoh's own copy, with the kit and the libraries it reads", () => {
    const ports = generate().mods["nuoh-ports"] ?? {};
    expect(Object.keys(ports).sort()).toEqual(["agent-title.js", "kit.js", "logic.js", "main.js", "mod.json", "paths.js", "time.js"]);
    expect(ports["main.js"]).toContain('from "./kit.js"');
  });

  test("a tab bar that no longer restores a space's panel fails the recipe", () => {
    const home = tempDir();
    makeHerdrHome(home);
    editFile(join(home, "mods/tabs/main.js"), "enabled.includes(stored)", "stored");
    expect(() => generateIn(home)).toThrow(/recipe ports:/);
  });
});

describe("kit", () => {
  test("installs the kit", () => {
    expect(Object.keys(generate().mods)).toContain("nuoh-kit");
  });
});

describe("nuoh", () => {
  const nuohLayout = () => JSON.parse(generate().layoutText);
  const nuohTabs = () => generate().mods["nuoh-tabs"]?.["main.js"] ?? "";
  const ids = (node: Record<string, any> | null) => (node?.children ?? []).map((child: { id: string }) => child.id);

  test("has its own copies, named nuoh-", () => {
    const generated = generate();
    expect(Object.keys(generated.mods).sort()).toEqual([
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
  });

  test("the window sits on a gradient, its blocks 8 px apart and 8 px from the edges, with no lines between them", () => {
    const root = nuohLayout();
    expect(ids(root)).toEqual(["rail-column", "views"]);
    expect(root.background).toEqual({ gradient: ["#181818", "#0D0D0D"], angle: 180 });
    expect(root.padding).toBe(8);
    expect(root.gap).toBe(8);
    expect(root.resizable).toBe(false);
    expect(root.divider).toBeUndefined();
  });

  test("the rail column keeps a 46 px band for the traffic lights over the rail, a 54 px card", () => {
    const column = findNode(nuohLayout(), "rail-column");
    expect(column).toMatchObject({ type: "column", size: { px: 54 }, resizable: false, gap: 8 });
    expect(ids(column)).toEqual(["lights", "rail"]);
    const [lights, rail] = column?.children ?? [];
    expect(lights).toEqual({ id: "lights", type: "block", size: { px: 46 }, window_drag: true, content: { mod: "nuoh-topbar", props: { role: "lights" } } });
    expect(rail).toEqual({
      id: "rail",
      type: "block",
      background: "surface",
      border: { width: 1, color: "#FFFFFF12" },
      radius: 16,
      shadow: "md",
      content: {
        mod: "nuoh-rail",
        props: {
          views: [
            { id: "workspace", label: "Workspace", icon: "terminal", key: "ctrl-cmd-1" },
            { id: "workflows", label: "Workflows", icon: "route", key: "ctrl-cmd-2" },
            { id: "canvas", label: "Canvas", icon: "shapes", key: "ctrl-cmd-3" },
          ],
        },
      },
    });
  });

  test("the views stack fills the rest and starts on the Workspace", () => {
    const views = findNode(nuohLayout(), "views");
    expect(views?.type).toBe("stack");
    expect(views?.active).toBe("workspace");
    expect(ids(views)).toEqual(["workspace", "workflows", "canvas"]);
  });

  test("the Workflows view comes after the Workspace: a band that drags the window over the view's body", () => {
    const view = findNode(nuohLayout(), "workflows");
    expect(view).toMatchObject({ type: "column", gap: 8, resizable: false });
    const props = (role: string) => ({ mod: "nuoh-workflows", props: { role, repo, bun: "/bin/bun" } });
    expect(view?.children).toEqual([
      { id: "workflows-bar", type: "block", size: { px: 46 }, window_drag: true, content: props("bar") },
      { id: "workflows-body", type: "block", content: props("body") },
    ]);
  });

  test("the Canvas view comes after the Workflows view, with its band and its board", () => {
    const view = findNode(nuohLayout(), "canvas");
    expect(view).toMatchObject({ type: "column", gap: 8, resizable: false });
    expect(view?.children).toEqual([
      { id: "canvas-bar", type: "block", size: { px: 46 }, window_drag: true, content: { mod: "nuoh-canvas", props: { role: "bar" } } },
      { id: "canvas-body", type: "block", content: { mod: "nuoh-canvas", props: { role: "body" } } },
    ]);
  });

  test("the workflow worker floats unseen, with the way to the Workflows view for its notifications", () => {
    const worker = (nuohLayout().floating as { id: string }[]).find((node) => node.id === "workflow-worker");
    expect(worker).toEqual({ id: "workflow-worker", content: { mod: "nuoh-workflow-worker", props: { repo, bun: "/bin/bun", open: { stack: "views", child: "workflows" } } }, edge: "left", align: "end" });
  });

  test("the fields only the root reads stay on the root, with the traffic lights centered in the band", () => {
    const root = nuohLayout();
    expect(root.titlebar).toBe("none");
    expect(root.traffic_lights).toEqual([18, 24]);
    expect(root.terminal_menu).toBe("nuoh-menu");
    expect(root.theme).toEqual({ light: "paper", dark: "vjr" });
    expect(root.preview).toBe("layouts/nuoh.svg");
    expect(root.floating.map((block: { id: string }) => block.id)).toEqual(["changes-worker", "checks-worker", "usage-worker", "navigation-worker", "places", "comeback", "move-tab", "workflow-worker", "sync"]);
  });

  test("the Workspace puts the sidebar and the work 8 px apart, with a line between them only on hover", () => {
    const workspace = findNode(nuohLayout(), "workspace");
    expect(workspace?.type).toBe("row");
    expect(workspace?.gap).toBe(8);
    expect(workspace?.divider).toEqual({ width: 1, color: "#00000000", hover: "accent" });
    expect(ids(workspace)).toEqual(["sidebar", "work"]);
    expect(findNode(workspace, "spaces")?.content.mod).toBe("nuoh-spaces-tree");
    expect(findNode(workspace, "files")?.content.mod).toBe("nuoh-files");
  });

  test("the sidebar opens with the space's title over two cards on the gradient, with no fill behind them", () => {
    const sidebar = findNode(nuohLayout(), "sidebar");
    expect(ids(sidebar)).toEqual(["space-title", "sidebar-lists"]);
    expect(sidebar?.background).toBeUndefined();
    expect(sidebar?.gap).toBe(8);
    expect(findNode(sidebar, "space-title")).toEqual({ id: "space-title", type: "block", size: { px: 46 }, window_drag: true, content: { mod: "nuoh-topbar", props: { role: "title" } } });
    const lists = findNode(sidebar, "sidebar-lists");
    expect(lists?.background).toBeUndefined();
    expect(lists?.gap).toBe(8);
    expect(lists?.divider).toEqual({ width: 1, color: "#00000000", hover: "accent" });
    expect(lists?.resizable).toBeUndefined();
    expect(ids(lists)).toEqual(["spaces", "agents"]);
  });

  test("Spaces and Agents are cards like the rail, with the tree and our own Agents list", () => {
    const lists = findNode(nuohLayout(), "sidebar-lists");
    const card = { background: "surface", border: { width: 1, color: "#FFFFFF12" }, radius: 14, shadow: "md" };
    const share = { size: { weight: 1 }, min: 90 };
    expect(findNode(lists, "spaces")).toEqual({ id: "spaces", type: "block", ...share, ...card, content: { mod: "nuoh-spaces-tree" } });
    expect(findNode(lists, "agents")).toEqual({ id: "agents", type: "block", ...share, ...card, content: { mod: "nuoh-agent-list" } });
    expect(modsIn(nuohLayout())).not.toContain("agents");
  });

  test("the Agents list opens its sort menu as its own popup, and reaches the kit and the space colors", () => {
    const list = generate().mods["nuoh-agent-list"] ?? {};
    expect(list["main.js"]).toContain('openOverlay({ mod: "nuoh-agent-list", kind: "popup"');
    expect(list["main.js"]).toContain('from "./kit.js"');
    expect(list["kit.js"]).toContain('{ name: "nuoh-kit" }');
    expect(Object.keys(list).sort()).toEqual(["agent-since.js", "agent-title.js", "claude-stop.js", "kit.js", "layout-tree.js", "logic.js", "main.js", "mod.json", "space-colors.js", "time.js", "urgency.js", "usage.js"]);
  });

  test("a window without the sidebar's lists fails the cards recipe", () => {
    for (const id of ["spaces", "agents"]) {
      expect(() => generateOn(renamed(id))).toThrow(/layout node (spaces|agents) not found/);
    }
  });

  test("the work column opens with the tabs and the machine pill, and its body has no padding", () => {
    const work = findNode(nuohLayout(), "work");
    expect(work?.gap).toBe(8);
    expect(ids(work)).toEqual(["work-top", "work-body"]);
    const top = findNode(work, "work-top");
    expect(top).toMatchObject({ type: "row", size: { px: 46 }, resizable: false, window_drag: true });
    expect(ids(top)).toEqual(["navigation", "tabs", "machine"]);
    expect(findNode(top, "navigation")).toEqual({ id: "navigation", type: "block", size: { px: 58 }, window_drag: true, content: { mod: "nuoh-navigation", props: { role: "buttons" } } });
    expect(findNode(top, "tabs")).toEqual({ id: "tabs", type: "block", window_drag: true, content: { mod: "nuoh-tabs" } });
    expect(findNode(top, "machine")).toEqual({ id: "machine", type: "block", size: { px: 160 }, window_drag: true, content: { mod: "nuoh-topbar", props: { role: "machine" } } });
    expect(findNode(work, "work-body")?.padding).toBeUndefined();
    expect(findNode(work, "work-body")?.gap).toBe(8);
  });

  test("the Herdr block, the sidebar's footer and the status bar are gone, and so are their mods", () => {
    const root = nuohLayout();
    for (const id of ["brand", "sidebar-footer", "status"]) expect(findNode(root, id)).toBeNull();
    expect(modsIn(root)).not.toContain("nuoh-workspace-chrome");
    expect(modsIn(root)).not.toContain("nuoh-workspace-status");
  });

  test("panes are square surface cards cut to 13 px corners on the canvas, with a peach line only while split, and a veil on the others", () => {
    const main = findNode(nuohLayout(), "main");
    const pane = main?.content.pane;
    expect(main?.background).toBe("canvas");
    expect(pane.corners).toEqual({ radii: [13, 13, 13, 13], outside: "canvas" });
    expect(pane.radius).toBeUndefined();
    expect(pane.shadow).toBeUndefined();
    expect(pane.border).toEqual({ width: 1, color: "#FFFFFF12" });
    expect(pane.focus).toEqual({ width: 1, color: "#FFC799B3" });
    expect(pane.focus_lone).toBe(false);
    expect(pane.lone).toBe(true);
    expect(pane.background).toBe("surface");
    expect(pane.veil).toBe(0.4);
  });

  test("the active tab takes the color a program paints, when it shows only that pane or it is zoomed", () => {
    const tabs = generate().mods["nuoh-tabs"]?.["main.js"] ?? "";
    expect(tabs).toContain("function inkOn(background, t)");
    expect(tabs).toContain("function isLight(hex)");
    expect(tabs).toContain("const programColor = (onTab.find(p => p.zoomed) ?? (onTab.length === 1 ? onTab[0] : null))?.program_background ?? null;");
    expect(tabs).toContain(".border(1).when(c.active, el => el.border_color(t.border).bg(programColor ?? t.raised))");
    expect(tabs).toContain(".text_color(c.active ? programInk?.foreground ?? t.foreground : t.muted)\n        .when(!(c.active && programColor), el => el.hover(s => s.bg(t.hover)))");
    expect(tabs).toContain('.id(`close-${c.id}`).tooltip("Close tab").text_color(programInk?.dim ?? t.dim)');
  });

  test("each pane opens with our own 42 px header, painted in a program's color, which carries the kit, the title cleaner and the ink", () => {
    const generated = generate();
    const pane = findNode(JSON.parse(generated.layoutText), "main")?.content.pane;
    expect(pane.header).toEqual({ content: { mod: "nuoh-pane-header" }, height: 42, position: "top", reveal: "always", program_background: true });
    const header = generated.mods["nuoh-pane-header"] ?? {};
    expect(Object.keys(header).sort()).toEqual(["agent-title.js", "ink.js", "kit.js", "logic.js", "main.js", "mod.json", "paths.js"]);
    expect(header["logic.js"]).toContain('from "./agent-title.js"');
    expect(header["kit.js"]).toContain('{ name: "nuoh-kit" }');
    expect(JSON.parse(header["mod.json"] ?? "{}").place).toBe("none");
  });

  test("the panels and any block an extra puts beside the panes are cards that hold the panel inside their line", () => {
    const panelExtra = {
      name: "side-panel",
      mods: [],
      apply({ layout }: { layout: Record<string, any> }) {
        findNode(layout, "work-body")?.children.push({ id: "side", type: "block", hidden: true, size: { px: 380 }, content: { mod: "files" } });
      },
    };
    const home = tempDir();
    makeHerdrHome(home);
    const layout = JSON.parse(generateIn(home, [panelExtra]).layoutText);
    const card = { background: "surface", border: { width: 1, color: "#FFFFFF12" }, radius: 14, shadow: "md", padding: 1 };
    expect(findNode(layout, "panel")).toMatchObject({ type: "column", hidden: true, ...card });
    expect(findNode(layout, "side")).toMatchObject({ type: "block", hidden: true, size: { px: 380 }, ...card });
    expect(findNode(layout, "main")?.background).toBe("canvas");
    expect(findNode(layout, "main")?.padding).toBeUndefined();
  });

  test("the Graph is nuoh's own copy, drawn as a pane: header, filter bar and a flush body", () => {
    const generated = generate();
    expect(graphChild(generated)).toEqual({ id: "graph", type: "block", content: { mod: "nuoh-git-graph" } });
    const graph = generated.mods["nuoh-git-graph"]?.["graph.js"] ?? "";
    expect(graph).toContain('v_flex().id("git-graph").size_full().min_h(0).rounded(BODY_RADIUS).overflow_hidden().bg(t.background)\n');
    expect(graph).not.toContain("paneFrame(layout())?.radius");
    expect(graph).toContain("return h_flex().h(PANE_HEADER).flex_none().min_w(0).pl(10).pr(6).gap(8).items_center().bg(t.surface).rounded_t(BODY_RADIUS)");
    expect(graph).toContain('paneTile(kitIcon("git-graph", { size: 14, color: t.muted }), t)');
    expect(graph).toContain('child(ws ? "Manygit" : "Graph")');
    expect(graph).not.toContain('bg(t.accent + "26")');
    expect(graph).toContain("panePlace(this.root, ready ? where : null, home())");
    expect(graph).toContain('iconButton("graph-close", { icon: "x", tooltip: "Close", stop: true, onClick: () => run("layout.hide", { id: "panel" }) }, t)');
    expect(graph).toContain("return h_flex().flex_none().min_w(0).pl(10).pr(6).pb(8).gap(8).items_center().bg(t.surface)");
    expect(graph).toContain('.child(segmentGroup("graph-scope", [], t)');
    expect(graph).toContain('import { BODY_RADIUS, PANE_HEADER, iconButton, icon as kitIcon, panePlace, paneTile, segment as kitSegment, segmentGroup } from "./kit.js";');
    expect(graph).toContain('updates, run } from "herdr";');
    expect(generated.mods["nuoh-git-graph"]?.["kit.js"]).toContain("export function paneHeader(");
    expect(graph).toContain('openOverlay({ mod: "nuoh-git-graph", kind: "popup"');
  });

  test("Changes is this repo's own mod, in Herdr's place for it, and opens files in the editor of the local config", () => {
    const generated = generate();
    expect(findNode(JSON.parse(generated.layoutText), "changes")?.content).toEqual({ mod: "nuoh-changes" });
    const files = generated.mods["nuoh-changes"] ?? {};
    expect(files["main.js"]).toContain('from "./kit.js"');
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["diff.js", "diff-view.js", "git.js", "logic.js", "syntax.js", "repo-base.js", "open-file.js"]));
  });

  test("cmd-shift-r and the palette ask the Changes worker for the review", () => {
    const generated = generate();
    expect(JSON.parse(generated.layoutText).floating).toContainEqual({ id: "changes-worker", content: { mod: "nuoh-changes", props: { role: "worker" } }, edge: "left", align: "end" });
    expect(generated.keys["cmd-shift-r"]).toBe("nuoh-changes.review");
    expect(JSON.parse(generated.mods["nuoh-changes"]?.["mod.json"] ?? "{}").palette[0].command).toBe("nuoh-changes.review");
    expect(generated.mods["nuoh-changes"]?.["open.js"]).toContain('CHANGES = { name: "nuoh-changes" }');
  });

  test("the + sits right after the last tab, and the panel buttons sit in a group at the right", () => {
    const tabs = nuohTabs();
    expect(tabs).toContain('h_flex().id("tab-scroll").flex_initial().min_w(0)');
    expect(tabs).toContain(".overflow_x_scroll().track_scroll(this.scroll)");
    expect(tabs).not.toContain('id("tab-scroll").flex_1()');
    expect(tabs).not.toContain("overflow_x_scrollbar");
    const group = '.child(h_flex().id("panel-group").flex_none().gap(2).p(3).items_center().rounded(11).bg(t.surface).border_1().border_color(t.foreground + "12")';
    const order = [
      'h_flex().id("tab-scroll")',
      '.child(button("tab-new", "+"',
      ".child(div().flex_1())",
      group,
      'panelButton("files"',
      'panelButton("changes"',
      'panelButton("graph"',
      ")\n      .when(w?.buttons,",
    ].map((text) => tabs.indexOf(text));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  test("an extra's button between the + and the window buttons lands in the group", () => {
    const toggle = {
      name: "toggle",
      mods: [{ name: "tabs", from: "mods" as const }],
      apply({ copies }: { copies: Record<string, { files: Record<string, string> }> }) {
        const tabs = copies.tabs as { files: Record<string, string> };
        tabs.files["main.js"] = (tabs.files["main.js"] ?? "").replace('.when(enabled.includes("files")', '.child(h_flex().id("toggle"))\n      .when(enabled.includes("files")');
      },
    };
    const home = tempDir();
    makeHerdrHome(home);
    const tabs = generateIn(home, [toggle]).mods["nuoh-tabs"]?.["main.js"] ?? "";
    const group = tabs.indexOf('id("panel-group")');
    expect(group).toBeGreaterThan(0);
    expect(tabs.indexOf('id("toggle")')).toBeGreaterThan(group);
    expect(tabs.indexOf('id("toggle")')).toBeLessThan(tabs.indexOf('panelButton("files"'));
  });

  test("a tab bar that changed fails the cards recipe", () => {
    for (const from of ['.id("tab-scroll").flex_1()', ".overflow_x_scrollbar().track_scroll(this.scroll)", '.child(button("tab-new", "+"', ".when(w?.buttons,"]) {
      const home = tempDir();
      makeHerdrHome(home);
      editFile(join(home, "mods/tabs/main.js"), from, "");
      expect(() => generateIn(home)).toThrow(/recipe nuoh-cards: tabs:/);
    }
  });

  test("ctrl-cmd-1 selects the Workspace", () => {
    expect(generate().keys["ctrl-cmd-1"]).toEqual({ command: "layout.select", args: { stack: "views", child: "workspace" } });
  });

  test("the tab bar draws on the window's gradient, with no room kept for the traffic lights", () => {
    const tabs = nuohTabs();
    expect(tabs).toContain('h_flex().size_full().min_w(0).px(10).gap(3).items_center().id("tab-bar")');
    expect(tabs).not.toContain(".pl(lightsPadding)");
    expect(tabs).not.toContain(".border_b(1)");
  });

  test("a hidden sidebar leaves Show sidebar at the start of the tab bar", () => {
    expect(nuohTabs()).toContain(
      '.when(Boolean(sidebar?.hidden), el => el.child(button("sidebar-show", svg("mods/workspace-chrome/sidebar.svg").size(15), () => run("layout.show", { id: "sidebar" })).tooltip("Show sidebar")))',
    );
  });

  test("tabs are 32 px pills, and only the active one has a fill and a line", () => {
    const tabs = nuohTabs();
    expect(tabs).toContain(".h(32).px(12).gap(8).rounded(9).items_center().flex_none().text_size(13)");
    expect(tabs).toContain(".border(1).when(c.active, el => el.border_color(t.border).bg(programColor ?? t.raised))");
    expect(tabs).not.toContain("t.chrome");
  });

  test("panel buttons are the kit's segment, with the design system's icons, named in a tooltip and beside the icon as Panel names says", () => {
    const generated = generate();
    const tabs = nuohTabs();
    expect(tabs).toContain('import { View } from "gpui-kit";\nimport { segment } from "./kit.js";\n');
    expect(generated.mods["nuoh-tabs"]?.["kit.js"]).toContain('{ name: "nuoh-kit" }');
    expect(tabs).toContain("      return segment(`panel-${id}`, { icon, label: showPanelNames ? label : null, selected: Boolean(on), tooltip: label, onClick: () => {\n");
    expect(tabs).toContain('          else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }\n        } }, t);\n    };');
    expect(tabs).not.toContain("h_flex().id(`panel-${id}`)");
    expect(tabs).not.toContain("svg(icon)");
    expect(tabs).toContain('panelButton("files", "Files", "file-text")');
    expect(tabs).toContain('panelButton("changes", "Changes", "git-compare")');
    for (const name of ["file-text", "git-compare", "git-graph", "radio"]) expect(generated.mods["nuoh-kit"]?.[`icons/${name}.svg`]).toContain("<svg");
    expect(tabs).toContain('settings, setShared, layoutOptions } from "herdr";');
    expect(tabs).toContain('    const panelNames = layoutOptions()?.panel_names, showPanelNames = panelNames === "always" || (panelNames === "room" && this.roomy === true);\n    const item = (c, i) => {');
    expect(tabs).toContain('.id("tab-bar").on_size_change((size, cx) => { const roomy = size.width / (settings().zoom || 1) >= 900;');
  });

  test("a zoomed tab shows the unzoom mark in accent, and + and × say what they do", () => {
    const tabs = nuohTabs();
    expect(tabs).toContain('.child(div().max_w(170).truncate().child(name))\n        .when(Boolean(c.zoomed), el => el.child(svg("mods/pane/unzoom.svg").size(12).flex_none().text_color(t.accent)))');
    expect(tabs).not.toContain("${name} Z");
    expect(tabs).toContain('.id(`close-${c.id}`).tooltip("Close tab")');
    expect(tabs).toContain('width: 250, height: 512 })).tooltip("New tab"))');
  });

  test("the window buttons where the system draws none are vector icons with tooltips", () => {
    const tabs = nuohTabs();
    expect(tabs).toContain('button("minimize", svg("mods/tabs/win-min.svg").size(16), () => run("window.minimize")).tooltip("Minimize"))');
    expect(tabs).toContain('.tooltip(w.maximized ? "Restore" : "Maximize"))');
    expect(tabs).toContain('button("close-window", svg("mods/tabs/win-close.svg").size(16), () => run("window.close")).tooltip("Close"))');
    expect(tabs).not.toContain('"−"');
  });

  test("an extra's button drawn with the kit shares the panel buttons' import of it", () => {
    const toggle: Recipe = {
      name: "toggle",
      mods: [{ name: "tabs", from: "mods" }],
      apply({ copies }) {
        kitImport(copies.tabs as Copy, ["statusDot", "segment"]);
      },
    };
    const home = tempDir();
    makeHerdrHome(home);
    const tabs = generateIn(home, [toggle]).mods["nuoh-tabs"]?.["main.js"] ?? "";
    expect(tabs).toContain('import { View } from "gpui-kit";\nimport { statusDot, segment } from "./kit.js";\n');
    expect(tabs.split('"./kit.js"').length - 1).toBe(1);
  });

  test("a Files or Changes button whose icon changed fails the frame recipe", () => {
    for (const icon of ['"mods/files/file.svg"', '"mods/changes/changes.svg"']) {
      const moved: Recipe = {
        name: "moved",
        mods: [{ name: "tabs", from: "mods" }],
        apply({ copies }) {
          exact(copies.tabs as Copy, icon, '"mods/files/other.svg"');
        },
      };
      const home = tempDir();
      makeHerdrHome(home);
      expect(() => generateIn(home, [moved])).toThrow(`recipe nuoh-frame: tabs: expected 1 of ${JSON.stringify(icon)}, found 0`);
    }
  });

  test("the rail opens nuoh's own palette, and the top bar Herdr's Add machine", () => {
    const generated = generate();
    const rail = generated.mods["nuoh-rail"]?.["main.js"] ?? "";
    expect(rail).toContain('const PALETTE = { name: "nuoh-palette" };');
    expect(generated.mods["nuoh-rail"]?.["kit.js"]).toContain('{ name: "nuoh-kit" }');
    expect(generated.mods["nuoh-topbar"]?.["main.js"]).toContain('const MACHINE_ADD = { name: "machine-add" };');
  });

  test("cmd-shift-j asks the rail for the next agent waiting, which the palette lists", () => {
    const generated = generate();
    expect(generated.keys["cmd-shift-j"]).toBe("nuoh-rail.waiting");
    expect(meta(generated, "rail").palette).toEqual([{ title: "Next agent waiting on you", command: "nuoh-rail.waiting", group: "Agents", words: "blocked done needs you next" }]);
    expect(generated.mods["nuoh-rail"]?.["agent-since.js"]).toContain("export function track");
  });

  test("the top bar carries its own copies of the kit and the space colors", () => {
    const topbar = generate().mods["nuoh-topbar"] ?? {};
    expect(topbar["main.js"]).toContain('from "./kit.js"');
    expect(topbar["main.js"]).toContain('from "./space-colors.js"');
    expect(topbar["space-colors.js"]).toContain("export function paint");
    expect(JSON.parse(topbar["mod.json"] ?? "{}").place).toBe("none");
  });

  test("the kit carries the rail's and the top bar's icons", () => {
    const kit = generate().mods["nuoh-kit"] ?? {};
    for (const name of ["search", "panel-left", "monitor", "server", "git-branch", "chevron-down"]) expect(kit[`icons/${name}.svg`]).toContain("<svg");
  });

  test("a tab bar that changed fails the frame recipe", () => {
    for (const from of [
      ".pl(lightsPadding).gap(3).items_center().bg(t.chrome)",
      ".h(29).px(10).gap(7)",
      ".border_color(c.active ? t.border : t.chrome)",
      'import { View } from "gpui-kit";',
      "h_flex().id(`panel-${id}`)",
      "\n        .on_click(() => {",
      ".child(svg(icon).size(14)).child(label)",
      "export default class Tabs extends View {",
      "    const item = (c, i) => {",
      "\n        .hover(s => s.bg(t.hover))",
      ".id(`close-${c.id}`).text_color(t.dim)",
    ]) {
      const home = tempDir();
      makeHerdrHome(home);
      editFile(join(home, "mods/tabs/main.js"), from, "");
      expect(() => generateIn(home)).toThrow(/recipe nuoh-frame:/);
    }
  });

  test("a window without the blocks the frame moves fails the frame recipe", () => {
    for (const id of ["sidebar-lists", "tabs", "work-body"]) {
      expect(() => generateOn(renamed(id))).toThrow(`recipe nuoh-frame: layout node ${id} not found`);
    }
  });

  test("an extra that adds a view gets the next key, a tile on the rail and runs before the keys are made", () => {
    const board = {
      name: "board-view",
      mods: [],
      apply({ layout }: { layout: Record<string, any> }) {
        findNode(layout, "views")?.children.push({ id: "board", type: "block", content: { mod: "files" } });
        findNode(layout, "rail")?.content.props.views.push({ id: "board", label: "Board", icon: "square-kanban" });
      },
    };
    const home = tempDir();
    makeHerdrHome(home);
    const generated = generateIn(home, [board]);
    const layout = JSON.parse(generated.layoutText);
    expect(findNode(layout, "rail")?.content.props.views.map((view: { id: string; key: string }) => [view.id, view.key])).toEqual([
      ["workspace", "ctrl-cmd-1"],
      ["workflows", "ctrl-cmd-2"],
      ["canvas", "ctrl-cmd-3"],
      ["board", "ctrl-cmd-4"],
    ]);
    expect(generated.keys["ctrl-cmd-4"]).toEqual({ command: "layout.select", args: { stack: "views", child: "board" } });
    expect(findNode(layout, "board")?.content.mod).toBe("nuoh-files");
  });

  test("a rail view the views stack does not have fails the build", () => {
    const stray = {
      name: "stray-view",
      mods: [],
      apply({ layout }: { layout: Record<string, any> }) {
        findNode(layout, "rail")?.content.props.views.push({ id: "missing", label: "Missing", icon: "x" });
      },
    };
    const home = tempDir();
    makeHerdrHome(home);
    expect(() => generateIn(home, [stray])).toThrow("recipe rail-keys: the rail shows missing, which views does not have");
  });

  test("keys bound in a mod's own section need that mod", () => {
    const stray = {
      name: "stray-keys",
      mods: [],
      apply({ modKeys }: { modKeys: Record<string, Record<string, string>> }) {
        modKeys.ghost = { "cmd-d": "duplicate" };
      },
    };
    const home = tempDir();
    makeHerdrHome(home);
    expect(() => generateIn(home, [stray])).toThrow("keys are bound for ghost, and ghost has no copy");
  });
});

describe("spaces-tree", () => {
  test("shows the tree in the spaces block", () => {
    expect(findNode(JSON.parse(generate().layoutText), "spaces")?.content.mod).toBe("nuoh-spaces-tree");
  });

  test("the copy brings its pure logic along", () => {
    expect(generate().mods["nuoh-spaces-tree"]?.["tree.js"]).toContain("export function buildTree");
  });

  test("puts Pin to top or Unpin, Move to folder… and Color… in the space menu, before Close", () => {
    const copy = "nuoh-menu";
    const generated = generate();
    const menu = generated.mods[copy]?.["main.js"] ?? "";
    expect(menu).toContain(
      '        ...(p.folder ? [p.folder.pinned ? ["Unpin", "spaces-unpin", p.folder] : ["Pin to top", "spaces-pin", p.folder], ["Move to folder…", "spaces-folder", p.folder]] : []),\n        ...(p.color ? [["Color…", "spaces-color", p.color]] : []),\n        ["Close", "space.close", { id: tg.id }],',
    );
    expect(menu).toContain(
      '  if (command === "spaces-pin") return "mods/workspace-chrome/pin.svg";\n  if (command === "spaces-unpin") return "mods/workspace-chrome/pin-off.svg";\n  if (command === "spaces-folder") return "mods/workspace-chrome/folder.svg";\n  if (command === "spaces-color") return "mods/workspace-chrome/square.svg";\n  const name = command.endsWith(".close")',
    );
  });

  test("makes Pin to top and Unpin write the pins the tree worked out", () => {
    const generated = generate();
    const menu = generated.mods["nuoh-menu"]?.["main.js"] ?? "";
    expect(menu).toContain('import { run, props, closeOverlay, openOverlay, theme, keys, window, terminals, spaces, panes, exec, setShared, notify } from "herdr";');
    expect(menu).toContain('    closeOverlay(props()?.overlay);\n    if (it[1] === "spaces-pin" || it[1] === "spaces-unpin") return setShared("spaces.pinned", it[2].pins);\n');
  });

  test("the menu opens the layout's own folders popup", () => {
    expect(generate().mods["nuoh-menu"]?.["main.js"]).toContain(
      '    if (it[1] === "spaces-pin" || it[1] === "spaces-unpin") return setShared("spaces.pinned", it[2].pins);\n    if (it[1] === "spaces-folder") return openOverlay({ mod: "nuoh-spaces-tree", kind: "popup", width: 240, height: it[2].height, props: { ...it[2], role: "folders" } });',
    );
  });

  test("the tree opens its own folder popups", () => {
    const round = generate().mods["nuoh-spaces-tree"] ?? {};
    expect(round["actions.js"]).toContain('openOverlay({ mod: "nuoh-spaces-tree", kind: "popup", width: FOLDER_MENU.width');
    expect(round["popups.js"]).toContain('openOverlay({ mod: "nuoh-spaces-tree", kind: "dialog", width: NAME_DIALOG.width');
  });

  test("a menu without the space case fails the recipe", () => {
    const onlyPlaces = [
      '        ["New tab", "tab.new", { space: tg.space }],',
      '        ["New space", "space.new", {}],',
      '        ["Close", "space.close", { id: tg.id }],',
      "    closeOverlay(props()?.overlay);",
      "function menuIcon(command, args) {",
      "function shortcut(name, args) {",
      "",
    ].join("\n");
    expect(() => generate({ "mods/menu/main.js": onlyPlaces })).toThrow(/recipe spaces-tree/);
  });

  test("a menu whose imports changed fails the recipe", () => {
    const home = tempDir();
    makeHerdrHome(home);
    const menu = readFileSync(join(home, "mods/menu/main.js"), "utf8");
    const anchor = 'import { run, props, closeOverlay, openOverlay, theme, keys, window, terminals, spaces, panes, exec } from "herdr";';
    expect(menu).toContain(anchor);
    expect(() => generate({ "mods/menu/main.js": menu.replace(anchor, "") })).toThrow(/recipe spaces-tree:/);
  });
});

describe("nuoh's options", () => {
  const layout = () => JSON.parse(generate().layoutText);
  const ids = (node: Record<string, any>): string[] => [node.id, ...((node.children ?? []) as Record<string, any>[]).flatMap(ids)];

  test("Settings names the layout nuoh", () => {
    expect(layout().title).toBe("nuoh");
  });

  test("Pane gaps offers Off, 4, 8 and 12, 8 by default, today's look", () => {
    const gaps = layout().options.pane_gaps;
    expect(gaps.kind).toBe("choice");
    expect(gaps.default).toBe("8");
    expect(gaps.choices.map((choice: { value: string }) => choice.value)).toEqual(["off", "4", "8", "12"]);
    expect(Object.keys(gaps.set).sort()).toEqual(["12", "4", "off"]);
    expect(gaps.set["4"]).toEqual({ main: { content: { pane: { gap: 4 } } } });
    expect(gaps.set["12"]).toEqual({ main: { content: { pane: { gap: 12 } } } });
  });

  test("Off cuts the sheet instead of the panes and splits them by a 1 px line", () => {
    expect(layout().options.pane_gaps.set.off).toEqual({
      sheet: { corners: { radii: [13, 13, 13, 13], outside: "canvas" } },
      main: { background: "border", content: { pane: { gap: 1, corners: null, border: { width: 1, color: "surface" } } } },
    });
  });

  test("the options come in Settings' order: Pane gaps, Sidebar button, Panel names, Space marks, Helpers, Usage limits", () => {
    const options = layout().options;
    expect(Object.keys(options)).toEqual(["pane_gaps", "sidebar_button", "panel_names", "space_marks", "helpers", "usage_limits"]);
    expect(options.panel_names.default).toBe("icons");
    expect(options.panel_names.choices.map((choice: { value: string }) => choice.value)).toEqual(["icons", "room", "always"]);
    expect(options.panel_names.set).toBeUndefined();
    expect(options.space_marks.default).toBe("letter");
    expect(options.space_marks.choices.map((choice: { value: string }) => choice.value)).toEqual(["color", "letter"]);
    expect(options.helpers.default).toBe("shown");
    expect(options.helpers.choices.map((choice: { value: string }) => choice.value)).toEqual(["shown", "folded"]);
    expect(options.usage_limits.default).toBe("agents");
    expect(options.usage_limits.choices.map((choice: { value: string }) => choice.value)).toEqual(["agents", "rail", "off"]);
  });

  test("the space menu's Color… opens the tree's own color popup", () => {
    expect(generate().mods["nuoh-menu"]?.["main.js"]).toContain(
      'if (it[1] === "spaces-color") return openOverlay({ mod: "nuoh-spaces-tree", kind: "popup", width: 220, height: 92, props: { ...it[2], role: "color" } });',
    );
  });

  test("every node an option sets is in the layout once", () => {
    const tree = layout();
    const all = ids(tree);
    for (const option of Object.values(tree.options) as { set?: Record<string, Record<string, unknown>> }[]) {
      for (const patch of Object.values(option.set ?? {})) {
        for (const id of Object.keys(patch)) expect(all.filter((one) => one === id)).toHaveLength(1);
      }
    }
  });

  test("the main block sits alone in the sheet, which is no card", () => {
    const sheet = findNode(layout(), "sheet");
    expect(sheet?.children.map((child: { id: string }) => child.id)).toEqual(["main"]);
    expect(sheet?.background).toBeUndefined();
    expect(sheet?.radius).toBeUndefined();
  });
});

describe("the skeleton", () => {
  test("builds nuoh from its own tree, whatever Herdr's main layout holds", () => {
    const home = tempDir();
    makeHerdrHome(home);
    expect(readFileSync(join(home, "layouts/main.json"), "utf8")).toContain("sheet-side");
    const layout = generateIn(home).layoutText;
    expect(modsIn(JSON.parse(layout))).toEqual(expect.arrayContaining(["nuoh-spaces-tree", "nuoh-agent-list", "nuoh-tabs", "nuoh-files"]));
    expect(layout).not.toContain("sheet-");
  });
});

describe("places", () => {
  test("floats the worker, opens New space on cmd-n and starts tabs in the space's folder on cmd-t", () => {
    const generated = generate();
    const floating = JSON.parse(generated.layoutText).floating;
    expect(floating.find((block: { id: string }) => block.id === "places")).toEqual({ id: "places", content: { mod: "nuoh-places", props: { role: "worker" } }, edge: "left", align: "end" });
    expect(generated.keys["cmd-n"]).toBe("mod.open:nuoh-places");
    expect(generated.keys["cmd-t"]).toBe("nuoh-places.tab");
    expect(meta(generated, "places").overlay).toEqual({ kind: "popup", at: "top", offset: 40, width: 560, height: 446 });
    expect(generated.mods["nuoh-places"]?.["main.js"]).toContain('const PLACES = { name: "nuoh-places" };');
  });

  test("the menu starts a tab and a space through places, and offers Change directory… before Close", () => {
    const menu = generate().mods["nuoh-menu"]?.["main.js"] ?? "";
    expect(menu).toContain('        ["New tab", "places-tab", {}],');
    expect(menu).toContain('        ["New space", "places-new", {}],');
    expect(menu).toContain('        ["Change directory…", "places-space", { space: tg.id }],\n        ...(p.cleanup ?');
    expect(menu).toContain('    if (it[1] === "places-tab") return run(`${PLACES.name}.tab`);\n    if (it[1] === "places-new") return run("mod.open", PLACES);\n');
    expect(menu).toContain('if (it[1] === "places-space") return openOverlay({ mod: "nuoh-places", kind: "popup", width: 560, height: 446, props: it[2] });');
    expect(menu).toContain('const PLACES = { name: "nuoh-places" };');
    expect(menu).toContain('if (name === "places-tab") return keys().find((b) => b.action === `${PLACES.name}.tab`)?.keys ?? "";');
  });

  test("the tab bar's + starts terminals and agents in the space's folder, and New space opens places", () => {
    const generated = generate();
    const newMenu = generated.mods["nuoh-new-menu"]?.["main.js"] ?? "";
    expect(newMenu).toContain('function placesTab(args) {\n  setShared("places.tab", { ...args, at: Date.now() });\n  run(`${PLACES.name}.tab`);\n}');
    expect(newMenu).toContain("const terminal = () => placesTab({ space: space?.id });");
    expect(newMenu).toContain("const startAgent = agent => placesTab({ space: space?.id, argv: agent.run });");
    expect(newMenu).not.toContain("name: agent.name");
    expect(newMenu).toContain('const newSpace = () => run("mod.open", PLACES);');
    expect(newMenu).not.toContain('run("tab.new"');
    expect(generated.mods["nuoh-tabs"]?.["main.js"]).toContain('openOverlay({ mod: "nuoh-new-menu"');
  });

  test("the palette's New tab and New space go through places", () => {
    const palette = generate().mods["nuoh-palette"]?.["main.js"] ?? "";
    expect(palette).toContain('const PLACES = { name: "nuoh-places" };\n\nconst NAMED = [');
    expect(palette).toContain('      if (e.name === "tab.new") run(`${PLACES.name}.tab`);\n      else if (e.name === "space.new") run("mod.open", PLACES);\n      else run(e.name,');
  });

  test("a menu, a + menu or a palette that changed fails the recipe", () => {
    const home = tempDir();
    makeHerdrHome(home);
    const read = (file: string) => readFileSync(join(home, file), "utf8");
    const menu = read("mods/menu/main.js").replace('        ["New tab", "tab.new", { space: tg.space }],\n', "");
    expect(() => generate({ "mods/menu/main.js": menu })).toThrow(/recipe places: menu/);
    const newMenu = read("mods/new-menu/main.js").replace("run(\"tab.new\", { space: space?.id })", "run(\"tab.new\", {})");
    expect(() => generate({ "mods/new-menu/main.js": newMenu })).toThrow(/recipe places: new-menu/);
    const namedAgents = read("mods/new-menu/main.js").replace("const startAgent = agent => run(\"tab.new\", { space: space?.id,", "const startAgent = agent => run(\"tab.new\", { name: agent.name, space: space?.id,");
    expect(() => generate({ "mods/new-menu/main.js": namedAgents })).toThrow(/recipe places: new-menu/);
    const palette = read("frame/palette/main.js").replace("    const NAMED = [];\n", "");
    expect(() => generate({ "frame/palette/main.js": palette })).toThrow(/recipe places: palette/);
  });
});

describe("checks", () => {
  test("its worker floats unseen", () => {
    expect(JSON.parse(generate().layoutText).floating).toContainEqual({ id: "checks-worker", content: { mod: "nuoh-checks" }, edge: "left", align: "end" });
  });
});

describe("usage", () => {
  test("its worker floats unseen, and the Agents list and the rail open nuoh's own copy", () => {
    const { layoutText, mods } = generate();
    expect(JSON.parse(layoutText).floating).toContainEqual({ id: "usage-worker", content: { mod: "nuoh-usage" }, edge: "left", align: "end" });
    for (const mod of ["nuoh-usage", "nuoh-agent-list", "nuoh-rail"]) expect(mods[mod]?.["main.js"]).toContain('mod: "nuoh-usage"');
  });
});

describe("comeback", () => {
  test("floats the comeback copy", () => {
    const copy = "nuoh-comeback";
    const generated = generate();
    const floating = JSON.parse(generated.layoutText).floating;
    expect(floating).toContainEqual({ id: "comeback", content: { mod: copy }, edge: "left", align: "end" });
    expect(floating.at(-1).id).toBe("sync");
    expect(generated.mods[copy]?.["logic.js"]).toContain("export function planPass");
  });
});

describe("markdown viewer", () => {
  test("installs the viewer without placing it", () => {
    const copy = "nuoh-markdown";
    const generated = generate();
    expect(Object.keys(generated.mods[copy] ?? {}).sort()).toEqual(["file-icon-table.js", "file-icons.js", "icon-rules.js", "kit.js", "link.js", "logic.js", "main.js", "mod.json", "open-markdown.js", "paths.js", "picker.js", "review.js"]);
    expect(modsIn(JSON.parse(generated.layoutText))).not.toContain(copy);
  });

  test("the viewer looks for reviews in its own data folder, the one the review script writes to", () => {
    const generated = generate();
    expect(generated.mods["nuoh-markdown"]?.["open-markdown.js"]).toContain('export const MARKDOWN = { name: "nuoh-markdown" };');
    expect(generated.mods["nuoh-markdown"]?.["main.js"]).toContain("reviewsFolder(root, MARKDOWN.name)");
  });

  test("a Cmd-click on a Markdown path goes to the layout's own viewer", () => {
    const generated = generate();
    expect(JSON.parse(generated.layoutText).link_handlers).toEqual(["nuoh-markdown", "nuoh-go-to-file", "nuoh-canvas"]);
    expect(meta(generated, "markdown").link_handlers).toEqual([{ kind: "file", pattern: "(?i)\\.(md|markdown|mdx)$" }]);
    expect(generated.mods["nuoh-markdown"]?.["link.js"]).toContain('import { openMarkdown } from "./open-markdown.js";');
  });
});

describe("markdown picker", () => {
  test("puts Open Markdown… on a terminal's menu, before Close pane", () => {
    const menu = generate().mods["nuoh-menu"]?.["main.js"] ?? "";
    const item = menu.indexOf('        ...(term ? [["Open Markdown…", "markdown-picker", { terminal: term.address, pane: tg.pane }]] : []),\n');
    expect(item).toBeGreaterThan(0);
    expect(menu.indexOf('        ...(inTab ? [["Close pane", "pane.close", { pane: tg.pane }]] : []),')).toBeGreaterThan(item);
  });

  test("right-clicks a terminal into the layout's own menu", () => {
    expect(JSON.parse(generate().layoutText).terminal_menu).toBe("nuoh-menu");
  });

  test("the item opens the layout's own picker", () => {
    expect(generate().mods["nuoh-menu"]?.["main.js"]).toContain(
      'if (it[1] === "markdown-picker") openOverlay({ mod: "nuoh-markdown", kind: "popup", width: 560, height: 420, props: it[2] });\n    else if (it[1] === "move-tab")',
    );
  });

  test("the item has a file icon and shows the picker's key", () => {
    const menu = generate().mods["nuoh-menu"]?.["main.js"] ?? "";
    expect(menu).toContain('const MARKDOWN_PICKER = { name: "nuoh-markdown" };');
    expect(menu).toMatch(/function menuIcon\(command, args\) \{\n(  if .*\n)*  if \(command === "markdown-picker"\) return "mods\/workspace-chrome\/file-text.svg";/);
    expect(menu).toContain('  if (name === "markdown-picker") return keys().find((b) => b.action === `mod.open:${MARKDOWN_PICKER.name}`)?.keys ?? "";');
  });

  test("cmd-shift-o opens the picker", () => {
    expect(generate().keys["cmd-shift-o"]).toBe("mod.open:nuoh-markdown");
  });

  test("the key opens the picker at the top", () => {
    expect(meta(generate(), "markdown").overlay).toEqual({ kind: "popup", at: "top", offset: 40, width: 560, height: 420 });
    expect(generate().mods["nuoh-markdown"]?.["picker.js"]).not.toContain(".border_1().border_color(t.border)");
  });

  test("opening a file names the layout's own viewer", () => {
    expect(generate().mods["nuoh-markdown"]?.["open-markdown.js"]).toContain('export const MARKDOWN = { name: "nuoh-markdown" };');
  });

  test("a menu without Close pane fails the recipe", () => {
    const withoutPane = [
      'import { run, props, closeOverlay, openOverlay, theme, keys, window, terminals, spaces, panes, exec } from "herdr";',
      '        ["New tab", "tab.new", { space: tg.space }],',
      '        ["New space", "space.new", {}],',
      "function menuIcon(command, args) {",
      "function shortcut(name, args) {",
      '        ["Close", "space.close", { id: tg.id }],',
      "    closeOverlay(props()?.overlay);",
      '  const name = command.endsWith(".close") ? "x" : "terminal";',
      "",
    ].join("\n");
    expect(() => generate({ "mods/menu/main.js": withoutPane })).toThrow(/recipe markdown/);
  });
});

describe("canvas view", () => {
  test("a Cmd-click on a .canvas path, after Markdown's, opens it in the Canvas view", () => {
    const generated = generate();
    expect(meta(generated, "canvas").link_handlers).toEqual([{ kind: "file", pattern: "(?i)\\.canvas$" }]);
    expect(generated.mods["nuoh-canvas"]?.["link.js"]).toContain('import { openCanvas } from "./open-canvas.js";');
    expect(generated.mods["nuoh-canvas"]?.["canvas-camera.js"]).toContain("export const withCamera");
  });
});

describe("go-to-file", () => {
  test("cmd-o and the palette open nuoh's own popup, and it takes Cmd-clicks after Markdown", () => {
    const generated = generate();
    expect(generated.keys["cmd-o"]).toBe("mod.open:nuoh-go-to-file");
    expect(meta(generated, "go-to-file").palette).toEqual([{ title: "Go to file…", command: "mod.open", args: { name: "nuoh-go-to-file" }, group: "Files", words: "open find quick fuzzy recent" }]);
    expect(meta(generated, "go-to-file").overlay).toEqual({ kind: "popup", at: "top", offset: 40, width: 560, height: 420 });
    expect(generated.mods["nuoh-go-to-file"]?.["link.js"]).toContain('from "./open-file.js"');
  });

  test("the configured editor reaches it and Files, and without one neither has any", () => {
    const home = tempDir();
    makeHerdrHome(home);
    const opener = (generated: ReturnType<typeof generate>, mod: string) => generated.mods[mod]?.["open-file.js"] ?? "";
    const zed = generateLayout([], { home, version: "0.1.10", repo, bun: "/bin/bun", editor: { name: "Zed", argv: ["zed"] } });
    for (const mod of ["nuoh-go-to-file", "nuoh-files"]) {
      expect(opener(zed, mod)).toContain('const EDITOR = {"name":"Zed","argv":["zed"]};');
      expect(opener(generate(), mod)).toContain("const EDITOR = null;");
    }
  });
});

describe("equalize", () => {
  const menu = () => generate().mods["nuoh-menu"]?.["main.js"] ?? "";

  test("adds Equalize panes under Zoom, only in a tab with two panes or more", () => {
    expect(menu()).toContain(
      '              ["Zoom", "pane.zoom", { pane: tg.pane }],\n' +
        '              ...(panes().filter((other) => other.tab === panes().find((own) => own.pane === tg.pane)?.tab).length > 1 ? [["Equalize panes", "equalize-panes", { pane: tg.pane }]] : []),',
    );
  });

  test("it runs before the menu closes, since a closed menu's calls are dropped", () => {
    const text = menu();
    expect(text.indexOf('if (it[1] === "equalize-panes")')).toBeGreaterThan(-1);
    expect(text.indexOf('if (it[1] === "equalize-panes")')).toBeLessThan(text.indexOf("    closeOverlay(props()?.overlay);\n"));
    expect(text).toContain("async function equalizePanes(");
    expect(text).toContain('const EQUALIZE_KIT = { name: "nuoh-kit" };');
    expect(text).toMatch(/^import \{ .*\bnotify\b.* \} from "herdr";$/m);
  });

  test("the terminal's menu has room for its 13 rows, an agent waiting included", () => {
    expect(meta(generate(), "menu").overlay).toEqual({ width: 240, height: 440 });
  });

  test("a menu that changed its Zoom fails the recipe", () => {
    const home = tempDir();
    makeHerdrHome(home);
    editFile(join(home, "mods/menu/main.js"), '["Zoom", "pane.zoom"', '["Zoom in", "pane.zoom"');
    expect(() => generateIn(home)).toThrow(/recipe equalize: menu: expected 1 of/);
  });
});

describe("files", () => {
  test("shows our Files in the panel", () => {
    const generated = generate();
    expect(findNode(JSON.parse(generated.layoutText), "files")?.content).toEqual({ mod: "nuoh-files" });
    const names = Object.keys(generated.mods["nuoh-files"] ?? {});
    expect(names.sort()).toEqual(["actions.js", "file-icon-table.js", "file-icons.js", "find-files.js", "icon-rules.js", "kit.js", "logic.js", "main.js", "menu.js", "mod.json", "name.js", "open-canvas.js", "open-file.js", "open-markdown.js", "paths.js"]);
  });

  test("the kit carries the type icons unchanged, once, where Files and Markdown read them", () => {
    const source = join(import.meta.dir, "../kit/file-icons");
    const svgs = readdirSync(source).filter((name) => name.endsWith(".svg"));
    const generated = generate();
    const kit = generated.mods["nuoh-kit"] ?? {};
    const icons = Object.keys(kit).filter((name) => name.startsWith("file-icons/"));
    expect(icons.sort()).toEqual(svgs.map((name) => `file-icons/${name}`).sort());
    for (const name of svgs) expect(kit[`file-icons/${name}`]).toBe(readFileSync(join(source, name), "utf8"));
    for (const [copy, files] of Object.entries(generated.mods)) {
      if (copy !== "nuoh-kit") expect(Object.keys(files).filter((name) => name.endsWith(".svg") && !name.startsWith("icons/"))).toEqual([]);
    }
    expect(generated.mods["nuoh-files"]?.["main.js"]).toContain('from "./file-icons.js"');
    expect(generated.mods["nuoh-files"]?.["kit.js"]).toContain('export const KIT = { name: "nuoh-kit" };');
  });

  test("a mod that doesn't draw type icons gets no table", () => {
    expect(generate().mods["nuoh-agent-list"]?.["file-icon-table.js"]).toBeUndefined();
  });

  test("no copy of Herdr's Files is made", () => {
    const generated = generate();
    expect(generated.mods["nuoh-files"]?.["main.js"]).toContain("export default class Files extends View");
    expect(generated.mods["nuoh-files"]?.["main.js"]).not.toContain("div().rounded(10)");
  });

  test("the row menu is the panel's own popup", () => {
    expect(generate().mods["nuoh-files"]?.["main.js"]).toContain('openOverlay({ mod: "nuoh-files", kind: "popup", width: MENU_WIDTH');
  });

  test("a Markdown file opens the layout's own viewer", () => {
    expect(generate().mods["nuoh-files"]?.["open-markdown.js"]).toContain('export const MARKDOWN = { name: "nuoh-markdown" };');
  });

  test("a layout without a files block fails the recipe", () => {
    const withoutFiles = (text: string) => {
      const layout = JSON.parse(text);
      const body = findNode(layout, "panel-body") as Record<string, any>;
      body.children = body.children.filter((child: { id: string }) => child.id !== "files");
      return JSON.stringify(layout);
    };
    expect(() => generateOn(withoutFiles)).toThrow(/recipe files: layout node files not found/);
  });
});

describe("agent-actions", () => {
  const menu = () => generate().mods["nuoh-menu"]?.["main.js"] ?? "";

  test("puts Claude session… on a Claude's menu and Codex session… on a Codex's, after Open Markdown… and before Close pane", () => {
    expect(menu()).toContain(
      '        ...(term ? [["Open Markdown…", "markdown-picker", { terminal: term.address, pane: tg.pane }]] : []),\n' +
        '        ...(term?.program?.key === "claude" && !term.address.includes("/") ? [["Claude session…", "agent-session", { terminal: term.address, pane: tg.pane }]] : []),\n' +
        '        ...(term?.program?.key === "codex" && !term.address.includes("/") ? [["Codex session…", "agent-codex", { terminal: term.address, pane: tg.pane }]] : []),\n' +
        '        ...(inTab ? [["Close pane", "pane.close", { pane: tg.pane }]] : []),',
    );
  });

  test("puts Review with… in the tab menu, right after Move to…", () => {
    expect(menu()).toContain(
      '        ["Move to…", "move-tab", { tab: tg.id, space: tg.space }],\n        ["Review with…", "agent-review", { tab: tg.id, space: tg.space }],\n        ["Close", "tab.close", { id: tg.id }],',
    );
  });

  test("each item opens the layout's own popup with its action", () => {
    expect(menu()).toContain(
      '    else if (it[1] === "agent-session") openOverlay({ mod: "nuoh-agent-actions", kind: "popup", width: 300, height: 184, props: { ...it[2], action: "session" } });\n' +
        '    else if (it[1] === "agent-codex") openOverlay({ mod: "nuoh-agent-actions", kind: "popup", width: 300, height: 184, props: { ...it[2], action: "codex" } });\n' +
        '    else if (it[1] === "agent-review") openOverlay({ mod: "nuoh-agent-actions", kind: "popup", width: 300, height: 320, props: { ...it[2], action: "review" } });\n' +
        "    else run(it[1], it[2]);",
    );
  });

  test("the items have Herdr's terminal and git-branch icons, and Approve and Interrupt a check and an x", () => {
    expect(menu()).toContain(
      'function menuIcon(command, args) {\n  if (command === "terminal.send_key") return args?.keys === "enter" ? "mods/workspace-chrome/check.svg" : "mods/workspace-chrome/x.svg";\n  if (command === "agent-session" || command === "agent-codex") return "mods/workspace-chrome/terminal.svg";\n  if (command === "agent-review") return "mods/workspace-chrome/git-branch.svg";',
    );
  });

  test("a terminal whose agent needs you opens its menu with Approve and Interrupt, sent as keys", () => {
    expect(menu()).toContain(
      '      return [\n        ...(term?.status === "blocked" ? [["Approve", "terminal.send_key", { keys: "enter", terminal: term.address }], ["Interrupt", "terminal.send_key", { keys: "escape", terminal: term.address }]] : []),',
    );
  });

  test("the popup takes the kit and the Claude helpers", () => {
    const files = Object.keys(generate().mods["nuoh-agent-actions"] ?? {}).sort();
    expect(files).toEqual(["claude.js", "environ.js", "io.js", "kit.js", "logic.js", "main.js", "mod.json", "paths.js", "repo-base.js", "review.js", "session.js"]);
  });

  test("a menu that changed fails the recipe", () => {
    const home = tempDir();
    makeHerdrHome(home);
    editFile(join(home, "mods/menu/main.js"), "    else run(it[1], it[2]);", "");
    expect(() => generateIn(home)).toThrow(/recipe agent-actions: menu: expected 1 of "    else run/);
  });
});

describe("copy mode", () => {
  test("ctrl-cmd-c opens the layout's own copy mode at the top", () => {
    const generated = generate();
    expect(generated.keys["ctrl-cmd-c"]).toBe("mod.open:nuoh-copy-mode");
    expect(meta(generated, "copy-mode").overlay).toEqual({ kind: "popup", at: "top", offset: 54, width: 600, height: 40 });
  });

  test("a terminal's menu offers Copy mode, which focuses that terminal first", () => {
    const menu = generate().mods["nuoh-menu"]?.["main.js"] ?? "";
    expect(menu).toContain('        ...(term ? [["Copy mode", "copy-mode", { terminal: term.address }]] : []),');
    expect(menu).toContain('    else if (it[1] === "copy-mode") { run("pane.focus", { terminal: it[2].terminal }); run("mod.open", { name: "nuoh-copy-mode" }); }');
    expect(menu).toContain('command === "copy-mode" ? "files" : command === "worktree"');
  });

  test("a menu that changed fails the recipe", () => {
    const home = tempDir();
    makeHerdrHome(home);
    const menuText = readFileSync(join(home, "mods/menu/main.js"), "utf8").replace("      return [\n", "      return ([\n");
    expect(() => generate({ "mods/menu/main.js": menuText })).toThrow(/recipe copy-mode: menu: expected 1 of "      const inTab/);
  });
});

describe("move-tab", () => {
  test("puts Move to… in the tab menu", () => {
    const copy = "nuoh-menu";
    const generated = generate();
    const menu = generated.mods[copy]?.["main.js"] ?? "";
    const item = menu.indexOf('        ["Move to…", "move-tab", { tab: tg.id, space: tg.space }],\n');
    expect(item).toBeGreaterThan(0);
    expect(menu.indexOf('        ["Close", "tab.close", { id: tg.id }],')).toBeGreaterThan(item);
    expect(menu).toContain('command === "worktree" || command === "move-tab" ? "git-branch"');
  });

  test("the menu opens the layout's own popup", () => {
    expect(generate().mods["nuoh-menu"]?.["main.js"]).toContain('if (it[1] === "move-tab") openOverlay({ mod: "nuoh-move-tab", kind: "popup", width: 300, height: 320, props: it[2] });\n');
  });

  test("floats the worker", () => {
    const copy = "nuoh-move-tab";
    const generated = generate();
    expect(JSON.parse(generated.layoutText).floating).toContainEqual({ id: "move-tab", content: { mod: copy, props: { role: "worker" } }, edge: "left", align: "end" });
  });

  test("installs the script that schedules a move", () => {
    const script = readFileSync(join(import.meta.dir, "../mods/move-tab/schedule.sh"), "utf8");
    expect(generate().mods["nuoh-move-tab"]?.["schedule.sh"]).toBe(script);
  });

  test("cmd-shift-m opens the layout's own popup", () => {
    expect(generate().keys["cmd-shift-m"]).toBe("mod.open:nuoh-move-tab");
  });

  test("the menu shows the key bound to the layout's own popup", () => {
    const menu = "nuoh-menu";
    const popup = "nuoh-move-tab";
    const generated = generate();
    const text = generated.mods[menu]?.["main.js"] ?? "";
    expect(text).toContain(`const MOVE_TAB = { name: "${popup}" };\n\nfunction menuIcon(command, args) {`);
    expect(text).toContain('function shortcut(name, args) {\n  if (name === "move-tab") return keys().find((b) => b.action === `mod.open:${MOVE_TAB.name}`)?.keys ?? "";\n');
  });

  test("the key opens the popup at the menu's size", () => {
    expect(JSON.parse(generate().mods["nuoh-move-tab"]?.["mod.json"] ?? "{}").overlay).toEqual({ kind: "popup", width: 300, height: 320 });
  });

  test("a menu that changed fails the recipe", () => {
    const onlyFolders = [
      'import { run, props, closeOverlay, openOverlay, theme, keys, window, terminals, spaces, panes, exec } from "herdr";',
      '        ["New tab", "tab.new", { space: tg.space }],',
      '        ["New space", "space.new", {}],',
      '        ...(inTab ? [["Close pane", "pane.close", { pane: tg.pane }]] : []),',
      '        ["Close", "space.close", { id: tg.id }],',
      "    closeOverlay(props()?.overlay);",
      '  const name = command.endsWith(".close") ? "x" : "terminal";',
      "function menuIcon(command, args) {",
      "function shortcut(name, args) {",
      '    if (it[1] === "worktree") tree();',
      "",
    ].join("\n");
    expect(() => generate({ "mods/menu/main.js": onlyFolders })).toThrow(/recipe move-tab/);
  });

  test("the tab bar starts a drag", () => {
    const tabs = "nuoh-tabs";
    const generated = generate();
    const text = generated.mods[tabs]?.["main.js"] ?? "";
    expect(text).toContain('import { spaces, panes, run, openOverlay, theme, window, shared, layout, settings, setShared');
    expect(text).toContain(
      '.on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; this.from = e.position; setShared("move-tab.drag", { tab: c.id, space: space.id, at: Date.now() });',
    );
    expect(text).toContain('.on_mouse_up("left", () => { this.pressed = null; if (shared("move-tab.drag")) setShared("move-tab.drag", null); })');
  });

  test("the tab bar marks a drag once the pointer moves 4 px, fades the dragged tab and outlines the tab it would land on", () => {
    const tabs = "nuoh-tabs";
    const generated = generate();
    const text = generated.mods[tabs]?.["main.js"] ?? "";
    expect(text).toContain(
      '.on_mouse_move((e) => { const drag = shared("move-tab.drag"); if (this.pressed === null || !drag || drag.moving || !this.from) return; ' +
        'if (Math.hypot(e.position.x - this.from.x, e.position.y - this.from.y) > 4) setShared("move-tab.drag", { ...drag, moving: true }); })',
    );
    expect(text).toContain('.when(shared("move-tab.drag")?.moving === true && shared("move-tab.drag")?.tab === c.id, (el) => el.opacity(0.45))');
    expect(text).toContain('.when(shared("move-tab.drag")?.moving === true && shared("move-tab.drag")?.tab !== c.id && this.target === i, (el) => el.border_color(t.accent))');
    expect(text).toContain('.on_hover((on, cx) => { if (on) this.target = i; else if (this.target === i) this.target = null; if (shared("move-tab.drag")?.moving) cx.notify(); })');
    expect(text).toContain('.when(shared("move-tab.drag")?.tab != null && this.pressed !== null, (el) => el.cursor_grabbing())');
    const look = text.indexOf(".when(shared(\"move-tab.drag\")?.moving === true && shared(\"move-tab.drag\")?.tab === c.id");
    expect(look).toBeGreaterThan(-1);
    expect(look).toBeLessThan(text.indexOf("this.pressed = i; this.from = e.position;"));
  });

  test("a tab reorders only while the bar's own drag is set", () => {
    const tabs = "nuoh-tabs";
    const generated = generate();
    const text = generated.mods[tabs]?.["main.js"] ?? "";
    expect(text).toContain('const from = shared("move-tab.drag") ? this.pressed : null; this.pressed = null;');
    expect(text).not.toContain("const from = this.pressed;");
  });

  test("a tab bar that changed fails the move-tab recipe", () => {
    const home = tempDir();
    makeHerdrHome(home);
    const tabs = readFileSync(join(home, "mods/tabs/main.js"), "utf8");
    for (const anchor of [
      'import { spaces, panes, run, openOverlay, theme, window, shared, layout, settings } from "herdr";',
      '.on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i;',
      '.on_mouse_up("left", () => { this.pressed = null; })',
      "const from = this.pressed; this.pressed = null;",
    ]) {
      expect(tabs).toContain(anchor);
      expect(() => generate({ "mods/tabs/main.js": tabs.replace(anchor, "") })).toThrow(/recipe move-tab:/);
    }
  });
});

describe("worktree-links", () => {
  const dialog = () => generate().mods["nuoh-worktree"]?.["main.js"] ?? "";
  const OPEN_SPACE = '    run("space.new", { folder: path, machine: this.on ?? "", tab: p.tab, argv: p.argv });';
  const REMOVE = '    const r = await git(this.repo.main, ["worktree", "remove", ...(force ? ["--force"] : []), this.repo.top], this.on, 600_000);';
  const IMPORT = 'import { run, props, closeOverlay, theme, spaces, panes, terminals, exec, home, appHome, readTextFile } from "herdr";';

  test("the menus and the Spaces tree open the layout's own worktree dialog", () => {
    const generated = generate();
    expect(generated.mods["nuoh-menu"]?.["main.js"]).toContain('openOverlay({ mod: "nuoh-worktree", kind: "dialog"');
    expect(generated.mods["nuoh-new-menu"]?.["main.js"]).toContain('openOverlay({ mod: "nuoh-worktree", kind: "dialog"');
    expect(generated.mods["nuoh-spaces-tree"]?.["actions.js"]).toContain('openOverlay({ mod: "nuoh-worktree", kind: "dialog"');
  });

  test("the dialog carries the linking code, before its class", async () => {
    const { LINKS_SOURCE } = await import("../recipes/worktree-links");
    const text = dialog();
    expect(text).toContain(`${LINKS_SOURCE}\n\nexport default class Worktree extends View {`);
    expect(LINKS_SOURCE).toContain("async function linkWorktree(io, top) {");
    expect(LINKS_SOURCE).toContain("function linkIo(on) {");
  });

  test("links right before the new space opens, and unlinks right before git removes the checkout", () => {
    const text = dialog();
    expect(text).toContain(`    try { await linkWorktree(linkIo(this.on), path); } catch {}\n${OPEN_SPACE}`);
    expect(text).toContain(`    await unlinkWorktree(linkIo(this.on), this.repo.top);\n${REMOVE}`);
  });

  test("a dialog whose herdr import lost exec or readTextFile gets them back", () => {
    const home = tempDir();
    makeHerdrHome(home);
    const text = readFileSync(join(home, "mods/worktree/main.js"), "utf8");
    expect(text).toContain(IMPORT);
    const generated = generate({ "mods/worktree/main.js": text.replace(IMPORT, 'import { run, props, theme } from "herdr";') });
    expect(generated.mods["nuoh-worktree"]?.["main.js"]).toContain('import { run, props, theme, exec, readTextFile } from "herdr";');
  });

  test("a worktree dialog that changed fails the recipe", () => {
    const home = tempDir();
    makeHerdrHome(home);
    const text = readFileSync(join(home, "mods/worktree/main.js"), "utf8");
    for (const anchor of [IMPORT, "export default class Worktree extends View {", OPEN_SPACE, REMOVE]) {
      expect(text).toContain(anchor);
      expect(() => generate({ "mods/worktree/main.js": text.replace(anchor, "") })).toThrow(/recipe worktree-links:/);
    }
  });
});

describe("navigation", () => {
  test("two keys go back and forward, and the palette has them and the recent places", () => {
    const generated = generate();
    expect(generated.keys).toMatchObject({ "ctrl-cmd-left": "nuoh-navigation.back", "ctrl-cmd-right": "nuoh-navigation.forward" });
    const { palette } = JSON.parse(generated.mods["nuoh-navigation"]?.["mod.json"] ?? "{}");
    expect(palette.map((entry: Record<string, any>) => entry.args?.name ?? entry.command)).toEqual(["nuoh-navigation.back", "nuoh-navigation.forward", "nuoh-navigation"]);
  });
});

describe("go to", () => {
  test("takes the key of Herdr's picker and its place in the palette", () => {
    const generated = generate();
    expect(generated.replacements["mod.open:picker"]).toBe("mod.open:nuoh-go-to");
    expect(generated.mods["nuoh-palette"]?.["main.js"]).toContain('["mod.open", { name: "nuoh-go-to" }, "Tab", "Go to an agent, tab or space…",');
    expect(generated.mods["nuoh-palette"]?.["main.js"]).not.toContain('"picker"');
  });

  test("a palette entry that changed fails the recipe", () => {
    const home = tempDir();
    makeHerdrHome(home);
    editFile(join(home, "frame/palette/main.js"), "Go to space or tab…", "Go somewhere");
    expect(() => generateIn(home)).toThrow(/recipe go-to:/);
  });
});
