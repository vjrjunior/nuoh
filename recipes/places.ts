import { POPUP, TAB_REQUEST } from "../mods/places/logic.js";
import { addWorker } from "./rail";
import { type Copy, exact, type Recipe } from "./recipe";

const PLACES = 'const PLACES = { name: "places" };';
const TAB = "`${PLACES.name}.tab`";

const MENU_NEW_TAB = '        ["New tab", "tab.new", { space: tg.space }],';
const MENU_NEW_SPACE = '        ["New space", "space.new", {}],';
const SPACE_CLOSE = '        ["Close", "space.close", { id: tg.id }],';
const CHOSEN = "    closeOverlay(props()?.overlay);\n";
const MENU_ICON = "function menuIcon(command, args) {";
const SHORTCUT = "function shortcut(name, args) {";

const NEW_MENU_IMPORT = 'import { theme, spaces, panes, knownAgents, run, openOverlay, closeOverlay, props, window, keys, shared, setShared } from "herdr";';
const KEY_AGENT = 'run("tab.new", { name: agent.name, space: space?.id, argv: agent.run });';
const TERMINAL_ROW = '() => run("tab.new", { space: space?.id })';
const AGENT_ROW = '() => run("tab.new", { name: a.name, space: space?.id, argv: a.run })';
const SPACE_ROW = '() => run("space.new")';

const PALETTE_NAMED = "const NAMED = [";
const PALETTE_RUN = '      run(e.name, e.name === "layout.clone" && !e.args.name ? { name: shared("layout") ?? "main" } : e.args);';

export const places: Recipe = {
  name: "places",
  mods: [
    { name: "places", from: "repo" },
    { name: "menu", from: "mods" },
    { name: "new-menu", from: "mods" },
    { name: "palette", from: "frame" },
  ],
  apply({ copies, layout, keys }) {
    const menu = copies.menu as Copy;
    exact(menu, MENU_NEW_TAB, '        ["New tab", "places-tab", {}],');
    exact(menu, MENU_NEW_SPACE, '        ["New space", "places-new", {}],');
    exact(menu, SPACE_CLOSE, `        ["Change directory…", "places-space", { space: tg.id }],\n${SPACE_CLOSE}`);
    exact(
      menu,
      CHOSEN,
      `${CHOSEN}    if (it[1] === "places-tab") return run(${TAB});\n    if (it[1] === "places-new") return run("mod.open", PLACES);\n    if (it[1] === "places-space") return openOverlay({ mod: "places", kind: "popup", width: ${POPUP.width}, height: ${POPUP.height}, props: it[2] });\n`,
    );
    exact(
      menu,
      MENU_ICON,
      `${PLACES}\n\n${MENU_ICON}\n  if (command === "places-tab" || command === "places-new") return "mods/workspace-chrome/plus.svg";\n  if (command === "places-space") return "mods/workspace-chrome/folder.svg";`,
    );
    exact(
      menu,
      SHORTCUT,
      `${SHORTCUT}\n  if (name === "places-tab") return keys().find((b) => b.action === ${TAB})?.keys ?? "";\n  if (name === "places-new") return keys().find((b) => b.action === \`mod.open:\${PLACES.name}\`)?.keys ?? "";`,
    );

    const newMenu = copies["new-menu"] as Copy;
    exact(
      newMenu,
      NEW_MENU_IMPORT,
      `${NEW_MENU_IMPORT}\n\n${PLACES}\n\nfunction placesTab(args) {\n  setShared("${TAB_REQUEST}", { ...args, at: Date.now() });\n  run(${TAB});\n}`,
    );
    exact(newMenu, KEY_AGENT, "placesTab({ name: agent.name, space: space?.id, argv: agent.run });");
    exact(newMenu, TERMINAL_ROW, "() => placesTab({ space: space?.id })");
    exact(newMenu, AGENT_ROW, "() => placesTab({ name: a.name, space: space?.id, argv: a.run })");
    exact(newMenu, SPACE_ROW, '() => run("mod.open", PLACES)');

    const palette = copies.palette as Copy;
    exact(palette, PALETTE_NAMED, `${PLACES}\n\n${PALETTE_NAMED}`);
    exact(
      palette,
      PALETTE_RUN,
      `      if (e.name === "tab.new") run(${TAB});\n      else if (e.name === "space.new") run("mod.open", PLACES);\n      else ${PALETTE_RUN.trimStart()}`,
    );

    addWorker(layout, "places", { mod: "places", props: { role: "worker" } });
    keys["cmd-n"] = "places";
    keys["cmd-t"] = { mod: "places", command: "tab" };
  },
};
