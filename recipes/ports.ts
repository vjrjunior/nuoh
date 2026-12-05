import { GIT_GRAPH } from "./git-graph-panel";
import { type Copy, exact, findNode, type LayoutNode, PREFIX, type Recipe } from "./recipe";

export const PORTS = { name: "ports", from: "repo" } as const;
export const PORTS_ICON = `mods/${PREFIX}kit/icons/radio.svg`;

const BLOCK = "ports";
const RESTORE = "enabled.includes(stored)";
const GRAPH_BUTTON = `.child(panelButton("graph", "Graph", "mods/${PREFIX}${GIT_GRAPH.name}/icons/graph.svg"))`;

export const ports: Recipe = {
  name: "ports",
  mods: [{ name: "tabs", from: "mods" }, PORTS],
  apply({ copies, layout }) {
    const tabs = copies.tabs as Copy;
    exact(tabs, RESTORE, `[...enabled, "${BLOCK}"].includes(stored)`);
    exact(tabs, GRAPH_BUTTON, `${GRAPH_BUTTON}\n      .child(panelButton("${BLOCK}", "Ports", "${PORTS_ICON}"))`);
    (findNode(layout, "panel-body").children as LayoutNode[]).push({ id: BLOCK, type: "block", content: { mod: PORTS.name } });
  },
};
