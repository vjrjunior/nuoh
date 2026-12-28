import { DESK, PANE_CORNER } from "./frame";
import { findNode, type LayoutNode, type Recipe } from "./recipe";

export const TITLE = "nuoh";

const CUT = { radii: [PANE_CORNER, PANE_CORNER, PANE_CORNER, PANE_CORNER], outside: DESK };

export const PANE_GAPS = {
  kind: "choice",
  label: "Pane gaps",
  description: "Space between split panes. Off joins them in one card, split by a line.",
  default: "8",
  choices: [
    { value: "off", label: "Off" },
    { value: "4", label: "4" },
    { value: "8", label: "8" },
    { value: "12", label: "12" },
  ],
  set: {
    off: {
      sheet: { corners: CUT },
      main: { background: "border", content: { pane: { gap: 1, corners: null, border: { width: 1, color: "surface" } } } },
    },
    "4": { main: { content: { pane: { gap: 4 } } } },
    "12": { main: { content: { pane: { gap: 12 } } } },
  },
};

export const SIDEBAR_BUTTON = {
  kind: "choice",
  label: "Sidebar button",
  description: "Fold Spaces and Agents to a rail, or hide them. Show sidebar in the tab row brings them back.",
  default: "fold",
  choices: [
    { value: "fold", label: "Fold to rail" },
    { value: "hide", label: "Hide" },
  ],
};

export const PANEL_NAMES = {
  kind: "choice",
  label: "Panel names",
  description: "The panel buttons in the tab row (Files, Changes, Graph, Ports): the icon alone, its name too while the row is at least 900px wide, or always. A tooltip names each either way.",
  default: "icons",
  choices: [
    { value: "icons", label: "Icons" },
    { value: "room", label: "When there's room" },
    { value: "always", label: "Always" },
  ],
};

export const SPACE_MARKS = {
  kind: "choice",
  label: "Space marks",
  description: "A color dot, or a colored square with the first letter. A leading emoji is the mark in both.",
  default: "letter",
  choices: [
    { value: "color", label: "Color" },
    { value: "letter", label: "Letter" },
  ],
};

export const HELPERS = {
  kind: "choice",
  label: "Helpers",
  description: "Whether an agent's helpers start shown or folded. A helper that needs you always shows.",
  default: "shown",
  choices: [
    { value: "shown", label: "Shown" },
    { value: "folded", label: "Folded" },
  ],
};

export const USAGE_LIMITS = {
  kind: "choice",
  label: "Usage limits",
  description: "Where to show how much of the Claude and Codex limits is used. Off also silences their notices.",
  default: "agents",
  choices: [
    { value: "agents", label: "Agents card" },
    { value: "rail", label: "Rail" },
    { value: "off", label: "Off" },
  ],
};

export const nuohOptions: Recipe = {
  name: "nuoh-options",
  mods: [],
  apply({ layout }) {
    findNode(layout, "sheet");
    findNode(layout, "main");
    layout.title = TITLE;
    layout.options = { ...((layout.options as Record<string, unknown> | undefined) ?? {}), pane_gaps: PANE_GAPS, sidebar_button: SIDEBAR_BUTTON, panel_names: PANEL_NAMES, space_marks: SPACE_MARKS, helpers: HELPERS, usage_limits: USAGE_LIMITS } as LayoutNode;
  },
};
