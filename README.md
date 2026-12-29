# nuoh

nuoh is a layout for [Herdr](https://herdr.dev)'s desktop app, herdr-app: Herdr's window, with its spaces, agents, tabs and panels, behind a rail of views on the left, every block a card on a dark gradient. It comes with the VJR theme, a dark palette of three hues (peach, mint and red) over a gray ladder, generated from one file for herdr-app and Ghostty. The layout is built on your machine from the Herdr you have installed, and builds itself again when Herdr updates.

## Install

Paste this into Claude Code, or any coding agent with a shell, on the machine that runs herdr-app:

```
Install the nuoh layout for herdr-app by following https://github.com/vjrjunior/nuoh/blob/main/INSTALL.md
```

[`INSTALL.md`](INSTALL.md) tells the agent what to check, what each mod runs and reads, and how to undo it. By hand, with [Bun](https://bun.sh) and a clone that stays where it is (the layout rebuilds from it):

```sh
bun run install-theme
bun run apply-layout
herdr-app do layout.switch '{"name":"nuoh"}'
```

`cmd-shift-l` switches layouts. `bun run uninstall-layout` removes everything `apply-layout` made and goes back to `main` if needed; it leaves the theme installed.

## What you get

- **The rail** ([recipe](mods/rail/RECIPE.md)) swaps the window between Search, the Workspace (Herdr's window), Workflows, Canvas, an extra's views and Settings, with a dot for the most urgent agent; a right-click on Settings restarts Herdr or checks for updates.
- **The top bar** ([recipe](mods/topbar/RECIPE.md)) holds the window buttons, the sidebar's fold, the shown space and branch, the tabs, the panel buttons and the space's machine.
- **Spaces** ([recipe](mods/spaces-tree/RECIPE.md)) shows each repository's main checkout with its worktrees under it, marks the merged and the local-only ones and cleans up the merged, in folders you name, color and pin.
- **Agents** ([recipe](mods/agent-list/RECIPE.md)) gives each agent a row with its space, program, status chip, how long it has been so and its title.
- **Panes** ([recipe](mods/pane-header/RECIPE.md)) are cards with a header for the program, title, status and folder, and the same header opens the **Files** ([recipe](mods/files/RECIPE.md)), **Changes** ([recipe](mods/changes/RECIPE.md)), Graph and **Ports** ([recipe](mods/ports/RECIPE.md)) panels; Files also walks its tree with the arrows, changes files (new, rename, duplicate, trash, drag into a folder) and finds text inside them, on this computer or on the space's machine, Changes stages by hunk and sends your notes on lines to the agent, and Ports lists who listens on a TCP port with the pane that runs it.
- **Checks** ([recipe](mods/checks/RECIPE.md)) tells you when the pull request of a branch open in Spaces fails its checks, and sends the error to the agent from Changes.
- **Back and Forward** ([recipe](mods/navigation/RECIPE.md)) retraces the tabs and views you went through, with the arrows before the tabs, `ctrl-cmd-left` and `ctrl-cmd-right` or the mouse's side buttons.
- **Go to** ([recipe](mods/go-to/RECIPE.md)) takes `cmd-p`: it opens on the agent waiting longest, shows what it asks, answers it there and goes to any agent, tab or space.
- **Usage limits** ([recipe](mods/usage/RECIPE.md)) shows how much of the Claude and Codex limits is used, under the Agents list or on the rail, and tells you at 75% and 90%.
- **Markdown** ([recipe](mods/markdown/RECIPE.md)) shows a `.md` file formatted, with its code blocks in color and a Copy button, or its source, in a pane beside the terminal, picked with `cmd-shift-o` or a Cmd-click; its Source edits and saves the file, and it reads a file on another machine too.
- **Go to file** ([recipe](mods/go-to-file/RECIPE.md)) opens a file by some of its name with `cmd-o`, or at its line with a Cmd-click on its path in a terminal.
- **Review** (`bun run review <file>`, [scripts](scripts/AGENTS.md#review-reviewts)) opens a plan in the Markdown viewer with a Done button and prints the `diff -u` of what you changed, for the agent that asked; `bun run review --changes [folder]` asks for notes on a repository's changes instead.
- **Places** ([recipe](mods/places/RECIPE.md)) keeps one folder per space, which you change from its menu, and asks where a new space starts.
- **Move tab** ([recipe](mods/move-tab/RECIPE.md)) sends a tab, and its Claude Code conversation, to another checkout of its repo.
- **New worktree** links the main checkout's `node_modules` and the folders its `.worktreelinks` lists into the new checkout, and Remove worktree takes the links away first ([recipe](RECIPE.md)).
- **Agent actions** ([recipe](mods/agent-actions/RECIPE.md)) adds `Claude session…` to a Claude's right-click menu and `Codex session…` to a Codex's, to copy its session or fork it, and `Review with…` to a tab's, to have another agent review the branch.
- **Equalize panes**, in a terminal's right-click menu, gives every pane of the tab its share of the room.
- **Copy mode** ([recipe](mods/copy-mode/RECIPE.md)) selects and copies terminal text from the keyboard, opened with `ctrl-cmd-c` or from a terminal's menu.
- **Comeback** ([recipe](mods/comeback/RECIPE.md)) gives each terminal that lost its Claude Code in a restart the same conversation back, with a toast once you look at the window.
- A Claude stopped by its usage limit or a provider error gets a toast that types `continue` there when the limit resets ([recipe](mods/comeback/RECIPE.md)).
- **Workflows** ([recipe](mods/workflows/RECIPE.md)) draws and runs graphs of agent, command, condition, approval and output steps, started by hand or by a trigger.
- **Canvas** ([recipe](mods/canvas/RECIPE.md)) draws the repositories' `.canvas` files, JSON Canvas boards of notes, shapes, arrows, frames, files and links that agents read and write too; `Export` saves a board as SVG or PNG beside it, and `⌘V` pastes a screenshot onto it.

## Keys

`nuoh` adds these to Herdr's own keys, in the `layout:nuoh` section of `keys.json`:

| Key | Does |
|---|---|
| `ctrl-cmd-1` … `ctrl-cmd-9` | shows the rail's views, in its order |
| `cmd-shift-p` | opens nuoh's command palette, which lists these keys too |
| `cmd-p` | opens Go to, on the agent waiting longest |
| `ctrl-cmd-left`, `ctrl-cmd-right` | go back and forward through the places you were |
| `cmd-o` | opens Go to file over the focused pane's repository |
| `cmd-shift-o` | lists the Markdown files of the focused terminal and its repository |
| `cmd-shift-r` | opens the Review tab of the focused pane's repository |
| `cmd-shift-m` | opens Move to… for the focused tab |
| `cmd-shift-j` | goes to the next agent waiting on you, blocked ones first |
| `ctrl-cmd-c` | opens Copy mode in the focused terminal |

`apply-layout` rewrites the section on every run, taking the palette's key and Go to's from whichever keys `global` binds to `app.palette` and Herdr's picker; the others change in `recipes/`. `ctrl-alt-shift-escape` always goes back to Herdr's own layout.

## Theme and palette

To use only the theme, copy `themes/vjr.json` to `~/.config/herdr-app/themes/` and pick `vjr` in **Settings › Look**; in Ghostty, copy `targets/ghostty/VJR` to `~/.config/ghostty/themes/` and set `theme = VJR`. Both are generated from `palette/vjr.toml`, the only source, and committed, so there is nothing to `bun install`. `bun run build` regenerates them, `bun run install-theme` and `bun run uninstall-theme` put them in the apps and take them out (keeping what was there in `~/.local/state/vjr-herdr/backups/`), `bun run watch` does both on every save of the palette, and `bun test` runs the tests ([`scripts/AGENTS.md`](scripts/AGENTS.md#the-theme-buildts-installts-watchts)).

## Local config

`~/.config/vjr-herdr/config.json` holds what is yours and stays out of this repo; `XDG_CONFIG_HOME` moves the folder, `VJR_HERDR_CONFIG` names another file, and `bun run apply-layout` reads it again.

```json
{ "editor": { "name": "Zed", "argv": ["zed"] }, "extras": ["~/code/my-herdr-extras"] }
```

`editor` is what the Markdown viewer, the Files menu and Go to file open a file with (without it, its own app, and the Files panel for Go to file); `extras` are folders of your own recipes and mods, with the contract in [`recipes/AGENTS.md`](recipes/AGENTS.md#extras).

## License

[MIT](LICENSE). Code and icons adopted whole keep their own license file in their folder: `mods/git-graph/`, `kit/icons/` and `kit/file-icons/`.
