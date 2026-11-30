import { BAND_PX, GAP } from "./frame";
import { findNode, type LayoutNode, type Recipe, RecipeError } from "./recipe";

const RAIL_PX = 54;
export const VIEWS = "views";
export const WORKSPACE = "workspace";
const MOVED_TO_WORKSPACE = ["children", "divider", "gap", "padding", "resizable"];
const MAX_VIEW_KEYS = 9;

export type RailView = { id: string; label: string; icon: string; key?: string };
export type Place = "first" | "last" | { after: string };
export type View = { id: string; label: string; icon: string; mod?: string; props?: Record<string, unknown> };

export function railViews(layout: LayoutNode): RailView[] {
  const content = findNode(layout, "rail").content as LayoutNode;
  return (content.props as { views: RailView[] }).views;
}

function put<T extends { id: string }>(list: T[], item: T, place: Place): void {
  if (place === "first") list.unshift(item);
  else if (place === "last") list.push(item);
  else {
    const at = list.findIndex((one) => one.id === place.after);
    if (at === -1) throw new RecipeError(`${item.id} goes after ${place.after}, which is not there`);
    list.splice(at + 1, 0, item);
  }
}

export function addView(layout: LayoutNode, { id, label, icon, mod = id, props = {} }: View, place: Place = "last"): void {
  const content = (role: string) => ({ mod, props: { role, ...props } });
  const column: LayoutNode = {
    id,
    type: "column",
    gap: GAP,
    resizable: false,
    children: [
      { id: `${id}-bar`, type: "block", size: { px: BAND_PX }, window_drag: true, content: content("bar") },
      { id: `${id}-body`, type: "block", content: content("body") },
    ],
  };
  put(findNode(layout, VIEWS).children as LayoutNode[], column, place);
  put(railViews(layout), { id, label, icon }, place);
}

export function addWorker(layout: LayoutNode, id: string, content: Record<string, unknown>): void {
  layout.floating = [...((layout.floating as LayoutNode[] | undefined) ?? []), { id, content, edge: "left", align: "end" }];
}

export const rail: Recipe = {
  name: "rail",
  mods: [{ name: "rail", from: "repo" }],
  apply({ layout, keys }) {
    keys["cmd-shift-j"] = { mod: "rail", command: "waiting" };
    const workspace: LayoutNode = { id: WORKSPACE, type: layout.type };
    for (const field of MOVED_TO_WORKSPACE) {
      if (field in layout) {
        workspace[field] = layout[field];
        delete layout[field];
      }
    }
    Object.assign(layout, {
      type: "row",
      resizable: false,
      children: [
        {
          id: "rail",
          type: "block",
          size: { px: RAIL_PX },
          content: { mod: "rail", props: { views: [{ id: WORKSPACE, label: "Workspace", icon: "terminal" }] } },
        },
        { id: VIEWS, type: "stack", active: WORKSPACE, children: [workspace] },
      ],
    });
  },
};

export const railKeys: Recipe = {
  name: "rail-keys",
  mods: [],
  apply({ layout, keys }) {
    const views = railViews(layout);
    const children = ((findNode(layout, VIEWS).children as LayoutNode[] | undefined) ?? []).map((child) => child.id);
    if (views.length > MAX_VIEW_KEYS) throw new RecipeError(`the rail has ${views.length} views, and keys go up to ${MAX_VIEW_KEYS}`);
    views.forEach((view, index) => {
      if (!children.includes(view.id)) throw new RecipeError(`the rail shows ${view.id}, which ${VIEWS} does not have`);
      view.key = `ctrl-cmd-${index + 1}`;
      keys[view.key] = { command: "layout.select", args: { stack: VIEWS, child: view.id } };
    });
  },
};
