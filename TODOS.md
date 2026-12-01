# TODOS

## Apply

### Find why the kit's check is interrupted during apply

**What:** Find why `bun run apply-layout` sometimes fails with `herdr-app check` on `nuoh-kit` reported as "interrupted" partway through the gallery, and make apply pass the first time.

**Why:** Two sessions on 2026-11-30 and 2026-12-01 saw it: three failed applies in a row in one, one in the other, each time right after a change to the kit. The next apply passed, so a live check can run against the previous build without anyone noticing.

**Context:** The same kit passes `herdr-app check` alone in about 0.6 s, and all 20 mods pass together through the same Bun `xargs` path in about 3 s. The failure stops at a different gallery entry (`barButton` once). Look at how apply runs the checks in parallel, their timeout, and whether Herdr's hot reload of the kit's folder races the check.

**Effort:** S
**Priority:** P2
**Depends on:** Nothing

## Markdown

### Review a plan in the Markdown viewer and hand back the diff

**What:** First, a Source mode in `mods/markdown/` that saves with `writeTextFile(path, text, expected)` and shows a conflict bar (`Keep mine`, `Take the file's`) when the file changed on disk. Then a script an agent runs in the background: it opens a file in the viewer with a **Done** button and, on the click, prints the `diff -u` of what the person changed, which the agent reads as comments.

**Why:** Plans wait in `docs/` and are approved in the chat. Editing the plan where it shows and handing the diff back keeps the review on the file.

**Context:** The viewer reads with `readTextFile` and watches the folder with `watchFolder`; `EditorState` with `language: "markdown"` is the editor (guide › UI). The script reaches the window with `herdr-app do`. Editing block by block and tables as a grid come later.

**Effort:** M, then L
**Priority:** P3
**Depends on:** Nothing

### Color code blocks and show the source in the Markdown viewer

**What:** Draw each fenced code block of `mods/markdown/` as a read-only code view with the theme's colors and a Copy button, and add a Formatted · Source switch to the header.

**Why:** Plans and specs carry code, and `TextView.markdown` draws it as plain text with no way to copy one block.

**Context:** Split the text at fences and draw the parts in a column: `TextView.markdown` for prose, `EditorState` + `Editor` for code, sized by line count since an editor doesn't size itself. `EditorState.new` can't run in `render`. Text can't then be selected across a code block.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

### Draw Mermaid diagrams in the Markdown viewer

**What:** Draw ` ```mermaid ` blocks as diagrams in `mods/markdown/` instead of showing their source.

**Why:** Plans and specs use Mermaid for flows, and the pane shows them as code.

**Context:** `TextView.markdown` shows a ` ```mermaid ` block as code. Drawing it needs a renderer in the mod that turns the diagram into an SVG under `data/<copy>/`, the only place `image()` loads from, cached by the block's text.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

## Canvas

### Draw by hand on a canvas

**What:** A Pen tool (`P`) in `mods/canvas/` that draws a free stroke, kept so other editors still open the board.

**Why:** A quick circle or underline is the one mark the Canvas view can't make; Workflows' notes have ink.

**Context:** JSON Canvas 1.0 has no paths, and a node type of our own would break the file in other editors. Options: a stroke saved as an SVG file beside the board and shown as a file node, or a `styleAttributes`-like key on a bare text node that other editors ignore. `lib/canvas/geometry.js` has no `simplify` yet; Workflows keeps its own in `mods/workflows/canvas.js`.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

### Export a canvas as a picture, and paste an image onto it

**What:** `Export PNG` and `Export SVG` in the Canvas band, and a paste of an image from the clipboard that saves it beside the board and adds it as a file node.

**Why:** A board goes into a PR or a chat as a picture, and a screenshot is often what a board starts from.

**Context:** `herdr-app shot` captures the whole window, not one block; an SVG export can be written from the board's own geometry (`sceneOf`, `edgeRoute`, `arrowHead`). A file node of an image needs the card to show the image (`image()` reads from `~/.config/herdr-app`, as Workflows' results do). `terminal.paste_image` shows how Herdr reads clipboard images.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

## Files

### Show a space on another machine in Files

**What:** List the folders and the git state of a space on another machine in `mods/files/`, and open its files, as Herdr's own Files does.

**Why:** Files says `Files on <machine> isn't supported yet` for such a space, where Herdr's Files shows it.

**Context:** `exec`, `readTextFile` and `hc` take `{ on: space.machine }`. `watchFolder` is local only, so a remote tree needs the 10-second timer alone. A Markdown file there needs the viewer to read with `on` too (`props.on`). No machine is set up here to check it against.

**Effort:** M
**Priority:** P3
**Depends on:** A second machine in `hc machine ls`

### Change files from Files

**What:** New file, New folder, Rename, Duplicate and Move to Trash in the Files row menu, and dragging a row onto a folder to move it.

**Why:** Files only reads; changing a file means a terminal or another app.

**Context:** `mods/files/menu.js` lists the items from `menuItems` in `logic.js`. A name needs a field in the mod's own popup (Herdr's `prompt` can't hand text back to a mod). Moving to the Trash on macOS is `osascript`, or `trash` where installed.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

### Search inside files from Files

**What:** A second mode for the Files filter that lists the lines holding the text, under each file, and opens a Markdown file or the code view at that line.

**Why:** The filter finds names only.

**Context:** `git grep -n -I --untracked` in a repository, bounded like the name list (`MATCHES`). The code view has no way to scroll to a line from a mod yet; the row could open the file and show the line number.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

### Pick Files' icon by the language of a file

**What:** Give a file the icon of the language an editor would detect for it where the name alone picks another, as a workflow YAML in `.github/workflows` gets the GitHub Actions icon.

**Why:** Files picks icons by name and extension only, so those files show the plain language's icon.

**Context:** The icon package's `languageIds` table maps language ids to icons; the ids come from an editor's language rules (extensions, file names, first lines), which aren't in the package. A handful of path patterns would cover the common cases.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

## Spaces

### Mark merged and local-only worktrees, and clean up the merged ones

**What:** In the Spaces tree, mark the worktrees already merged, squash merges included (`git merge-tree` against the default branch), and the local-only ones (no upstream, with commits of their own). A `Clean up merged` entry in a repository's menu removes only what loses nothing, confirmed by a second click.

**Why:** Worktrees pile up and are removed one at a time, with nothing saying which are safe to drop.

**Context:** `mods/spaces-tree/tree.js` already reads ahead and behind from `git for-each-ref`. Removing a worktree that another space still shows deletes the folder under both, so look for other spaces on the checkout first. The second-click button goes in the kit, since `Delete folder` would use it too. Runs `git merge-tree`, `git rev-list` and `git worktree remove`.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

### Link the main checkout's ignored folders into a new worktree

**What:** After a worktree is made, link `node_modules` and each folder listed in the main checkout's `.worktreelinks` into it, only when the folder exists, the path is free and git ignores the path as a file; remove the links before Remove worktree. For Herdr's New worktree (a recipe over a copy of `worktree`) and the worktree step of `/herdr-feature`.

**Why:** A new worktree starts without the main checkout's ignored folders: `docs/` exists only there, which is why plans are read by absolute path.

**Context:** `.gitignore` has `docs/`, which doesn't ignore a symlink (git sees it as a file), so it would become `/docs`. If this lands, the rule in `AGENTS.md` › Worktrees about `docs/` by absolute path changes with it. Runs `ln -s` and `git check-ignore`.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

### Group the Spaces tree's spaces by machine

**What:** Give the Spaces tree a header per machine once a space lives on another one, as Herdr's `spaces` has: the machine's name and state, its `+`, the `hc machine login <name>` line with Copy for one that needs a login, and Connect for one that was rebuilt.

**Why:** The tree lists a space on another machine as a loose row with nothing saying where it runs, and it reads no git for it. Someone who adds a machine loses what Herdr's own sidebar shows them.

**Context:** `current()` in `mods/spaces-tree/main.js` skips spaces whose `machine` is set, so they get no repository and no worktrees. Herdr's `mods/spaces/main.js` is the prior art: it reads `hc machine ls --json`, runs git with `exec(..., { on })`, groups rows by machine and keeps the folded machines in `localStorage`. Folders hold repositories by their git common dir, which is only unique per machine.

**Effort:** L
**Priority:** P3
**Depends on:** A second machine in `hc machine ls` to check it against

## Agents

### Tell a stuck agent from one that waits

**What:** Leave out of the Agents list's stuck mark an agent whose turn waits on its sub-agents, and mark a working agent that reports no step when its screen stops changing.

**Why:** The time turns `blocked` after 15 minutes on one step, which a Claude running a long background review also does, and an agent with no `msg` in its report is never marked at all.

**Context:** The step and its stamp are in `mods/agent-list/logic.js` (`stepOf`, `trackSteps`, `activity`). A parent's live sub-agents are in `terminals()` by `parent`; a Claude that waits says so in its `msg`. Claude Code's spinner shows a clock and a token count, and a clock that keeps going with the tokens standing still is a stuck agent: that needs a screen read (`hc read`), so it should only run for a row already quiet for 3 minutes.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

### Find the session of a Claude with its own config folder

**What:** Read a Claude's session in `Claude session…` (`mods/agent-actions/`), Move tab and Comeback when it runs with `CLAUDE_CONFIG_DIR`, from that folder's `sessions/` and `projects/` instead of `~/.claude/`.

**Why:** Such a Claude keeps its session files elsewhere, so the popup says `Couldn't find this Claude's session file.` and Move tab can't resume it.

**Context:** `sessionsFolder`, `sessionFile`, `transcriptFile` and `findTranscript` in `lib/claude.js` take the home folder and add `.claude`. The variable is in the Claude's environment, which `hc get` doesn't show: `ps eww -o command= -p <pid>` on macOS, `/proc/<pid>/environ` on Linux.

**Effort:** S
**Priority:** P3
**Depends on:** Nothing

### Fork a Codex session from the terminal menu

**What:** A `Codex session…` item for a terminal running Codex, with `Copy session ID`, `Copy resume command` (`codex resume <id>`) and `Fork into new tab` (`codex fork <id>`), in `mods/agent-actions/` beside `Claude session…`.

**Why:** `Claude session…` covers Claude Code only, and Codex has the same commands.

**Context:** Codex keeps its sessions under `~/.codex/sessions/<yyyy>/<mm>/<dd>/rollout-*-<id>.jsonl`, with no file per process as Claude has, so the session is the newest rollout whose `cwd` is the terminal's folder. The menu patch in `recipes/agent-actions.ts` shows the item by `program.key`.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

## Ports

### List the ports that listen, with the pane that runs each

**What:** A panel that lists who listens on a TCP port, with its folder, its age and the pane that runs it (found through the shell's process tree), an orphan as `No pane runs it`, and Stop: SIGTERM on a second click, SIGKILL after.

**Why:** A dev server left running holds its port, and finding which pane started it means `lsof` and `ps` by hand.

**Context:** Runs `lsof`, `ps` and `kill`, polling only while the panel shows. A panel goes in `panel-body` with a button in the tab bar, as `git-graph-panel` adds Graph.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

## nuoh frame

### Inset nuoh's terminal well

**What:** Draw the sketch's terminal well in `nuoh`'s panes: the terminal 6px inside the card under the header, with 10px corners and a `#FFFFFF0A` line, faded to 0.6 without focus.

**Why:** Herdr 0.1.18's pane frame has no inset, so the terminal runs from the header to the card's line, square at the bottom where the card is round.

**Context:** `recipes/cards.ts` (`nuoh-cards`) sets the pane frame; `mods/pane-header/RECIPE.md` › Watch out says what the frame can't do. The guide's frame has `gap`, `radius`, `background`, `border`, `focus`, `veil`, `header` and `lone`; it ignores any other field without an error, and doesn't clip the terminal to its `radius`. Check each Herdr release's guide for an inset or padding on the pane frame.

**Effort:** S
**Priority:** P3
**Depends on:** A pane frame field in Herdr that insets the terminal

## Publish

### Publish comeback on herdr.dev

**What:** Publish `mods/comeback/` as a community mod: a public repo or folder in Herdr's format with `mods/comeback/`, its `RECIPE.md` and a `preview.png`, and the `herdr-mod` topic.

**Why:** Comeback stands on its own, with no hooks, on macOS and Linux, so it is useful outside nuoh.

**Context:** `RECIPE.md` is written. The mod imports `lib/claude.js` and `lib/paths.js`, so the package needs them copied in and the imports changed to `./`, as `apply-layout` does. Missing: the package folder; `mods/comeback/preview.png` is drawn on the sketch's Previews page. The install step asks people to add a floating block to a cloned layout.

**Effort:** S
**Priority:** P3
**Depends on:** Nothing

### Publish on herdr.dev

**What:** Add a command that writes one build into a package folder in Herdr's format, and publish it with the `herdr-layout` topic.

**Why:** The repo follows the community's conventions, but its mods are generated on the machine, so it can't be installed with `cp`.

**Context:** `INSTALL.md` already lets an agent install the repo from a prompt, by cloning it and running `apply-layout`; a package would add herdr.dev's listing and a `cp` install. The build must drop the local `repo` and `bun` props of `nuoh-sync`, and leave out anything that comes from the local config. Herdr's code is Apache-2.0, so a package with copies of it needs a `NOTICE`. `preview.png` needs a window with no private data, such as an isolated demo home.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing
