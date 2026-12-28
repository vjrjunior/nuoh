import { beforeEach, expect, test } from "bun:test";
import { byKey, herdr, type Node, svgs, texts } from "./app-mocks";

const { ICONS } = await import("../kit/kit.js");
const { default: Kit } = await import("../mods/kit/main.js");

beforeEach(() => {
  herdr.theme = () => new Proxy({}, { get: (_x, p) => (typeof p === "string" ? `t.${p}` : undefined) });
});

function render() {
  const kit = new Kit();
  kit.init();
  return kit.render({ notify() {} }) as Node;
}

test("the gallery shows every section", () => {
  const root = render();
  for (const id of ["buttons", "icon-buttons", "segments", "tags", "links", "chips", "status-chips", "pills", "program-icons", "avatars", "inputs", "card-headers", "pane-headers", "view-parts", "lines", "timeline", "checks", "lanes", "release", "usage", "empty", "last-click", "profile", "stats", "sidebar", "rows", "log", "diff", "board", "menu-items", "workflows-canvas", "surfaces", "run-popup", "dots", "steps", "icons"]) {
    expect(byKey(root, `kit-${id}`)).toBeDefined();
  }
});

test("the gallery draws every icon with its name", () => {
  const section = byKey(render(), "kit-icons");
  const drawn = svgs(section);
  for (const name of ICONS) {
    expect(drawn).toContain(`mods/kit/icons/${name}.svg`);
    expect(texts(section)).toContain(name);
  }
  expect(drawn).toHaveLength(ICONS.length);
});

test("the gallery shows the canvas's nodes in each state, its ports, bars and run pills", () => {
  const section = byKey(render(), "kit-workflows-canvas");
  for (const id of ["kit-node-idle", "kit-node-selected", "kit-node-running", "kit-node-done", "kit-node-failed", "kit-node-command", "kit-node-condition", "kit-node-approval", "kit-node-start", "kit-node-skipped", "kit-node-schedule", "kit-node-missed", "kit-node-webhook", "kit-node-event", "kit-node-file", "kit-node-notify", "kit-node-write", "kit-node-comment", "kit-port-under", "kit-toolbar", "kit-canvas-bar", "kit-zoom-bar", "kit-minimap", "kit-add-node", "kit-run-waiting"]) {
    expect(byKey(section, id)).toBeDefined();
  }
  expect(texts(section)).toContain("up to 3×");
});

test("the gallery shows the small segments and the code blocks", () => {
  const root = render();
  for (const id of ["kit-seg-small", "kit-seg-formatted", "kit-seg-source", "kit-code-blocks", "kit-code", "kit-code-copied", "kit-notice-bars", "kit-notice-conflict", "kit-notice-error"]) {
    expect(byKey(root, id)).toBeDefined();
  }
});

test("the gallery shows the two-click button at rest and armed, in both tones", () => {
  const section = byKey(render(), "kit-buttons");
  expect(texts(byKey(section, "kit-confirm"))).toEqual(["Stop"]);
  expect(texts(byKey(section, "kit-confirm-armed"))).toEqual(["Send SIGTERM"]);
  expect(texts(byKey(section, "kit-confirm-accent"))).toEqual(["Remove 2 worktrees"]);
});
