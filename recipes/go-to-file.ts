import { writeEditor } from "./files";
import type { Copy, Recipe } from "./recipe";

export const GO_TO_FILE = "go-to-file";

export const goToFile: Recipe = {
  name: GO_TO_FILE,
  mods: [{ name: GO_TO_FILE, from: "repo" }],
  apply({ copies, editor, layout, keys }) {
    writeEditor(copies[GO_TO_FILE] as Copy, editor);
    layout.link_handlers = [...((layout.link_handlers as string[] | undefined) ?? []), GO_TO_FILE];
    keys["cmd-o"] = GO_TO_FILE;
  },
};
