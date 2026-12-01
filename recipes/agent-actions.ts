import { type Copy, exact, type Recipe } from "./recipe";

const CLOSE_PANE = '        ...(inTab ? [["Close pane", "pane.close", { pane: tg.pane }]] : []),';
const RUN = "    else run(it[1], it[2]);";
const MENU_ICON = "function menuIcon(command, args) {";
const SESSION = { width: 300, height: 184 };
const CLAUDE = 'term?.program?.key === "claude" && !term.address.includes("/")';

export const agentActions: Recipe = {
  name: "agent-actions",
  mods: [
    { name: "agent-actions", from: "repo" },
    { name: "menu", from: "mods" },
  ],
  apply({ copies }) {
    const menu = copies.menu as Copy;
    exact(menu, CLOSE_PANE, `        ...(${CLAUDE} ? [["Claude session…", "agent-session", { terminal: term.address, pane: tg.pane }]] : []),\n${CLOSE_PANE}`);
    exact(menu, RUN, `    else if (it[1] === "agent-session") openOverlay({ mod: "agent-actions", kind: "popup", width: ${SESSION.width}, height: ${SESSION.height}, props: { ...it[2], action: "session" } });\n${RUN}`);
    exact(menu, MENU_ICON, `${MENU_ICON}\n  if (command === "agent-session") return "mods/workspace-chrome/terminal.svg";`);
  },
};
