import { type Copy, exact, type Recipe } from "./recipe";

const CLOSE_PANE = '        ...(inTab ? [["Close pane", "pane.close", { pane: tg.pane }]] : []),';
const CLOSE_TAB = '        ["Close", "tab.close", { id: tg.id }],';
const RUN = "    else run(it[1], it[2]);";
const MENU_ICON = "function menuIcon(command, args) {";
const SESSION = { width: 300, height: 184 };
const REVIEW = { width: 300, height: 320 };
const CLAUDE = 'term?.program?.key === "claude" && !term.address.includes("/")';
const CODEX = 'term?.program?.key === "codex" && !term.address.includes("/")';
const PANE_ITEMS = "      const inTab = panes().some((pane) => pane.pane === tg.pane);\n      return [";
const ANSWER =
  '        ...(term?.status === "blocked" ? [["Approve", "terminal.send_key", { keys: "enter", terminal: term.address }], ["Interrupt", "terminal.send_key", { keys: "escape", terminal: term.address }]] : []),';

const popup = (command: string, action: string, size: { width: number; height: number }) =>
  `    else if (it[1] === "${command}") openOverlay({ mod: "agent-actions", kind: "popup", width: ${size.width}, height: ${size.height}, props: { ...it[2], action: "${action}" } });\n`;

export const agentActions: Recipe = {
  name: "agent-actions",
  mods: [
    { name: "agent-actions", from: "repo" },
    { name: "menu", from: "mods" },
  ],
  apply({ copies }) {
    const menu = copies.menu as Copy;
    exact(menu, PANE_ITEMS, `${PANE_ITEMS}\n${ANSWER}`);
    exact(
      menu,
      CLOSE_PANE,
      `        ...(${CLAUDE} ? [["Claude session…", "agent-session", { terminal: term.address, pane: tg.pane }]] : []),\n        ...(${CODEX} ? [["Codex session…", "agent-codex", { terminal: term.address, pane: tg.pane }]] : []),\n${CLOSE_PANE}`,
    );
    exact(menu, CLOSE_TAB, `        ["Review with…", "agent-review", { tab: tg.id, space: tg.space }],\n${CLOSE_TAB}`);
    exact(menu, RUN, `${popup("agent-session", "session", SESSION)}${popup("agent-codex", "codex", SESSION)}${popup("agent-review", "review", REVIEW)}${RUN}`);
    exact(
      menu,
      MENU_ICON,
      `${MENU_ICON}\n  if (command === "terminal.send_key") return args?.keys === "enter" ? "mods/workspace-chrome/check.svg" : "mods/workspace-chrome/x.svg";\n  if (command === "agent-session" || command === "agent-codex") return "mods/workspace-chrome/terminal.svg";\n  if (command === "agent-review") return "mods/workspace-chrome/git-branch.svg";`,
    );
  },
};
