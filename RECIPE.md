# nuoh

Herdr's own window, its spaces, agents, tabs and panels, behind a rail of views on the window's left edge, every block a card on a dark gradient, in the VJR palette: near-black cards, a gray ladder and a peach accent. Spaces shows each repository with all its worktrees as a tree, the side panel adds a git Graph and a Ports list beside Files and Changes, Workflows draws triggers, agents, commands, conditions, approvals and outputs as a graph on a canvas and runs it, Canvas draws the repositories' JSON Canvas boards, and an extra can add whole views to the rail.

![nuoh](layouts/nuoh.svg)

## What you see

Left to right, at zoom 1. Every block sits 8px from the next and from the window's edges, on a vertical gradient from `#181818` to `#0D0D0D`, with no system title bar.

- **The rail column,** 54px: a 46px band with the macOS window buttons at `[18, 24]`, then the rail, a card on `surface` `#161616` with 16px corners, a 1px `#FFFFFF12` line and a `md` shadow. It holds 40px tiles: Search, a line, one tile per view (Workspace first), and Settings at the foot.
- **The views,** the rest of the window, showing one view at a time. **Workspace**, the first, is Herdr's window:
  - **The sidebar,** 268px (44 to 480): a 46px title band (the fold button, the shown space's avatar, name and branch), then the Spaces card over the Agents card, equal heights, each at least 90px, both on `surface` with 14px corners, the `#FFFFFF12` line and a `md` shadow.
  - **The work column:** a 46px band with the tabs (32px pills, the active one on `raised` `#1C1C1C` with a `border` `#232323` line), `+` right after them, the panel buttons in one group at the right, each the kit's `segment` (28px with 8px corners, a 14px `file-text`, `git-compare`, `git-graph` or `radio` icon in `muted`, on `foreground + "14"` while its panel shows), and a 160px slot with the machine pill. Under it, the panes: cards on `surface` cut to 13px corners on `canvas`, the `#FFFFFF12` line, `#FFC799B3` on the focused one while the tab is split, 8px apart, a 42px header on each with the folder and its branch, a pane alone in its tab framed too, the panes the tab hasn't selected veiled at 0.4. A full-screen program that paints its screen paints its card to the edge and its header, and the active tab when it is alone or zoomed.
  - **Settings › Look** shows the layout as `nuoh`, with **Pane gaps**: Off joins a tab's panes in one card cut to 13px, split by 1px `border` lines; 4, 8 (the default) and 12 keep them that far apart as cards.
  - **The side panel,** 368px (280 to 900), hidden at start: a card like the panes holding Files, Changes, Graph or Ports 1px in, inside its line. Each panel opens with the panes' 42px header (its icon in a 24px tile, its name, one chip, the folder and branch in `dim`, its buttons and an `x` that closes the panel), then a filter bar where it filters (Files, Graph), then its body on `background` `#101010`, flush to the line, its bottom corners on the card's curve ([`mods/pane-header/RECIPE.md`](mods/pane-header/RECIPE.md)).
  - Between the sidebar and the work column, and between the two sidebar cards, a 1px line shows only under the pointer, in `accent` `#FFC799`.
- **Workflows,** the second view, fills the views area from the window's top: a 46px band with the workflow's name and its run, then one card with the workflow as a canvas of nodes and connections ([`workflows`](mods/workflows/RECIPE.md)).
- **Canvas,** the third view, fills it the same way: a 46px band with the board's name, then one card with the board's notes, shapes, arrows, frames, files and links ([`canvas`](mods/canvas/RECIPE.md)).
- A view an extra adds fills the views area with its own mod, from the window's top.
- **Terminals:** text `#DBDBDB` on `#101010`, cursor `#FFC799`, selection `#332B24`, `terminal_padding` `[14, 12]` as Herdr's. Fonts are the person's settings, else Herdr's (JetBrains Mono 14, Geist).
- **Theme:** `vjr` in dark mode and Herdr's `paper` in light. Other colors: `raised` `#1C1C1C`, `selected` `#232323`, `hover` `#282828`, `input` `#343434`, `foreground` `#FFFFFF`, `muted` `#A0A0A0`, `unknown` `#707070`, `dim` `#505050`.
- Herdr's brand row, the sidebar's footer and the status bar are gone: search and Settings are on the rail, the fold button and the space in the title band, Add machine on the machine pill, the agent count in the Agents card.

## How it behaves

- **Agent statuses**, the same everywhere: working in `#FFC799` (`Working`), blocked in `#FF8080` (`Needs you`), done in `#99FFE4` (`Done`, until someone looks), idle in `#505050` with no chip. The rail's Workspace tile carries a dot in the most urgent agent's status, the Agents card counts `N needs you`, each pane's header shows its agent's chip, and each space's row in Spaces its status.
- **Views:** a click on a tile, or `ctrl-cmd-<n>` (1 to 9, in the rail's order), runs `layout.select` on the `views` stack; Herdr keeps the choice across restarts. Search opens nuoh's palette, a 620 x 410 popup 60px from the top that lists the `layout:nuoh` keys beside the `global` ones and names `Check for updates` and `Restart Herdr`; Settings runs `app.settings`, and its right-click menu offers Settings, Check for updates and Restart Herdr ([rail](mods/rail/RECIPE.md)).
- **Back to the Workspace:** when the focused space, tab or pane changes while another view shows (a notification clicked, `agent.next`, the palette), the rail selects `workspace`. A pane that closes on its own, or a click on the rail's own tile, doesn't.
- **Panels:** the Files, Changes, Graph and Ports buttons show their panel, or hide it when it shows, and each space remembers its panels, as in Herdr's layout. Once opened, the Graph keeps running while its panel is closed, but its 15-second re-read (a folder of repositories, a space on another machine) waits until it shows again. Changes stages by hunk, compares a whole branch and sends notes on lines to an agent ([Changes](mods/changes/RECIPE.md)). When the checks of an open branch's pull request fail, a toast says so and Changes shows the error ([Checks](mods/checks/RECIPE.md)). Ports reads `lsof` and `ps` only while its panel shows and the window is visible.
- **The window** moves by dragging either band or the tab bar's free space, and a double-click maximizes it. The fold button folds the sidebar to 44px and opens it again; below 160px the sidebar cards draw their narrow rails.
- `cmd-n` opens New space, which asks for the folder first, and `cmd-t` opens a tab in the space's own folder ([Places](mods/places/RECIPE.md)); `cmd-p` opens [Go to](mods/go-to/RECIPE.md) on the agent waiting longest, `ctrl-cmd-left` and `ctrl-cmd-right` go [back and forward](mods/navigation/RECIPE.md) through the places the person went, `cmd-o` opens [Go to file](mods/go-to-file/RECIPE.md), `cmd-shift-r` the [Review tab](mods/changes/RECIPE.md) of the focused repository, `cmd-shift-o` the Markdown picker, `cmd-shift-m` the Move to… popup, `cmd-shift-j` the next agent waiting (blocked, then done, the longest waiting first) and `ctrl-cmd-c` [Copy mode](mods/copy-mode/RECIPE.md) in the focused terminal; a Cmd-click on a `.md` path in a terminal opens it in the Markdown viewer, on a `.canvas` path in the Canvas view, and on any other file's in the configured editor, at its line. A terminal's right-click menu has `Equalize panes` under `Zoom` in a tab with two panes or more: each side of every split gets room for the panes it holds, so one pane beside a stack of two gets a third, and a zoomed tab shows all its panes again. After a restart, Comeback resumes the Claude Code conversations the terminals lost.
- **New worktree** links `node_modules` and each path the main checkout's `.worktreelinks` lists into the new checkout before its space opens, when the main checkout has it, the checkout leaves the path free and git ignores it as a file; Remove worktree removes those links first, so the main checkout's folders stay.
- **After a Herdr update**, the layout builds itself again within seconds, or keeps the previous copies and shows a warning toast that says why.

## Built from

`scripts/generate-layout.ts` reads nuoh's own tree, `recipes/skeleton.json` (Herdr's default window as it was before Herdr redesigned it, without its brand, footer and status row), and copies of the mods the recipes name, runs the recipes on them, and names every copy `nuoh-<name>` for `scripts/layout.ts` to install. The tree it makes:

```
root                row, gradient, padding 8, gap 8
├─ rail-column      column, 54px
│  ├─ lights        block 46px, window_drag → topbar { role: "lights" }
│  └─ rail          block, the card → rail { views }
└─ views            stack, active "workspace"
   ├─ workspace     row, gap 8, hover-only divider
   │  ├─ sidebar    column, 268px (44 to 480), gap 8
   │  │  ├─ space-title    block 46px, window_drag → topbar { role: "title" }
   │  │  └─ sidebar-lists  column: spaces → spaces-tree, agents → agent-list
   │  └─ work       column, gap 8
   │     ├─ work-top       row 46px, window_drag: navigation 58px → navigation { role: "buttons" }, tabs → tabs, machine 160px → topbar { role: "machine" }
   │     └─ work-body      row, gap 8: sheet (column) › main → { tab: "active" }, header pane-header
   │                       panel (column, hidden) › panel-body (stack): files → files, changes → changes, graph → git-graph, ports → ports
   └─ workflows     column, gap 8: workflows-bar 46px, window_drag → workflows { role: "bar" }, workflows-body → workflows { role: "body" }
```

The root also keeps Herdr's `titlebar: "none"` and `terminal_padding`, gets `title: "nuoh"` and the `options` Settings › Look shows ([`recipes/options.ts`](recipes/options.ts)), gets `terminal_menu: "nuoh-menu"`, `link_handlers: ["nuoh-markdown", "nuoh-go-to-file", "nuoh-canvas"]`, `theme: { light: "paper", dark: "vjr" }`, `preview: "layouts/nuoh.svg"`, `cloned_from` and eight floating blocks that draw nothing: `changes-worker`, `checks-worker`, `places`, `comeback`, `move-tab` (the worker), `workflow-worker` and `sync`.

The recipes run in the order `recipes/order.ts` gives: this repo's own (`palette`, `kit`, `git-graph-panel`, `ports`, `changes`, `checks`, `usage`, `navigation`, `go-to`, `places`, `spaces-tree`, `comeback`, `markdown`, `move-tab`, `files`, `go-to-file`, `copy-mode`, `equalize`, `agent-actions`, `worktree-links`), `rail`, `workflows-view`, `canvas-view`, the extras, `rail-keys`, `nuoh-frame`, `nuoh-cards` and `nuoh-options`. [`recipes/AGENTS.md`](recipes/AGENTS.md) says what each one sees and leaves, and each mod's recipe what its own does. The `layout:nuoh` section of `keys.json` takes the key `global` binds to `app.palette` (as `mod.open:nuoh-palette`), the one it binds to `mod.open:picker` (as `mod.open:nuoh-go-to`), `ctrl-cmd-left` (`nuoh-navigation.back`), `ctrl-cmd-right` (`nuoh-navigation.forward`), `cmd-n` (`mod.open:nuoh-places`), `cmd-t` (`nuoh-places.tab`), `cmd-o` (`mod.open:nuoh-go-to-file`), `cmd-shift-o` (`mod.open:nuoh-markdown`), `cmd-shift-m` (`mod.open:nuoh-move-tab`), `cmd-shift-j` (`nuoh-rail.waiting`), `ctrl-cmd-c` (`mod.open:nuoh-copy-mode`), and `ctrl-cmd-<n>` as `{ "command": "layout.select", "args": { "stack": "views", "child": <view> } }`.

`nuoh-sync`, from `mods/sync/`, is the `sync` block, with `{ built, repo, bun }` in its props. When it starts and `updates().app.version` differs from `built`, it runs `<bun> scripts/layout.ts apply --herdr-version <version>` in `repo` with a 120 s timeout, and on a failure posts `nuoh stayed on <built>` with the first line of the error.

The art is `layouts/nuoh.svg`; the theme is `themes/vjr.json`, generated from `palette/vjr.toml`.

## Watch out

- `~/.config/herdr-app/layouts/nuoh.json` and `mods/nuoh-*` are generated: edit `recipes/` and `mods/`, then run `bun run apply-layout`.
- A Herdr update that changed the text a recipe anchors on stops the rebuild instead of breaking the window; more than 9 views, or a view the stack doesn't have, fails it too. [`recipes/AGENTS.md`](recipes/AGENTS.md) has the anchors, the shared copies and the order.
- `exec("bun")` fails inside the app, whose PATH doesn't reach `~/.bun/bin`, so the layout stores `bun`'s absolute path and the clone's; moving the clone needs a new `apply-layout`. `exec` gives up after 30 s unless told otherwise, and the rebuild alone allows `herdr-app check` 60 s, so `nuoh-sync` passes 120 s.
- An idle window has a budget of programs run in a minute, which `tests/idle-budget.test.ts` holds the Spaces tree, Checks, Usage limits, Comeback and Git Graph to; a change that reads more raises it there, on purpose.
- A block with `hidden: true` never starts its mod, so the eight workers float and render an empty `div()`. They run only while `nuoh` is on screen.
- A folder ignored only as a folder (`docs/`, `node_modules/`) isn't linked into a new worktree: git sees a link as a file and would list it as new. Ignore it as `/docs` or `node_modules`.
- The gradient and the card lines are hex values, so they stay dark under the light theme.
- The cards have limits a node's `radius` and Herdr's pane `corners` set; [`mods/pane-header/RECIPE.md`](mods/pane-header/RECIPE.md) › Watch out lists them.
- `traffic_lights` is in window pixels and doesn't follow the zoom, while the band does.
- `ctrl-cmd-<n>` takes those keys from terminal programs, in `nuoh` only. Keys are derived when `apply-layout` runs.
- Name a theme differently from a layout: `themes/vjr.json` would otherwise belong to a layout called `vjr`.

## Done when

- `bun run apply-layout` prints `applied`, and running it again prints `unchanged`.
- `herdr-app do layout.switch '{"name":"nuoh"}'` shows the layout, and `herdr-app status` lists no errors.
- `~/.config/herdr-app/layouts/nuoh.json` has `rail-column` and `views` as the root's children, `views` shows `workspace` and holds `workflows` after it, and no block uses Herdr's `sheet-*` mods.
- The `layout:nuoh` section of `keys.json` binds `ctrl-cmd-1` to `layout.select` of `workspace`, `ctrl-cmd-2` to `layout.select` of `workflows`, `ctrl-cmd-3` to `layout.select` of `canvas`, `ctrl-cmd-left` to `nuoh-navigation.back`, `ctrl-cmd-right` to `nuoh-navigation.forward`, `cmd-p` to `mod.open:nuoh-go-to`, `cmd-n` to `mod.open:nuoh-places`, `cmd-t` to `nuoh-places.tab`, `cmd-o` to `mod.open:nuoh-go-to-file`, `cmd-shift-o` to `mod.open:nuoh-markdown`, `cmd-shift-m` to `mod.open:nuoh-move-tab`, `cmd-shift-r` to `nuoh-changes.review`, `cmd-shift-j` to `nuoh-rail.waiting` and `ctrl-cmd-c` to `mod.open:nuoh-copy-mode`; a `mod:nuoh-workflows` section binds `cmd-d`, `cmd-a`, `cmd-g`, `cmd-shift-g`, `cmd-=`, `cmd-+` and `cmd--` to the canvas's own commands, and a `mod:nuoh-canvas` section binds `cmd-d`, `cmd-a`, `cmd-v`, `cmd-=`, `cmd-+` and `cmd--` to the board's own commands, and a `mod:nuoh-markdown` section binds `cmd-s` to `nuoh-markdown.save`.
- `herdr-app shot` shows the gradient, the rail card, the band with the window buttons, the Spaces and Agents cards, and the panes as cards with their header, the focused one lined in `#FFC799B3`.
- `herdr-app do layout.select '{"stack":"panel-body","child":"graph"}'` and then `herdr-app do layout.show '{"id":"panel"}'` show the focused repository's history in a card beside the panes, and the same with `"child":"ports"` lists the ports that listen.
- Changing `built` in the `sync` block's props to an older version brings it back to the installed version within seconds, with a line for it in `~/.local/state/vjr-herdr/layout.log`.
