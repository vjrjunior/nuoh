# TODOS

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

## Spaces

### Mark merged and local-only worktrees, and clean up the merged ones

**What:** In the Spaces tree, mark the worktrees already merged, squash merges included (`git merge-tree` against the default branch), and the local-only ones (no upstream, with commits of their own). A `Clean up merged` entry in a repository's menu removes only what loses nothing, confirmed by a second click.

**Why:** Worktrees pile up and are removed one at a time, with nothing saying which are safe to drop.

**Context:** `mods/spaces-tree/tree.js` already reads ahead and behind from `git for-each-ref`. Removing a worktree that another space still shows deletes the folder under both, so look for other spaces on the checkout first. The second-click button goes in the kit, since `Delete folder` would use it too. Runs `git merge-tree`, `git rev-list` and `git worktree remove`.

**Effort:** M
**Priority:** P3
**Depends on:** Nothing

## nuoh frame

### Inset nuoh's terminal well

**What:** Draw the sketch's terminal well in `nuoh`'s panes: the terminal 6px inside the card under the header, with 10px corners and a `#FFFFFF0A` line, faded to 0.6 without focus.

**Why:** The pane is now cut to round corners with the terminal inside them (Herdr's pane `corners`), but the frame still has no inset, so the terminal runs from the header to the card's line instead of sitting in a well.

**Context:** `recipes/frame.ts` and `recipes/cards.ts` set the pane frame; `mods/pane-header/RECIPE.md` › Watch out says what the frame can't do. The guide's frame has `gap`, `background`, `border`, `focus`, `veil`, `header`, `lone`, `focus_lone` and `corners`, and no inset or padding. Check each Herdr release's guide for one.

**Effort:** S
**Priority:** P3
**Depends on:** A pane frame field in Herdr that insets the terminal
