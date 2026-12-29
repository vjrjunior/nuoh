import { WORKSPACE, activeView, findNode } from "../../lib/layout-tree.js";

export const MAX_STEPS = 100;
export const MAX_RECENT = 40;
export const SHOWN_RECENT = 12;
export const PANEL_MS = 300;
export const HOLD_MS = 1200;
export const BRIEF_MS = 500;

const text = (value) => typeof value === "string" && value !== "";

export function placeKey(place) {
  return place.view === WORKSPACE ? `tab ${place.tab}` : `view ${place.view}`;
}

const same = (a, b) => Boolean(a) && Boolean(b) && placeKey(a) === placeKey(b);

export function placeNow(root, focused, spaces) {
  const view = activeView(root);
  if (view == null) return null;
  if (view !== WORKSPACE) return { view };
  const space = (spaces ?? []).find((one) => one.active);
  const tab = space?.tabs?.find((one) => one.active);
  if (!space || !tab) return null;
  const pane = focused?.tab === tab.id ? (focused.pane ?? null) : null;
  const panel = findNode(root, "panel");
  const place = { view, space: space.id, tab: tab.id, pane };
  if (panel) place.panel = panel.hidden ? null : (findNode(panel, "panel-body")?.active ?? null);
  return place;
}

export function exists(place, spaces, views) {
  if (place.view !== WORKSPACE) return views.includes(place.view);
  return (spaces ?? []).some((space) => (space.tabs ?? []).some((tab) => tab.id === place.tab));
}

export function create() {
  return { steps: [], at: -1, recent: [], going: null, last: null };
}

function touch(h, place) {
  h.recent = [{ ...place }, ...h.recent.filter((one) => !same(one, place))].slice(0, MAX_RECENT);
}

function push(h, place) {
  h.steps = [...h.steps.slice(0, h.at + 1), { ...place }].slice(-MAX_STEPS);
  h.at = h.steps.length - 1;
  touch(h, place);
}

export function follow(h, now, time) {
  if (!now) return false;
  if (h.going) {
    const there = same(h.steps[h.at], now);
    if (there) h.going.arrived = true;
    if (time < h.going.until && (there || !h.going.arrived)) return false;
    if (!h.going.arrived) h.at = h.going.from;
    h.going = null;
  }
  const current = h.steps[h.at];
  if (!same(current, now)) {
    if (h.last && time - h.last.time < BRIEF_MS) {
      h.steps = h.steps.slice(0, h.at);
      h.at -= 1;
      h.recent = h.last.recent;
    }
    h.last = null;
    if (same(h.steps[h.at], now)) {
      touch(h, h.steps[h.at]);
      return true;
    }
    if (current) h.last = { time, recent: h.recent };
    push(h, now);
    return true;
  }
  const next = { ...current, ...now, pane: now.pane ?? current.pane ?? null };
  if (now.view !== WORKSPACE) delete next.pane;
  if (next.pane === current.pane && next.panel === current.panel && next.space === current.space) return false;
  h.steps[h.at] = next;
  touch(h, next);
  return true;
}

export function nextStep(h, by, there) {
  const current = h.steps[h.at];
  for (let index = h.at + by; index >= 0 && index < h.steps.length; index += by) {
    if (there(h.steps[index]) && !same(h.steps[index], current)) return index;
  }
  return null;
}

export function step(h, by, there, time) {
  const index = nextStep(h, by, there);
  if (index == null) return null;
  h.last = null;
  h.going = { from: h.at, until: time + HOLD_MS, arrived: false };
  h.at = index;
  touch(h, h.steps[index]);
  return { ...h.steps[index] };
}

export function visit(h, key, there, time) {
  const place = h.recent.find((one) => placeKey(one) === key);
  if (!place || !there(place) || same(place, h.steps[h.at])) return null;
  const from = h.at;
  h.last = null;
  push(h, place);
  h.going = { from: Math.min(from, h.steps.length - 1), until: time + HOLD_MS, arrived: false };
  return { ...place };
}

export function stateOf(h, there) {
  return {
    back: nextStep(h, -1, there) != null,
    forward: nextStep(h, 1, there) != null,
    recent: h.recent
      .filter(there)
      .slice(0, SHOWN_RECENT)
      .map(({ view, space, tab }) => (view === WORKSPACE ? { view, space, tab } : { view })),
  };
}

export function save(h) {
  return JSON.stringify({ steps: h.steps, at: h.at, recent: h.recent });
}

function kept(place) {
  if (!text(place?.view)) return null;
  if (place.view !== WORKSPACE) return { view: place.view };
  if (!text(place.space) || !text(place.tab)) return null;
  const clean = { view: place.view, space: place.space, tab: place.tab, pane: text(place.pane) ? place.pane : null };
  if (place.panel === null || text(place.panel)) clean.panel = place.panel;
  return clean;
}

export function load(saved) {
  const h = create();
  let given;
  try {
    given = JSON.parse(saved ?? "null");
  } catch {
    return h;
  }
  const steps = Array.isArray(given?.steps) ? given.steps : [];
  steps.forEach((raw, index) => {
    const place = kept(raw);
    if (!place) return;
    h.steps.push(place);
    if (index <= given.at) h.at = h.steps.length - 1;
  });
  if (h.at < 0 && h.steps.length > 0) h.at = 0;
  const extra = Math.max(0, h.steps.length - MAX_STEPS);
  h.steps = h.steps.slice(extra);
  h.at = Math.max(h.at - extra, h.steps.length > 0 ? 0 : -1);
  h.recent = (Array.isArray(given?.recent) ? given.recent : []).map(kept).filter(Boolean).slice(0, MAX_RECENT);
  return h;
}

export function placeLabel(place, { spaces, views, title }) {
  if (place.view !== WORKSPACE) return { label: views.find((view) => view.id === place.view)?.label ?? place.view, icon: views.find((view) => view.id === place.view)?.icon ?? "layers", space: null, machine: null };
  const space = (spaces ?? []).find((one) => (one.tabs ?? []).some((tab) => tab.id === place.tab)) ?? null;
  const tab = space?.tabs.find((one) => one.id === place.tab) ?? null;
  if (!tab) return null;
  return { label: `${space.name} › ${title(tab)}`, icon: null, space, machine: space.machine ?? null };
}
