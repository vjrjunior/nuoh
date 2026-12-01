import { setShared, shared } from "herdr";

const VIEW_KEY = "workflows.view";
export const MAP_KEY = "workflows.minimap";

export function viewState() {
  const value = shared(VIEW_KEY);
  return value && typeof value === "object" ? value : {};
}

export function setView(patch) {
  setShared(VIEW_KEY, { ...viewState(), ...patch });
}
