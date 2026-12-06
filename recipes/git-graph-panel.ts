import { type Copy, exact, findNode, kitImport, type LayoutNode, type ModSource, PREFIX, type Recipe, span } from "./recipe";

export const GIT_GRAPH: ModSource = { name: "git-graph", from: "repo" };

const ICONS = "mods/git-graph/icons/";
const BLOCK = "graph";
const REREAD = "cx.timer.every(15000, (cx) => { if (!this.watching";
const GRAPH_CLASS = "export class Graph {";
const BLOCK_SHOWN = `const blockShown = (node, id) => {
  if (!node || node.hidden) return false;
  if (node.id === id) return true;
  const kids = node.children ?? [];
  const open = node.type === "stack" ? kids.filter((kid) => kid.id === (node.active ?? kids[0]?.id)) : kids;
  return open.some((kid) => blockShown(kid, id));
};
`;
const GRAPH_FILE = "graph.js";
const HERDR_IMPORT = "openOverlay, home, notify, knownAgents, updates } from \"herdr\";";
const BOX = 'v_flex().id("git-graph").size_full().min_h(0).rounded(paneFrame(layout())?.radius ?? 0).overflow_hidden().bg(t.background).border_1().border_color(t.border)';
const HEADER_ROW = "return h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)";
const TITLE = '.when(!repo, (e) => e.child(div().text_size(13).font_semibold().child(ws ? "Manygit" : "Git")))';
const BRANCH_CHIP_START = ".when(ready && Boolean(where), (e) => e.child(h_flex().h(22).px(7).gap(5).min_w(0).items_center().rounded(6).bg(t.accent + \"26\").text_color(t.accent)";
const BRANCH_CHIP_END = ".child(div().min_w(0).truncate().text_size(11.5).font_semibold().child(where))))";
const SPACER = ".child(div().flex_1())\n      // A newer release";
const SETTINGS_BUTTON = '.when(settingsShown, (e) => e.child(this.iconButton("graph-settings", "settings", null, false, () => this.openSettings(), t)));';
const OWN_BUTTON = "return h_flex().id(id).h(24).px(6).gap(5).flex_none().items_center().rounded(6).text_size(11.5).cursor_pointer()";
const OWN_ICON = ".child(svg(icon(glyph)).size(13).flex_none()).when(Boolean(tip), (e) => e.child(tip));";
const TOOLBAR_ROW = "return h_flex().h(34).flex_none().px(10).gap(8).items_center().border_b(1).border_color(t.border)";
const SEGMENT = 'const segment = (id, text, on, action) => div().id(id).h(22).px(9).flex().items_center().rounded(5).text_size(11.5).cursor_pointer()';
const SEGMENT_END = ".hover((s) => s.text_color(t.foreground)).on_click(action).child(text);";
const SEGMENT_GROUP = ".child(h_flex().p(2).gap(2).rounded(7).bg(t.background).border_1().border_color(t.border)";

function graphLook(graph: Copy): void {
  kitImport(graph, ["BODY_RADIUS", "PANE_HEADER", "iconButton", "icon as kitIcon", "panePlace", "paneTile", "segment as kitSegment", "segmentGroup"], GRAPH_FILE);
  exact(graph, HERDR_IMPORT, "openOverlay, home, notify, knownAgents, updates, run } from \"herdr\";");
  exact(graph, BOX, 'v_flex().id("git-graph").size_full().min_h(0).rounded(BODY_RADIUS).overflow_hidden().bg(t.background)');
  exact(graph, HEADER_ROW, "return h_flex().h(PANE_HEADER).flex_none().min_w(0).pl(10).pr(6).gap(8).items_center().bg(t.surface).rounded_t(BODY_RADIUS)");
  exact(
    graph,
    TITLE,
    '.child(paneTile(kitIcon("git-graph", { size: 14, color: t.muted }), t))\n      .when(!repo, (e) => e.child(div().min_w(0).truncate().text_size(13).font_medium().child(ws ? "Manygit" : "Graph")))',
  );
  span(graph, BRANCH_CHIP_START, BRANCH_CHIP_END, "");
  exact(
    graph,
    SPACER,
    ".child(div().flex_1().min_w(0).truncate().text_right().text_size(12).text_color(t.dim).when(Boolean(this.root), (e) => e.child(panePlace(this.root, ready ? where : null, home()))))\n      // A newer release",
  );
  exact(
    graph,
    SETTINGS_BUTTON,
    `${SETTINGS_BUTTON.slice(0, -1)}\n      .when(!props()?.folder, (e) => e.child(iconButton("graph-close", { icon: "x", tooltip: "Close", stop: true, onClick: () => run("layout.hide", { id: "panel" }) }, t)));`,
  );
  exact(graph, OWN_BUTTON, "return h_flex().id(id).h(28).min_w(28).px(7).gap(5).flex_none().items_center().justify_center().rounded(7).text_size(11.5).cursor_pointer()");
  exact(graph, OWN_ICON, ".child(svg(icon(glyph)).size(14).flex_none()).when(Boolean(tip), (e) => e.child(tip));");
  exact(graph, TOOLBAR_ROW, "return h_flex().flex_none().min_w(0).pl(10).pr(6).pb(8).gap(8).items_center().bg(t.surface)");
  span(graph, SEGMENT, SEGMENT_END, "const segment = (id, text, on, action) => kitSegment(id, { label: text, selected: on, onClick: (cx) => action(null, cx) }, t);");
  exact(graph, SEGMENT_GROUP, '.child(segmentGroup("graph-scope", [], t)');
}

const CHANGES_BUTTON = '.when(enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))';
export const GRAPH_BUTTON = '.child(panelButton("graph", "Graph", "git-graph"))';

export const gitGraphPanel: Recipe = {
  name: "git-graph-panel",
  mods: [{ name: "tabs", from: "mods" }, GIT_GRAPH],
  apply({ copies, layout }) {
    const tabs = copies.tabs as Copy;
    const icons = ICONS.replace("git-graph", `${PREFIX}git-graph`);
    const graph = copies[GIT_GRAPH.name] as Copy;
    exact(graph, ICONS, icons);
    exact(graph, GRAPH_CLASS, `${BLOCK_SHOWN}\n${GRAPH_CLASS}`);
    graphLook(graph);
    exact(graph, REREAD, `cx.timer.every(15000, (cx) => { if (!this.folder && !blockShown(layout(), "${BLOCK}")) return; if (!this.watching`);
    exact(
      tabs,
      'const enabled = shared("workspace.panels") ?? ["files", "changes"];',
      'const enabled = [...(shared("workspace.panels") ?? ["files", "changes"]), "graph"];',
    );
    exact(tabs, CHANGES_BUTTON, `${CHANGES_BUTTON}\n      ${GRAPH_BUTTON}`);
    const panel = findNode(layout, "panel-body");
    (panel.children as LayoutNode[]).push({ id: BLOCK, type: "block", content: { mod: GIT_GRAPH.name } });
  },
};
