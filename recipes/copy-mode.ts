import { type Copy, exact, type Recipe } from "./recipe";

const PANE_ITEMS = "      const inTab = panes().some((pane) => pane.pane === tg.pane);\n      return [";
const WORKTREE = '    else if (it[1] === "worktree")';
const ICON = 'command === "worktree" || command === "move-tab" ? "git-branch"';
export const COPY_KEY = "ctrl-cmd-c";

export const copyMode: Recipe = {
  name: "copy-mode",
  mods: [
    { name: "copy-mode", from: "repo" },
    { name: "menu", from: "mods" },
  ],
  apply({ copies, keys }) {
    const menu = copies.menu as Copy;
    exact(menu, PANE_ITEMS, `${PANE_ITEMS}\n        ...(term ? [["Copy mode", "copy-mode", { terminal: term.address }]] : []),`);
    exact(menu, WORKTREE, `    else if (it[1] === "copy-mode") { run("pane.focus", { terminal: it[2].terminal }); run("mod.open", { name: "copy-mode" }); }\n${WORKTREE}`);
    exact(menu, ICON, `command === "copy-mode" ? "files" : ${ICON}`);
    keys[COPY_KEY] = "copy-mode";
  },
};
