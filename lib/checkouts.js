export function parseWorktrees(text) {
  const out = [];
  for (const block of (text ?? "").split(/\n\s*\n/)) {
    const lines = block.split("\n");
    const path = lines.find((line) => line.startsWith("worktree "))?.slice(9);
    if (!path || lines.some((line) => line === "bare" || line.startsWith("prunable"))) continue;
    const branch = lines.find((line) => line.startsWith("branch "))?.slice(7).replace(/^refs\/heads\//, "") ?? null;
    out.push({ path, branch, main: out.length === 0 });
  }
  return out;
}

export function checkoutOf(folder, checkouts) {
  let best = null;
  for (const checkout of checkouts) {
    const path = checkout.path.replace(/\/+$/, "");
    if ((folder === path || folder.startsWith(`${path}/`)) && (!best || path.length > best.path.length)) best = checkout;
  }
  return best;
}

export const PLACES_KEY = "space.places";
export const GONE_KEPT = 100;

function firstCwd(space, panes) {
  const tabs = new Set((space.tabs ?? []).map((tab) => tab.id));
  return (panes ?? []).find((candidate) => tabs.has(candidate.tab) && candidate.cwd)?.cwd ?? null;
}

export function readPlaces(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([id, path]) => id && typeof path === "string" && path));
}

export function placeOf(space, panes, places) {
  const kept = places?.[space.id];
  return typeof kept === "string" && kept ? kept : (firstCwd(space, panes) ?? space.folder ?? null);
}

export function keepPlaces(spaces, panes, value, keep = GONE_KEPT) {
  const before = readPlaces(value);
  const places = { ...before };
  for (const space of spaces) {
    if (places[space.id]) continue;
    const at = firstCwd(space, panes);
    if (at) places[space.id] = at;
  }
  const open = new Set(spaces.map((space) => space.id));
  const gone = Object.keys(places).filter((id) => !open.has(id));
  for (const id of gone.slice(0, Math.max(0, gone.length - keep))) delete places[id];
  const changed = Object.keys(places).length !== Object.keys(before).length || Object.keys(places).some((id) => places[id] !== before[id]);
  return { places, changed };
}

export function setPlace(value, id, path) {
  const places = readPlaces(value);
  delete places[id];
  return { ...places, [id]: path };
}
