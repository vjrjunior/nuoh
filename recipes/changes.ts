import { writeEditor } from "./files";
import { type Copy, findNode, type LayoutNode, type Recipe } from "./recipe";

export const CHANGES = "changes";

export const changes: Recipe = {
  name: CHANGES,
  mods: [{ name: CHANGES, from: "repo" }],
  apply({ copies, layout, editor }) {
    writeEditor(copies[CHANGES] as Copy, editor);
    (findNode(layout, CHANGES).content as LayoutNode).mod = CHANGES;
  },
};
