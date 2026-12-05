import { type Copy, exact, findNode, type LayoutNode, type ModSource, PREFIX, type Recipe } from "./recipe";

export const GIT_GRAPH: ModSource = { name: "git-graph", from: "repo" };
export const GRAPH_RADIUS = ".rounded(paneFrame(layout())?.radius ?? 0)";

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
