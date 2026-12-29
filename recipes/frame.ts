import { inkOn, isLight, mixColor } from "../lib/ink.js";
import { addArrows, NAVIGATION } from "./navigation";
import { WORKSPACE } from "./rail";
import { type Copy, exact, findNode, kitImport, type LayoutNode, type Recipe, RecipeError, span } from "./recipe";

export const GAP = 8;
export const BAND_PX = 46;
const MACHINE_PX = 160;
const TRAFFIC_LIGHTS = [18, 24];
const GRADIENT = { gradient: ["#181818", "#0D0D0D"], angle: 180 };
export const CARD_LINE = "#FFFFFF12";
const FOCUS_LINE = "#FFC799B3";
export const HIDDEN_LINE = "#00000000";
const RAIL_RADIUS = 16;
export const PANE_RADIUS = 14;
export const PANE_CORNER = 13;
export const DESK = "canvas";

const BAR = ".px(10).pl(lightsPadding).gap(3).items_center().bg(t.chrome).border_b(1).border_color(t.border)";
const TAB_SIZE = ".h(29).px(10).gap(7).rounded(7).items_center().flex_none().text_size(12.8)";
const TAB_LOOK = ".border(1).border_color(c.active ? t.border : t.chrome).bg(c.active ? t.raised : t.chrome)";
const PANEL_BUTTON = "h_flex().id(`panel-${id}`)";
const PANEL_CLICK = ".on_click(";
const PANEL_LABEL = ").child(svg(icon).size(14)).child(label);";
const PANEL_SEGMENT = "segment(`panel-${id}`, { icon, label: showPanelNames ? label : null, selected: Boolean(on), tooltip: label, onClick: ";
const PANEL_ICONS = { '"mods/files/file.svg"': '"file-text"', '"mods/changes/changes.svg"': '"git-compare"' };
const HERDR_IMPORT = ' } from "herdr";';
const PANEL_NAMED = '    const panelNames = layoutOptions()?.panel_names, showPanelNames = panelNames === "always" || (panelNames === "room" && this.roomy === true);';
const TABS_CLASS = "export default class Tabs extends View {";
const TAB_ITEM = "    const item = (c, i) => {";
const TAB_INK = ".text_color(c.active ? t.foreground : t.muted)\n        .hover(s => s.bg(t.hover))";
const TAB_CLOSE = ".child(div().id(`close-${c.id}`).text_color(t.dim)";
const TAB_NAME = ".child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))";
const UNZOOM = '.when(Boolean(c.zoomed), el => el.child(svg("mods/pane/unzoom.svg").size(12).flex_none().text_color(t.accent)))';
const ROOMY_PX = 900;
const BAR_SIZE = `.id("tab-bar").on_size_change((size, cx) => { const roomy = size.width / (settings().zoom || 1) >= ${ROOMY_PX}; if (roomy !== this.roomy) { this.roomy = roomy; cx.notify(); } })`;
const WINDOW_MIN = 'w.platform === "windows" ? svg("mods/tabs/win-min.svg").size(16) : "−", () => run("window.minimize")))';
const WINDOW_MAX = 'w.platform === "windows" ? svg(`mods/tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))';
const WINDOW_CLOSE = 'w.platform === "windows" ? svg("mods/tabs/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close")))';
const SHOW_SIDEBAR =
  '.when(Boolean(sidebar?.hidden), el => el.child(button("sidebar-show", svg("mods/workspace-chrome/sidebar.svg").size(15), () => run("layout.show", { id: "sidebar" })).tooltip("Show sidebar")))';
const PROGRAM_COLOR = [
  "    const onTab = panes().filter(p => p.tab === shown[active]?.id);",
  "    const programColor = (onTab.find(p => p.zoomed) ?? (onTab.length === 1 ? onTab[0] : null))?.program_background ?? null;",
  "    const programInk = programColor ? inkOn(programColor, t) : null;",
].join("\n");

const topbar = (role: string): LayoutNode => ({ mod: "topbar", props: { role } });

function parentOf(node: LayoutNode, id: string): LayoutNode | null {
  for (const child of (node.children as LayoutNode[] | undefined) ?? []) {
    if (child.id === id) return node;
    const found = parentOf(child, id);
    if (found) return found;
  }
  return null;
}

function replaceNode(root: LayoutNode, id: string, next: LayoutNode): void {
  const parent = parentOf(root, id);
  if (!parent) throw new RecipeError(`layout node ${id} not found`);
  const children = parent.children as LayoutNode[];
  children.splice(children.findIndex((child) => child.id === id), 1, next);
}

function frameRail(layout: LayoutNode): void {
  const rail = findNode(layout, "rail");
  const card: LayoutNode = { ...rail, background: "surface", border: { width: 1, color: CARD_LINE }, radius: RAIL_RADIUS, shadow: "md" };
  delete card.size;
  const lights = { id: "lights", type: "block", size: { px: BAND_PX }, window_drag: true, content: topbar("lights") };
  replaceNode(layout, "rail", { id: "rail-column", type: "column", size: rail.size, resizable: false, gap: GAP, children: [lights, card] });
}

function frameSidebar(layout: LayoutNode): void {
  const sidebar = findNode(layout, "sidebar");
  const lists = findNode(sidebar, "sidebar-lists");
  if ("background" in sidebar) {
    lists.background = sidebar.background;
    delete sidebar.background;
  }
  sidebar.gap = GAP;
  (sidebar.children as LayoutNode[]).unshift({ id: "space-title", type: "block", size: { px: BAND_PX }, window_drag: true, content: topbar("title") });
}

function frameWork(layout: LayoutNode): void {
  const work = findNode(layout, "work");
  work.gap = GAP;
  const tabs = { ...findNode(work, "tabs") };
  delete tabs.size;
  replaceNode(layout, "tabs", {
    id: "work-top",
    type: "row",
    size: { px: BAND_PX },
    resizable: false,
    window_drag: true,
    children: [tabs, { id: "machine", type: "block", size: { px: MACHINE_PX }, window_drag: true, content: topbar("machine") }],
  });
  delete findNode(work, "work-body").padding;
}

function framePanes(layout: LayoutNode): void {
  const main = findNode(layout, "main");
  const pane = (main.content as LayoutNode | undefined)?.pane as LayoutNode | undefined;
  if (!pane) throw new RecipeError("layout node main has no pane frame");
  delete pane.radius;
  main.background = DESK;
  Object.assign(pane, {
    corners: { radii: [PANE_CORNER, PANE_CORNER, PANE_CORNER, PANE_CORNER], outside: DESK },
    border: { width: 1, color: CARD_LINE },
    focus: { width: 1, color: FOCUS_LINE },
    focus_lone: false,
  });
}

function frameTabs(tabs: Copy): void {
  exact(tabs, BAR, `.px(10).gap(3).items_center()${BAR_SIZE}\n      ${SHOW_SIDEBAR}`);
  exact(tabs, TAB_NAME, `.child(div().max_w(170).truncate().child(name))\n        ${UNZOOM}`);
  exact(tabs, WINDOW_MIN, 'svg("mods/tabs/win-min.svg").size(16), () => run("window.minimize")).tooltip("Minimize"))');
  exact(tabs, WINDOW_MAX, 'svg(`mods/tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16), () => run("window.maximize")).tooltip(w.maximized ? "Restore" : "Maximize"))');
  exact(tabs, WINDOW_CLOSE, 'svg("mods/tabs/win-close.svg").size(16), () => run("window.close")).tooltip("Close"))');
  exact(tabs, TAB_SIZE, ".h(32).px(12).gap(8).rounded(9).items_center().flex_none().text_size(13)");
  exact(tabs, TABS_CLASS, `${isLight}\n\n${mixColor}\n\n${inkOn}\n\n${TABS_CLASS}`);
  exact(tabs, HERDR_IMPORT, ', layoutOptions } from "herdr";');
  exact(tabs, TAB_ITEM, `${PROGRAM_COLOR}\n${PANEL_NAMED}\n${TAB_ITEM}`);
  exact(tabs, TAB_LOOK, ".border(1).when(c.active, el => el.border_color(t.border).bg(programColor ?? t.raised))");
  exact(tabs, TAB_INK, ".text_color(c.active ? programInk?.foreground ?? t.foreground : t.muted)\n        .when(!(c.active && programColor), el => el.hover(s => s.bg(t.hover)))");
  exact(tabs, TAB_CLOSE, '.child(div().id(`close-${c.id}`).tooltip("Close tab").text_color(programInk?.dim ?? t.dim)');
  kitImport(tabs, ["segment"]);
  span(tabs, PANEL_BUTTON, PANEL_CLICK, PANEL_SEGMENT);
  exact(tabs, PANEL_LABEL, " }, t);");
  for (const [path, name] of Object.entries(PANEL_ICONS)) exact(tabs, path, name);
}

export const nuohFrame: Recipe = {
  name: "nuoh-frame",
  mods: [
    { name: "topbar", from: "repo" },
    { name: NAVIGATION, from: "repo" },
    { name: "tabs", from: "mods" },
  ],
  apply({ copies, layout }) {
    delete layout.divider;
    Object.assign(layout, { background: GRADIENT, padding: GAP, gap: GAP, traffic_lights: TRAFFIC_LIGHTS });
    Object.assign(findNode(layout, WORKSPACE), { gap: GAP, divider: { width: 1, color: HIDDEN_LINE, hover: "accent" } });
    frameRail(layout);
    frameSidebar(layout);
    frameWork(layout);
    addArrows(layout);
    framePanes(layout);
    frameTabs(copies.tabs as Copy);
  },
};
