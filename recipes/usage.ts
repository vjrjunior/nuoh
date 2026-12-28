import { addWorker } from "./rail";
import type { Recipe } from "./recipe";

export const usage: Recipe = {
  name: "usage",
  mods: [{ name: "usage", from: "repo" }],
  apply({ layout }) {
    addWorker(layout, "usage-worker", { mod: "usage" });
  },
};
