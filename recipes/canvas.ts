import { addView } from "./rail";
import type { Recipe } from "./recipe";
import { WORKFLOWS } from "./workflows";

export const CANVAS = "canvas";

export const canvasView: Recipe = {
  name: "canvas-view",
  mods: [{ name: CANVAS, from: "repo" }],
  apply({ layout, modKeys }) {
    addView(layout, { id: CANVAS, label: "Canvas", icon: "shapes" }, { after: WORKFLOWS });
    layout.link_handlers = [...((layout.link_handlers as string[] | undefined) ?? []), CANVAS];
    modKeys[CANVAS] = { "cmd-d": "duplicate", "cmd-a": "select-all", "cmd-v": "paste", "cmd-=": "zoom-in", "cmd-+": "zoom-in", "cmd--": "zoom-out" };
  },
};
