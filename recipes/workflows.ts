import { addView, addWorker, VIEWS, WORKSPACE } from "./rail";
import { type Recipe, RecipeError } from "./recipe";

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
    addView(layout, { id: WORKFLOWS, label: "Workflows", icon: "route", props: { repo, bun } }, { after: WORKSPACE });
    modKeys[WORKFLOWS] = { "cmd-d": "duplicate", "cmd-a": "select-all", "cmd-g": "group", "cmd-shift-g": "ungroup", "cmd-=": "zoom-in", "cmd-+": "zoom-in", "cmd--": "zoom-out" };
    addWorker(layout, WORKER, { mod: WORKER, props: { repo, bun, open: { stack: VIEWS, child: WORKFLOWS } } });
  },
};
