export const REVIEW_POLL_MS = 1000;

export const reviewsFolder = (appHome, mod) => `${String(appHome).replace(/\/+$/, "")}/data/${mod}/reviews`;

export const markerFile = (folder, id) => `${folder}/${id}.json`;

export const doneFile = (folder, id) => `${folder}/${id}.done`;

export const markerText = ({ file, pid, at, tab }) => `${JSON.stringify({ file, pid, at, ...(tab ? { tab } : {}) })}\n`;

export function parseMarker(name, text) {
  const id = String(name ?? "").match(/^([\w-]+)\.json$/)?.[1];
  if (!id) return null;
  try {
    const value = JSON.parse(text);
    if (typeof value?.file !== "string" || !value.file.startsWith("/")) return null;
    return { id, file: value.file, pid: Number.isInteger(value.pid) ? value.pid : null, at: typeof value.at === "number" ? value.at : null, ...(typeof value.tab === "string" ? { tab: value.tab } : {}) };
  } catch {
    return null;
  }
}

export function waitingOn(markers, file, sent = new Set()) {
  return markers.filter((marker) => marker.file === file && !sent.has(marker.id));
}

export function notesIn(text) {
  try {
    const { notes } = JSON.parse(text);
    return typeof notes === "string" ? notes : "";
  } catch {
    return "";
  }
}

function placeIn(listing, terminal) {
  const holds = (entry) => entry.terminal === terminal || (entry.sub_agents ?? []).some(holds);
  for (const space of listing?.spaces ?? []) {
    for (const tab of space.tabs ?? []) {
      const found = (tab.terminals ?? []).find(holds);
      if (found?.pane) return { pane: found.pane, tab: tab.id };
    }
  }
  return null;
}

export const paneOf = (listing, terminal) => placeIn(listing, terminal)?.pane ?? null;
export const tabOf = (listing, terminal) => placeIn(listing, terminal)?.tab ?? null;
