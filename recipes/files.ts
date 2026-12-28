import { type Copy, type Editor, exact, findNode, type LayoutNode, type Recipe } from "./recipe";

const DEFAULT_EDITOR = "const EDITOR = null;";

export function writeEditor(copy: Copy, editor?: Editor): void {
  if (editor) exact(copy, DEFAULT_EDITOR, `const EDITOR = ${JSON.stringify({ name: editor.name, argv: editor.argv })};`);
}

export const files: Recipe = {
  name: "files",
  mods: [{ name: "files", from: "repo" }],
  apply({ copies, layout, editor }) {
    (findNode(layout, "files").content as LayoutNode).mod = "files";
    writeEditor(copies.files as Copy, editor);
  },
};
