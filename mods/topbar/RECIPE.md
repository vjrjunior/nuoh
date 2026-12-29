# Top bar

The `nuoh` layout's frame and top bar. The window sits on a dark gradient with every block 8px apart and 8px from the edges, and a 46px band along the top holds the macOS window buttons over the rail, the shown space with its branch over the sidebar, the tabs and panel buttons over the panes, and the space's machine at the right. Herdr's brand block, sidebar footer and status bar are gone: the rail and this bar do what they did.

![Top bar](preview.png)

## What you see

- **The window** is a vertical gradient from `#181818` at the top to `#0D0D0D` at the bottom, with 8px of it around and between every block.
- **The band,** 46px tall, 8px down from the window's top:
  - **over the rail,** 54px: empty, with the macOS window buttons at `[18, 24]`;
  - **the title,** over the sidebar and as wide as it, 12px in from its left: a 28px borderless fold button (14px `panel-left` in `muted`), then 10px apart the space's avatar (28px, 8px corners, its first letter in bold 12px white on the space's color, `#22a99a` before it has one), its name in 17px semibold `foreground` cut with an ellipsis, and the branch as the kit's `tag` with `git-branch`, at most 140px wide, the whole branch in its tooltip. With the sidebar folded under 160px, only the fold button shows, centered;
  - **the arrows,** the first 58px over the panes: Back and Forward ([`mods/navigation/RECIPE.md`](../navigation/RECIPE.md));
  - **the tabs,** after them: 32px pills with 9px corners, 12px sides and 13px text; the active one on `raised` with a 1px `border` `#232323` line, the others with no fill and their name in `muted`. Then `+` and the panel group, described in [`mods/pane-header/RECIPE.md`](../pane-header/RECIPE.md), whose buttons are the kit's `segment`, the design system's Segment: 28px with 8px corners and 7px sides around a 14px icon in `muted` (Files `file-text`, Changes `git-compare`, Graph `git-graph`, Ports `radio`), their names beside them at 12.5px with 10px sides as `Settings › Look › Panel names` says, on `foreground + "14"` in `foreground`, medium, while their panel shows and on `foreground + "0A"` under the pointer;
  - **the machine pill,** at the right end of a 160px slot, 10px from the window's edge: the kit's `pill` with `monitor` (`server` for another machine), `This computer` or the machine's name, and a `chevron-down`.
- **Under the band,** the rail card ([`mods/rail/RECIPE.md`](../rail/RECIPE.md)); the sidebar with Spaces and Agents as two cards 8px apart ([`mods/spaces-tree/RECIPE.md`](../spaces-tree/RECIPE.md), [`mods/agent-list/RECIPE.md`](../agent-list/RECIPE.md)), on `surface` with 14px corners, a 1px `#FFFFFF12` line and the gradient between and around them; and the panes as cards ([`mods/pane-header/RECIPE.md`](../pane-header/RECIPE.md)). Between the sidebar and the panes, and between the two cards, a 1px line shows only while the pointer is over the boundary, in `accent`.

## How it behaves

- The title follows the shown space. The branch is the focused pane's when that pane is in the shown space, else the space's own; a space outside git shows no chip.
- The fold button folds an open sidebar to 44px, keeping its width in shared `sidebar.width.nuoh` (the layout's name after the dot; the old `sidebar.width` is read when that one is missing), and opens a folded one to that width (268px if none). It also writes `sidebar.collapsed`, as Herdr's sidebar button does. Its tooltip says `Collapse sidebar` or `Expand sidebar`.
- With `Settings › Look › Sidebar button` on Hide, the button runs `layout.hide` on `sidebar` instead, and says `Hide sidebar`. The sidebar's band goes with it, so nuoh's copy of `tabs` starts its bar with a 26px `Show sidebar` button (Herdr's `sidebar.svg`) while `sidebar` is hidden, which runs `layout.show`; `layout.toggle:sidebar` (`cmd-b` here) works either way.
- `Settings › Look › Panel names` says when a panel button, an extra's included, shows its name beside its icon: never on Icons, the default; while the tab bar is at least 900px wide at the person's zoom on When there's room; always on Always. Its tooltip names it in all three, and a change shows at once.
- The machine pill opens the machines menu, a 250px popup of the top bar itself (`role: "machines"`): `This computer` and each other machine (`monitor` or `server`, what it needs on the right, an `accent` check on the shown space's), then under a line `Add machine…` (`mod.open` of Herdr's `machine-add`) and `Manage machines…` (`app.settings { section: "machines" }`). Picking a machine selects its first space, or runs `space.new { machine }` when it has none. The pill's tooltip says `Machines`; under the pointer it turns `raised` with a `foreground + "24"` line and its text in `foreground`.
- Dragging the band, the title, the tab bar's empty space or the machine slot moves the window, and a double-click maximizes it. The fold button, the tabs, the panel buttons and the machine pill stop the press.
- No agent status shows here: the rail's Workspace tile and the Agents card carry it.

## Built from

- **`recipes/frame.ts`** (`nuoh-frame`, after the rail, the extras and the rail's keys):
  - the root `row` gets `background: { gradient: ["#181818", "#0D0D0D"], angle: 180 }`, `padding: 8`, `gap: 8`, `traffic_lights: [18, 24]` and no divider;
  - `rail` goes into `rail-column`, a 54px `column` with `resizable: false` and `gap: 8`: `lights` (a 46px `block`, `window_drag`, `topbar` with `role: "lights"`) over the `rail` card (`surface`, the 1px line, `radius: 16`, `shadow: "md"`);
  - `workspace` gets `gap: 8` and `divider: { width: 1, color: "#00000000", hover: "accent" }`;
  - `sidebar` hands its `chrome` background to `sidebar-lists`, gets `gap: 8`, and opens with `space-title` (a 46px `block`, `window_drag`, `topbar` with `role: "title"`);
  - `work` gets `gap: 8`; `tabs` moves into `work-top`, a 46px `row` with `window_drag` and `resizable: false`, between `navigation` (a 58px `block`, `window_drag`) and `machine` (a 160px `block`, `window_drag`, `topbar` with `role: "machine"`); `work-body` loses its padding;
  - the `main` block gets `background: "canvas"`, and its pane frame `corners` of 13px on `canvas` in place of the skeleton's `radius`, `border: { width: 1, color: "#FFFFFF12" }`, `focus: { width: 1, color: "#FFC799B3" }` and `focus_lone: false` ([`mods/pane-header/RECIPE.md`](../pane-header/RECIPE.md));
  - in nuoh's copy of `tabs`, the bar loses its `chrome` fill, its bottom line and the room it kept for the window buttons; tabs grow to 32px with 9px corners and only the active one is filled and lined; a zoomed tab shows Herdr's `unzoom.svg` in `accent` after its name instead of a `Z`, and its `×` says `Close tab`; Herdr's `panelButton` becomes the kit's `segment` (imported with `kitImport` after Herdr's `gpui-kit` import; the generator installs the kit beside the copy) with Herdr's own click, Files' and Changes' icons become the kit's `file-text` and `git-compare`, and the buttons name themselves in a tooltip, and beside their icon while `showPanelNames`, declared near the top of `render` from `layoutOptions().panel_names` (which the copy's `herdr` import gains), is true: on `always`, or on `room` while the bar is at least 900px wide (`this.roomy`, from the bar's `on_size_change` at the person's zoom); an extra's button in the group reads the same flag; where the system draws no window buttons, they are Herdr's `win-min`, `win-max` or `win-restore` and `win-close` icons, with `Minimize`, `Maximize` or `Restore` and `Close`. `recipes/cards.ts` gives `+` the tooltip `New tab`.
- **`recipes/cards.ts`** (`nuoh-cards`, last) takes the `chrome` fill off `sidebar-lists`, gives it `gap: 8` and the same hidden divider, and makes `spaces` and `agents` cards (`surface`, the 1px line, `radius: 14`, `shadow: "md"`) with Herdr's equal weights and `min: 90`.
- **`mods/topbar/`**: `main.js` draws the three roles, and the machines menu as a fourth, with the kit's `avatar`, `iconButton`, `tag`, `pill` and `menuItem`, the space's color from `lib/space-colors.js`; `logic.js` picks the role, the shown space, its branch and machine, the width key, the button's tooltip, the menu's machines and its height, and the fold's next width; `lib/layout-tree.js` reads the sidebar's width and whether it is folded; `lib/machines.js` reads `hc machine ls` for the menu. `recipes/options.ts` declares `sidebar_button` (`fold` or `hide`, `fold` by default) and `panel_names` (`icons`, `room` or `always`, `icons` by default), and `recipes/frame.ts` writes `Show sidebar` into nuoh's copy of `tabs`. It reads `props()`, `layout()`, `layoutOptions()`, `machines()`, `spaces()`, `focused()`, `panes()` and `shared("space.colors")`, runs `layout.resize`, `layout.hide`, `space.select`, `space.new`, `app.settings` and `mod.open`, runs `hc machine ls --json` when the menu opens, and reads no files.

## Watch out

- `traffic_lights` is in window pixels and doesn't follow the zoom, while the band does: above zoom 1 the buttons sit a few pixels above the band's middle.
- The sidebar folds to 44px on every system, and Herdr's 76px on macOS isn't needed: the window buttons sit over the rail. 44px is too narrow for the avatar next to the fold button.
- The extras run before the frame and patch the same copy of `tabs`, so the frame anchors on Herdr's own text, which no extra rewrites, and adds `segment` to a kit import an extra already wrote rather than importing it again, which would be a syntax error.
- The frame replaces Herdr's `panelButton` from `` h_flex().id(`panel-${id}`) `` through its `.on_click(`, so a change to the button's look in a Herdr release doesn't stop the build, but a child or handler Herdr adds between them is dropped: read the copy's `panelButton` after a Herdr update.
- The cards' limits are in [`mods/pane-header/RECIPE.md`](../pane-header/RECIPE.md).

## Done when

- `bun run apply-layout` installs `nuoh-topbar`, and `herdr-app status` shows no errors.
- The window shows the gradient, the rail card, the band with the window buttons over the rail, the title, the tabs and the machine pill, and the Spaces and Agents cards with the gradient around them and no sidebar fill behind.
- Dragging the line between the two cards resizes them, and it lights up in `accent` under the pointer.
- Switching spaces changes the avatar, the name and the branch chip.
- The fold button folds the sidebar to 44px and opens it to its width again.
- The machine pill opens the machines menu, and picking a machine shows its space; the panel buttons open and close Files, Changes, Graph and Ports.
- With Sidebar button on Hide, the button hides the sidebar and `Show sidebar` at the tab bar's start brings it back.
- Panel names on Icons shows the panel buttons' icons alone; on When there's room their names show in a wide window and go in a narrow one; on Always they show in both.
- Dragging the band moves the window; pressing its buttons doesn't.
