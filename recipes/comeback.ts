import { addWorker } from "./rail";
import type { Recipe } from "./recipe";

export const comeback: Recipe = {
  name: "comeback",
  mods: [{ name: "comeback", from: "repo" }],
  apply({ layout }) {
    addWorker(layout, "comeback", { mod: "comeback" });
  },
};
