import { cleanTitle, tellingTitle } from "../../lib/agent-title.js";
import { shortFolder } from "../../lib/paths.js";

export const NARROW_BELOW = 320;

export function paneTitle(pane) {
  if (pane?.name) return pane.name;
  const live = cleanTitle(pane?.title);
  if (tellingTitle(live) && live !== pane?.terminal) return live;
  return pane?.program?.name || "shell";
}

export function folderLabel(cwd, home) {
  return cwd ? shortFolder(cwd, home) : "";
}

export function placeLabel(pane, home) {
  const folder = folderLabel(pane?.cwd, home);
  if (!pane?.branch) return folder;
  return folder ? `${folder} · ${pane.branch}` : pane.branch;
}

export function zoomCount(pane, all) {
  if (!pane?.zoomed) return 0;
  return (all ?? []).filter((other) => other.tab === pane.tab).length;
}

export function showsZoom(pane, all) {
  if (pane?.zoomed) return true;
  return (all ?? []).filter((other) => other.tab === pane?.tab).length > 1;
}

export function isNarrow(width, zoom) {
  if (width == null) return false;
  return width / (zoom || 1) < NARROW_BELOW;
}
