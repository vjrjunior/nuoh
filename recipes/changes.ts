import { writeEditor } from "./files";
import { addWorker } from "./rail";
import { type Copy, findNode, type LayoutNode, type Recipe } from "./recipe";

export const CHANGES = "changes";

export const changes: Recipe = {
  name: CHANGES,
  mods: [{ name: CHANGES, from: "repo" }],
  apply({ copies, layout, editor, keys }) {
    writeEditor(copies[CHANGES] as Copy, editor);
    (findNode(layout, CHANGES).content as LayoutNode).mod = CHANGES;
    addWorker(layout, "changes-worker", { mod: CHANGES, props: { role: "worker" } });
    keys["cmd-shift-r"] = { mod: CHANGES, command: "review" };
  },
};
