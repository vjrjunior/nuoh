import { isNarrow, sidebarPx } from "../../lib/layout-tree.js";

export const ROLES = ["lights", "title", "machine", "machines"];
const FOLDED_PX = 44;
const OPEN_PX = 268;
const THIS_COMPUTER = "This computer";
export const WIDTH = "sidebar.width";
export const HIDE = "hide";

export const widthKey = (layout) => `${WIDTH}.${layout ?? "nuoh"}`;

export function savedWidth(read, layout) {
  return read(widthKey(layout)) ?? read(WIDTH) ?? null;
}

export function sidebarTip(option, narrow) {
  if (option === HIDE) return "Hide sidebar";
  return narrow ? "Expand sidebar" : "Collapse sidebar";
}

export function machineChoices(spaces, groups, shownMachine) {
  const names = (groups ?? [{ name: null }]).map((group) => group.name);
  return names.map((name) => {
    const group = (groups ?? []).find((one) => one.name === name) ?? null;
    return {
      name,
      label: name ?? THIS_COMPUTER,
      icon: name ? "server" : "monitor",
      current: (shownMachine ?? null) === name,
      first: (spaces ?? []).find((space) => (space.machine ?? null) === name)?.id ?? null,
      note: group?.note ?? null,
    };
  });
}

export const MACHINES_POPUP = { width: 250, row: 31, pad: 8, separator: 9 };

export const machinesHeight = (count) => MACHINES_POPUP.pad * 2 + (count + 2) * MACHINES_POPUP.row + MACHINES_POPUP.separator;

export function roleOf(props) {
  return ROLES.includes(props?.role) ? props.role : "lights";
}

export function foldSidebar(root, saved) {
  if (isNarrow(root)) return { save: null, collapsed: false, px: saved ?? OPEN_PX };
  return { save: sidebarPx(root), collapsed: true, px: FOLDED_PX };
}

export function shownSpace(spaces) {
  return (spaces ?? []).find((space) => space.active) ?? null;
}

export function branchOf(space, focused, panes) {
  if (!space) return null;
  const tabs = new Set((space.tabs ?? []).map((tab) => tab.id));
  const pane = focused?.pane ? (panes ?? []).find((one) => one.pane === focused.pane) : null;
  if (pane && tabs.has(pane.tab) && pane.branch) return pane.branch;
  return space.branch ?? null;
}

export function machineOf(space) {
  const name = space?.machine ?? null;
  return { label: name ?? THIS_COMPUTER, icon: name ? "server" : "monitor" };
}
