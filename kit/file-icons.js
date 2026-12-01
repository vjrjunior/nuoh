import TABLE from "./file-icon-table.js";
import { iconFor } from "./icon-rules.js";
import { KIT } from "./kit.js";

export function fileIcon(path, { dir = false, open = false, light = false } = {}) {
  return `mods/${KIT.name}/file-icons/${iconFor(TABLE, path, { dir, open, light })}.svg`;
}
