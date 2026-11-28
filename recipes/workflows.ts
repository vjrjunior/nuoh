import { BAND_PX, GAP } from "./frame";
import { VIEWS, WORKSPACE } from "./rail";
import { findNode, type LayoutNode, type Recipe, RecipeError } from "./recipe";

export const WORKFLOWS = "workflows";
export const WORKER = "workflow-worker";

export const workflowsView: Recipe = {
  name: "workflows-view",
  mods: [
    { name: WORKFLOWS, from: "repo" },
    { name: WORKER, from: "repo" },
  ],
  apply({ layout, repo, bun, modKeys }) {
    if (!repo || !bun) throw new RecipeError("the workflows view needs the repo and bun's path");
    const view = (role: string) => ({ mod: WORKFLOWS, props: { role, repo, bun } });
    const stack = findNode(layout, VIEWS).children as LayoutNode[];
    stack.splice(stack.findIndex((child) => child.id === WORKSPACE) + 1, 0, {
      id: WORKFLOWS,
      type: "column",
      gap: GAP,
      resizable: false,
      children: [
        { id: "workflows-bar", type: "block", size: { px: BAND_PX }, window_drag: true, content: view("bar") },
        { id: "workflows-body", type: "block", content: view("body") },
      ],
    });
    modKeys[WORKFLOWS] = { "cmd-d": "duplicate", "cmd-a": "select-all", "cmd-g": "group", "cmd-shift-g": "ungroup", "cmd-=": "zoom-in", "cmd-+": "zoom-in", "cmd--": "zoom-out" };
    const views = (findNode(layout, "rail").content as { props: { views: { id: string }[] } }).props.views;
    views.splice(views.findIndex((entry) => entry.id === WORKSPACE) + 1, 0, { id: WORKFLOWS, label: "Workflows", icon: "route" });
    const worker = { id: WORKER, content: { mod: WORKER, props: { repo, bun, open: { stack: VIEWS, child: WORKFLOWS } } }, edge: "left", align: "end" };
    layout.floating = [...((layout.floating as LayoutNode[] | undefined) ?? []), worker];
  },
};
