import { GRAPH_BUTTON } from "./git-graph-panel";
import { type Copy, exact, findNode, type LayoutNode, type Recipe } from "./recipe";

export const PORTS = { name: "ports", from: "repo" } as const;
const PORTS_ICON = "radio";

const BLOCK = "ports";
const RESTORE = "enabled.includes(stored)";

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
