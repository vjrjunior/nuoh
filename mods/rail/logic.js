import { findNode } from "../../lib/layout-tree.js";
import { mostUrgent } from "../../lib/urgency.js";

export const VIEWS = "views";
export const WORKSPACE = "workspace";

const WAITING = ["blocked", "done"];
const MAC_KEYS = { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" };

export function viewsOf(props) {
  const given = Array.isArray(props?.views) ? props.views : [];
  return given.filter((view) => view && typeof view.id === "string" && view.id !== "").map((view) => ({ id: view.id, label: view.label ?? view.id, icon: view.icon ?? "layers", key: view.key ?? null }));
}

export function shownView(root, views) {
  const stack = findNode(root, VIEWS);
  return stack?.active ?? stack?.children?.[0]?.id ?? views[0]?.id ?? null;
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

export function keyLabel(key, platform) {
  if (!key) return null;
  const parts = key.split("-");
  let last = parts.pop();
  if (last === "") {
    parts.pop();
    last = "-";
  }
  last = last.toUpperCase();
  if (platform === "macos") return `${parts.map((part) => MAC_KEYS[part] ?? part).join("")}${last}`;
  return [...parts.map((part) => part[0].toUpperCase() + part.slice(1)), last].join("+");
}

export function hint(label, key, platform) {
  const shown = keyLabel(key, platform);
  return shown ? `${label}  ${shown}` : label;
}

export function keyFor(bindings, actions) {
  for (const action of actions) {
    const found = (bindings ?? []).find((binding) => binding.action === action);
    if (found) return found.keys;
  }
  return null;
}

export function waitingOrder(agents, since) {
  return (agents ?? [])
    .map((agent, index) => ({ agent, index, rank: WAITING.indexOf(agent?.status) }))
    .filter(({ rank }) => rank >= 0)
    .sort((a, b) => a.rank - b.rank || since(a.agent) - since(b.agent) || a.index - b.index)
    .map(({ agent }) => agent);
}

export function nextWaiting(agents, { since, current }) {
  const order = waitingOrder(agents, since);
  if (order.length === 0) return null;
  return order[(order.findIndex((agent) => agent.address === current) + 1) % order.length];
}
