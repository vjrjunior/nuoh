# TODOS

## Files

### Show a space on another machine in Files

**What:** List the folders and the git state of a space on another machine in `mods/files/`, and open its files, as Herdr's own Files does.

**Why:** Files says `Files on <machine> isn't supported yet` for such a space, where Herdr's Files shows it.

**Context:** `exec`, `readTextFile` and `hc` take `{ on: space.machine }`. `watchFolder` is local only, so a remote tree needs the 10-second timer alone. A Markdown file there needs the viewer to read with `on` too (`props.on`). No machine is set up here to check it against.

**Effort:** M
**Priority:** P3
**Depends on:** A second machine in `hc machine ls`

## nuoh frame

### Inset nuoh's terminal well

**What:** Draw the sketch's terminal well in `nuoh`'s panes: the terminal 6px inside the card under the header, with 10px corners and a `#FFFFFF0A` line, faded to 0.6 without focus.

**Why:** The pane is now cut to round corners with the terminal inside them (Herdr's pane `corners`), but the frame still has no inset, so the terminal runs from the header to the card's line instead of sitting in a well.

**Context:** `recipes/frame.ts` and `recipes/cards.ts` set the pane frame; `mods/pane-header/RECIPE.md` › Watch out says what the frame can't do. The guide's frame has `gap`, `background`, `border`, `focus`, `veil`, `header`, `lone`, `focus_lone` and `corners`, and no inset or padding. Check each Herdr release's guide for one.

**Effort:** S
**Priority:** P3
**Depends on:** A pane frame field in Herdr that insets the terminal
