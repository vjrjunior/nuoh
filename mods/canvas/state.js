import { appHome, setShared, shared } from "herdr";

const VIEW_KEY = "canvas.view";
export const MAP_KEY = "canvas.minimap";
export const SELF = { name: "canvas" };
const RECENT = 12;

export function viewState() {
  const value = shared(VIEW_KEY);
  return value && typeof value === "object" ? value : {};
}

export function setView(patch) {
  setShared(VIEW_KEY, { ...viewState(), ...patch });
}

export function showBoard(file, { recent = false } = {}) {
  const list = viewState().recent ?? [];
  setView({ file, recent: recent ? [file, ...list.filter((one) => one !== file)].slice(0, RECENT) : list, listed: Date.now() });
}

export function dataPath(...parts) {
  return ["data", SELF.name, ...parts].join("/");
}

export function dataFolder(...parts) {
  return `${appHome()}/${dataPath(...parts)}`;
}
