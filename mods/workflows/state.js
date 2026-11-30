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

export function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function store(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
