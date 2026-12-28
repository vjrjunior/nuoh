import { addWorker } from "./rail";
import type { Recipe } from "./recipe";

export const checks: Recipe = {
  name: "checks",
  mods: [{ name: "checks", from: "repo" }],
  apply({ layout }) {
    addWorker(layout, "checks-worker", { mod: "checks" });
  },
};
