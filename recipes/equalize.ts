import { equalizePanes, evenWeights, layoutRequest, onMachine, panesIn, READ_LAYOUT, READ_MS, treeOf } from "../lib/equalize.js";
import { type Copy, exact, herdrImport, type Recipe } from "./recipe";

const ZOOM = '              ["Zoom", "pane.zoom", { pane: tg.pane }],';
const CLOSING = "    closeOverlay(props()?.overlay);\n";
const MENU_ICON = "function menuIcon(command, args) {";
const CLASS = "export default class ";
const FUNCTIONS = [onMachine, layoutRequest, treeOf, panesIn, evenWeights, equalizePanes];
const KIT = 'const EQUALIZE_KIT = { name: "kit" };';
const SEVERAL = "panes().filter((other) => other.tab === panes().find((own) => own.pane === tg.pane)?.tab).length > 1";
const READ = `(request) => exec("sh", ["-c", ${JSON.stringify(READ_LAYOUT)}, "sh", request], { timeout: ${READ_MS} }).then((result) => result.stdout)`;
const RUN = `cx.spawn(async () => { await equalizePanes({ panes, run, notify, read: ${READ} }, it[2].pane); closeOverlay(props()?.overlay); })`;
const MENU = { width: 240, height: 440 };

export const equalize: Recipe = {
  name: "equalize",
  mods: [{ name: "menu", from: "mods" }],
  apply({ copies }) {
    const menu = copies.menu as Copy;
    menu.meta.overlay = { ...(menu.meta.overlay as object | undefined), ...MENU };
    herdrImport(menu, ["notify"]);
    exact(menu, ZOOM, `${ZOOM}\n              ...(${SEVERAL} ? [["Equalize panes", "equalize-panes", { pane: tg.pane }]] : []),`);
    exact(menu, CLOSING, `    if (it[1] === "equalize-panes") return ${RUN};\n${CLOSING}`);
    exact(menu, CLASS, `${KIT}\n\n${FUNCTIONS.map(String).join("\n\n")}\n\n${CLASS}`);
    exact(menu, MENU_ICON, `${MENU_ICON}\n  if (command === "equalize-panes") return \`mods/\${EQUALIZE_KIT.name}/icons/columns-2.svg\`;`);
  },
};
