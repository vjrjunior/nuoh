import { type Copy, exact, type Recipe } from "./recipe";

const GO_TO = "go-to";
const PALETTE_ENTRY = '["mod.open", { name: "picker" }, "Tab", "Go to space or tab…",';

export const goTo: Recipe = {
  name: GO_TO,
  mods: [
    { name: GO_TO, from: "repo" },
    { name: "palette", from: "frame" },
  ],
  apply({ copies, replacements }) {
    exact(copies.palette as Copy, PALETTE_ENTRY, `["mod.open", { name: "${GO_TO}" }, "Tab", "Go to an agent, tab or space…",`);
    replacements["mod.open:picker"] = GO_TO;
  },
};
