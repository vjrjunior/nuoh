import { addWorker } from "./rail";
import { findNode, type LayoutNode, type Recipe } from "./recipe";

export const NAVIGATION = "navigation";
const ARROWS_PX = 58;

export const navigation: Recipe = {
  name: NAVIGATION,
  mods: [{ name: NAVIGATION, from: "repo" }],
  apply({ layout, keys }) {
    addWorker(layout, "navigation-worker", { mod: NAVIGATION, props: { role: "worker" } });
    keys["ctrl-cmd-left"] = { mod: NAVIGATION, command: "back" };
    keys["ctrl-cmd-right"] = { mod: NAVIGATION, command: "forward" };
  },
};

export function addArrows(layout: LayoutNode): void {
  (findNode(layout, "work-top").children as LayoutNode[]).unshift({
    id: NAVIGATION,
    type: "block",
    size: { px: ARROWS_PX },
    window_drag: true,
    content: { mod: NAVIGATION, props: { role: "buttons" } },
  });
}
