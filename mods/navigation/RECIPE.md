# Back and Forward

Retraces the places the person went in the window: each tab, and each view of the rail, with the pane and the side panel left there. Two arrows start the tab bar, and a right-click on them lists the recent places.

![Back and Forward](preview.png)

## What you see

- **The arrows,** the first thing in the band over the panes, in a 58px slot before the tabs: the kit's 28px `iconButton` with `arrow-left` and `arrow-right` in `muted`, at 0.4 opacity in `dim` when there is nowhere to go. Their tooltips are `Back  ⌃⌘[` and `Forward  ⌃⌘]`.
- **Recent places,** a 320px popup on `popover` with 5px of padding: up to 12 of the kit's `menuItem` rows, the latest first. A tab reads `space › tab` with a dot in the space's color and its machine's name at the end; a view has its icon and name. A check marks where the person is. With none, `The places you go to show here.`

## How it behaves

- **A step** is another tab, another space or another view of the rail. Focusing another pane or opening another panel changes the step it is on, so going back finds the last ones used. A place shown for less than half a second, as when `ctrl-tab` is held down, isn't a step.
- **Back and Forward** work from the arrows, `ctrl-cmd-[` and `ctrl-cmd-]`, the mouse's side buttons, and `Go back` and `Go forward` in the palette. They select the view, the tab and the pane, then the panel 300 ms later, because Herdr puts back each space's own panel right after a switch. The panel stays as it is when the person has already moved on.
- **Going somewhere new after going back** drops the steps ahead. Closed tabs are passed over.
- **Recent places** opens with a right-click on either arrow, or `Recent places…` in the palette. The arrows and Enter, or a click, pick a row, which becomes a new step; Escape closes it. It starts on the first row that isn't the current place.
- **It is kept** across restarts: 100 steps and 40 recent places.

## Built from

- `mods/navigation/history.js`, pure: `placeNow` reads the place shown from the layout, the focus and the spaces; `follow` records it; `step` and `visit` say where to go; `stateOf` is what the arrows need; `save` and `load` keep it. A step in progress is held for up to 1.2 s (`HOLD_MS`), so the places passed on the way aren't recorded; a step left within `BRIEF_MS` (500 ms) is taken out again.
- `mods/navigation/main.js` draws three roles: `worker`, an invisible floating block that follows the window, waits on `nextCommand()` (`back`, `forward`, `visit:<place>`) and takes the side buttons with `on_window_mouse_up`; `buttons`, the arrows; and the popup.
- The worker publishes `navigation.state` (`{ back, forward, recent }`, ids only) from a timer, when it changes, and keeps the steps in its `localStorage` (`steps`). It runs `layout.select`, `layout.show`, `layout.hide`, `tab.select` and `pane.focus`, and no program.
- `recipes/navigation.ts` installs it, adds the worker and binds the keys; `nuoh-frame` puts the arrows in `work-top` with `addArrows`.
- `lib/layout-tree.js` finds the views, `lib/key-label.js` writes the keys, `lib/agent-title.js` names a tab as the tab bar does and `lib/space-colors.js` gives the dot.

## Watch out

- Only the worker writes the history: the popup and the arrows send it commands.
- Another view of the rail gets no `pane.focus`: focusing a pane makes the rail go back to the Workspace.
- A right-click also fires `on_click`; the arrow ignores the click that follows one.

## Done when

- `bun run apply-layout` installs `nuoh-navigation`, and `herdr-app status` shows no errors.
- After going from one tab to another in a second space, Back shows the first with its pane focused and its panel open, and Forward returns.
- Opening the Canvas view and pressing Back returns to the tab.
- Pressing Back twice quickly goes two steps.
- The mouse's side buttons do the same over a terminal.
- A right-click on an arrow lists the recent places, and picking one goes there.
