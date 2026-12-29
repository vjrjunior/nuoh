# Rail

The `nuoh` layout's rail: a column of icons on the window's left edge that swaps the whole window between views. Search opens the command palette, Workspace shows Herdr's window in nuoh's frame (Spaces, Agents, tabs, panels), [Workflows](../workflows/RECIPE.md) shows the workflows canvas, [Canvas](../canvas/RECIPE.md) the repositories' boards, a view an extra adds shows its own mod full size, and Settings opens Herdr's Settings. The Workspace tile carries the most urgent agent's status, the Settings tile an accent dot while an app update waits for a restart, `cmd-shift-j` goes to the next agent waiting on the person, and focusing a tab from anywhere else brings the Workspace back.

![Rail](preview.png)

## What you see

- **The rail,** a card 54px wide on `surface` `#161616`, with 16px corners, a 1px `#FFFFFF12` line and a `md` shadow, under the 46px band that holds the macOS window buttons ([`mods/topbar/RECIPE.md`](../topbar/RECIPE.md)).
  - A column of the kit's `railTile`s, the design system's Rail tile, centered, 6px apart, 7px from the card's top and bottom: **Search** (`search`), a 24 x 1px `border` line with 4px above and below, one tile per view in the rail's order (Workspace is `terminal`, then Workflows `route` and Canvas `shapes`; a view an extra adds brings a kit icon's name, `layers` when it names none), an empty stretch, and **Settings** (`settings`).
  - The tile of the view on screen sits on a faint `foreground` fill with a faint `foreground` line and its icon in `foreground`; the others have their icon in `muted` `#A0A0A0`, and on hover sit on a fainter fill with the icon in `foreground`.
- **The Workspace badge,** the tile's dot with a `surface` ring at its top-right corner: `blocked` `#FF8080` when an agent needs the person, else `done` `#99FFE4` when one finished, else `working` `#FFC799` when one works; no dot while every agent is idle, or there are none. It shows whichever view is on screen.
- **The update dot** on Settings: the same 13px dot in `accent` `#FFC799`, ringed in `surface`, while an update of the app is downloaded and waits for a restart (`updates().app.ready`). The tooltip then reads `Settings · Update 0.1.19 ready  ⌘,`. A waiting herdr-core update lights nothing.
- **The usage tile,** `gauge`, above Settings, on `Settings › Look › Usage limits` › `Rail`: a dot in `working` from 75% of a limit and in `blocked` from 90%, the tooltip `Claude 8% · Codex 0%`, and a click that opens every limit ([Usage limits](../usage/RECIPE.md)).
- **Tooltips:** a tile's name and, two spaces after, the key bound to it: `Workspace  ⌃⌘1`, `Search  ⌘⇧P`, `Settings  ⌘,`. Other systems spell the keys out (`Ctrl+Cmd+1`).
- **`Nobody is waiting`,** an info toast for 2 s, when `cmd-shift-j` finds no agent waiting.
- **The views,** right of the rail, 8px from it: the Workspace is Herdr's window in nuoh's frame; Workflows, Canvas and a view an extra adds fill the whole area with their mod, a 46px bar over a body, from the window's top.

## How it behaves

- **Picking a view:** a click on its tile, or its key, runs `layout.select` on the `views` stack. The keys follow the rail's order: the first view gets `ctrl-cmd-1`, the next `ctrl-cmd-2`, up to 9, so the Workspace is `ctrl-cmd-1`, Workflows `ctrl-cmd-2` and Canvas `ctrl-cmd-3` unless an extra puts a view in front of them. Herdr keeps the choice across restarts, as it keeps any stack's.
- **Search** runs `mod.open` of `nuoh-palette`, nuoh's copy of Herdr's palette, which also lists the keys of `keys.json`'s `layout:nuoh` section. **Settings** runs `app.settings`, Herdr's own Settings; with an update waiting, `app.settings {section: "updates"}`, which opens it on Updates, where the restart button is.
- **Right-clicking Settings** opens the rail's own popup, 240px wide at the pointer on `popover` with 5px padding, one kit `menuItem` per row: `Settings` (`settings`, runs `app.settings`), `Check for updates` (`refresh-cw`, `app.check_updates`) or, with an update waiting, `Restart to update to 0.1.19` (`app.update`), and `Restart Herdr` (`rotate-cw`, `app.restart`, which saves the layout and starts the window again while the terminals keep running). The first row starts selected; ↑ ↓ move, wrapping, Enter runs, Escape closes. The palette names the same two commands `Check for updates` and `Restart Herdr`, under App.
- **Back to the Workspace:** the rail remembers the focused space, tab and pane. When they change while another view is on screen (a notification clicked, `agent.next`, the palette going to a tab, a view's mod opening a tab), it selects the Workspace. It doesn't when the pane that had the focus closed, when no pane has the focus, or when its own tile changed the view: a click takes the focus as it is then.
- **The next agent waiting:** `cmd-shift-j`, or `Next agent waiting on you` in the palette, goes to an agent that waits on the person, in any space: the `blocked` ones first, then the `done` ones, each group the one waiting longest first. When the focused terminal is one of them, it goes to the one after, wrapping at the end, so each press moves on; a `done` agent turns `idle` once looked at and leaves the list by itself. It shows the Workspace if another view is on screen, then runs `pane.focus` on the agent's pane, or `terminal.peek` for a sub-agent with no pane. With nobody waiting, a toast says `Nobody is waiting`.
- A press on a tile never drags the window.

## Built from

- **`recipes/rail.ts`**:
  - `rail`, run after the recipes in `OWN` (`recipes/order.ts`) and before the extras: the root `row` keeps every field only the root reads (`titlebar`, `traffic_lights`, `background`, `floating`, `theme`, ...), moves its `type`, `children`, `divider` and any `gap`, `padding` and `resizable` into `workspace`, and gets `resizable: false` and two children: `rail`, a 54px `block` with `content: { mod: "rail", props: { views: [{ id: "workspace", label: "Workspace", icon: "terminal" }] } }`, and `views`, a `stack` with `active: "workspace"` and `workspace` as its first child.
  - `rail` also binds `cmd-shift-j` to `nuoh-rail.waiting` in `layout:nuoh` (written in the recipe as `{ mod: "rail", command: "waiting" }`, which the generator prefixes).
  - `rail-keys`, run after the extras: gives each entry of the rail's `views`, in order, `key: "ctrl-cmd-<n>"` and binds that key to `{ "command": "layout.select", "args": { "stack": "views", "child": <id> } }` in `layout:nuoh`.
- **Adding a view,** this repo's or an extra's: `addView(layout, { id, label, icon, props }, place)` from `recipes/rail.ts` puts the view's column in the `views` stack and its `{ id, label, icon }` in the rail's `views`, at the same place. With `"first"` it becomes the first view and takes `ctrl-cmd-1`; the stack's `active` stays `workspace`.
- **The card:** `nuoh-frame` (`recipes/frame.ts`) puts `rail` in `rail-column` under the band and gives it the card's fill, line, `radius: 16` and shadow. The mod paints no fill of its own.
- **`mods/rail/`**: `main.js` draws the tiles with the kit's `railTile`, and waits on `nextCommand()` for `waiting`; `logic.js` reads the views from the props and holds the shown view, the badge, when to go back to the Workspace; `lib/waiting.js` orders the agents waiting (`waitingOrder`, `nextWaiting`), `lib/key-label.js` writes the keys in the tooltips, `lib/layout-tree.js` finds the `views` stack and its shown view (`activeView`), and `lib/agent-since.js` gives how long each agent has been in its state (`ageOf`: Herdr's `since`, else the rail's own stamp from `track`, kept in its `localStorage` under `changed`), as the Agents list does. `mod.json`'s `palette` entry runs `rail.waiting`, which the generator names `nuoh-rail.waiting`. `updateReady` and `settingsLabel` give the update's version and the Settings tooltip. It reads `props()`, `layout()`, `focused()`, `panes()`, `agents()`, `keys()`, `updates()`, `layoutOptions()`, `shared("usage.state")` and `window()`, runs `layout.select`, `mod.open`, `app.settings`, `app.check_updates`, `app.update`, `app.restart`, `pane.focus` and `terminal.peek`, opens itself as a popup with `role: "settings-menu"` (which starts no `nextCommand()` loop), posts `notify`, and runs no programs and reads no files.

## Watch out

- `render` decides the return to the Workspace and may run `layout.select` from there, as Herdr's tab bar runs `layout.show` from its `render`. It never calls `setShared`.
- The badge is the most urgent status of all of `agents()`, not only the shown space's.
- The update dot needs no timer: `updates()` is live data, and the rail redraws when it changes. It follows `app.ready` only, as Herdr's own sidebar footer does; a build from source never has one.
- `nuoh-rail.waiting` reaches the rail because the rail is always on screen; the Agents list, hidden while another view shows, couldn't take a key. The time is Herdr's `since` when it has one; only an agent without it (an older core on another machine) counts from when the rail first saw it.
- The tiles stay 7px from the card's ends because a node's radius doesn't clip its mod ([`mods/pane-header/RECIPE.md`](../pane-header/RECIPE.md) lists the cards' limits).
- `ctrl-cmd-<n>` takes those keys from the terminal program while `nuoh` shows.
- A right-click on a tile also fires its `on_click`: the rail notes the right press and ignores a click within 600 ms (`RIGHT_CLICK_MS`), so the menu doesn't open Settings behind it.
- A view the `views` stack doesn't have fails the build (`the rail shows <id>, which views does not have`), and so do more than 9 views.

## Done when

- `bun run apply-layout` installs `layouts/nuoh.json` with `rail-column` (holding `rail`) and `views` as the root's children, and `nuoh-rail` among the mods.
- The rail shows Search, every view in order and Settings, the shown view's tile selected; Search opens the palette and Settings opens Herdr's Settings.
- With a view from an extra, its key shows it full size and the Workspace's key brings the Workspace back.
- With another view on screen, clicking a notification or pressing `agent.next`'s key shows the Workspace with that agent focused.
- An agent waiting for the person puts a `blocked` dot on the Workspace tile.
- With an app update downloaded, Settings carries an `accent` dot, its tooltip names the version, and a click opens Settings › Updates.
- A right-click on Settings opens the menu without opening Settings; `Restart Herdr` restarts the window and the terminals are still there after it.
- With a `blocked` and a `done` agent in two spaces, `cmd-shift-j` focuses the `blocked` one, then the `done` one; with nobody waiting it shows `Nobody is waiting`.
