# TODOS

## nuoh frame

### Inset nuoh's terminal well

**What:** Draw the sketch's terminal well in `nuoh`'s panes: the terminal 6px inside the card under the header, with 10px corners and a `#FFFFFF0A` line, faded to 0.6 without focus.

**Why:** The pane is now cut to round corners with the terminal inside them (Herdr's pane `corners`), but the frame still has no inset, so the terminal runs from the header to the card's line instead of sitting in a well.

**Context:** `recipes/frame.ts` and `recipes/cards.ts` set the pane frame; `mods/pane-header/RECIPE.md` › Watch out says what the frame can't do. The guide's frame has `gap`, `background`, `border`, `focus`, `veil`, `header`, `lone`, `focus_lone` and `corners`, and no inset or padding. Check each Herdr release's guide for one.

**Effort:** S
**Priority:** P3
**Depends on:** A pane frame field in Herdr that insets the terminal
