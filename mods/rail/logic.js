import { WORKSPACE, activeView } from "../../lib/layout-tree.js";
import { mostUrgent } from "../../lib/urgency.js";

export function viewsOf(props) {
  const given = Array.isArray(props?.views) ? props.views : [];
  return given.filter((view) => view && typeof view.id === "string" && view.id !== "").map((view) => ({ id: view.id, label: view.label ?? view.id, icon: view.icon ?? "layers", key: view.key ?? null }));
}

export function shownView(root, views) {
  return activeView(root) ?? views[0]?.id ?? null;
}

export function badgeOf(agents) {
  const top = mostUrgent((agents ?? []).map((agent) => agent.status));
  return top === "idle" ? null : top;
}

export function updateReady(info) {
  const ready = info?.app?.ready;
  return typeof ready === "string" && ready !== "" ? ready : null;
}

export const RIGHT_CLICK_MS = 600;

export function settingsItems(ready) {
  return [
    { id: "settings", icon: "settings", label: "Settings", command: "app.settings", args: {} },
    ready
      ? { id: "update", icon: "refresh-cw", label: `Restart to update to ${ready}`, command: "app.update", args: {} }
      : { id: "check", icon: "refresh-cw", label: "Check for updates", command: "app.check_updates", args: {} },
    { id: "restart", icon: "rotate-cw", label: "Restart Herdr", command: "app.restart", args: {} },
  ];
}

export function settingsLabel(ready) {
  return ready ? `Settings · Update ${ready} ready` : "Settings";
}

export function focusOf(focused) {
  if (!focused?.pane) return null;
  return { space: focused.space ?? null, tab: focused.tab ?? null, pane: focused.pane };
}

const sameFocus = (a, b) => a.space === b.space && a.tab === b.tab && a.pane === b.pane;

export function followFocus(last, now, { shown, paneIds }) {
  if (!now) return { last, back: false };
  if (!last || sameFocus(last, now)) return { last: now, back: false };
  const lastGone = !paneIds.includes(last.pane);
  return { last: now, back: shown !== WORKSPACE && !lastGone };
}
