# Canvas

A view on the rail, after Workflows, that draws the `.canvas` files of the spaces' repositories: notes, shapes, arrows with labels, frames, file cards and link cards on a board you pan and zoom. A board is a [JSON Canvas](https://jsoncanvas.org/spec/1.0/) 1.0 file in the repository, an open format, so an agent reads and writes it by hand and the view follows the file live.

![Canvas](preview.png)

## What you see

The view fills the views area from the window's top: a 46px band over the board, 8px apart. The kit draws every part; its gallery has their sizes and colors.

- **The band:** `viewTile` (`shapes`), a `pill` "All canvases · 3" that opens the list, the board's name (its file name without `.canvas`; a click renames it), and at the right `New canvas`, a small primary button.
- **The board,** a `viewCard` with the dot grid. Everything on it scales with the zoom:
  - **Text nodes:** a note is a `boardCard`, a rounded card with its Markdown (`TextView.markdown`, 13px at 100%), filled with its color's tint and lined in it, or `surface` and a faint line without one. A node with `styleAttributes.shape` `"circle"` is an ellipse and `"diamond"` a diamond, both painted with their fill and line, their text centred; `textAlign: "center"` centres a card's text, the rectangle shape. `border: "invisible"` is bare text, with no card.
  - **File nodes:** a `fileCard` with the file's type icon from the kit's file icons, its name and its folder. **Link nodes:** a `linkCard` with the kit's `link` icon, the host and the rest of the path.
  - **Group nodes:** a `groupBox` with the label at its top left, tinted with its color, drawn under every edge and card.
  - **Edges:** curves leaving and entering the sides they name, or the sides that face each other, in `muted` or their color; an arrowhead, 10px at 100%, where `toEnd` is `arrow` (the default) and `fromEnd` is `arrow`; the label in an `edgeLabel` at the middle.
  - **Colors:** `"1"` to `"6"` (red, orange, yellow, green, cyan, purple) are the theme's `ansi1`, `ansi1` mixed with `ansi3`, `ansi3`, `ansi2`, `ansi6` and `ansi5`, so a board reads in light and dark themes alike; a `#rrggbb` color is drawn as written.
- **`zoomBar`** at the bottom left: zoom out, the percentage (a click fits), zoom in, Fit and the minimap, which shows each node in its color.
- **The list,** a popup like the Workflows switcher: one group per checkout ("nuoh · repository", "nuoh · feat-canvas" for a worktree, then "recent"), each canvas with its path, the shown one lit, and `New canvas` at the bottom.
- **New canvas,** a popup: the name, the repositories to put it in (the shown space's first), and `Create`, which writes `.nuoh/canvas/<name>.canvas` there.
- **Without a canvas:** "No canvases yet" with `New canvas`. **A file that isn't JSON Canvas:** "flow.canvas can't be drawn" and its first problem ('node "a" has an unknown type "sticker"').

## How it behaves

- **Which boards:** every minute while the window shows, and after a board is made or renamed, the view asks git in each local space's folders (where its terminals are now, and where new ones start) for the repository (`rev-parse --show-toplevel --git-common-dir`), then lists `git ls-files -z --cached --others --exclude-standard -- '*.canvas'` and reads `.nuoh/canvas/`, which it lists even when git ignores it. The first board shows until one is picked; the pick is shared as `canvas.view`.
- **Moving around:** pan with two fingers, the middle button, a drag on the board, or Space and drag; zoom around the pointer with Cmd-scroll, a pinch, `⌘=` and `⌘-`, from 25% to 200%. Fit, the percentage and `⇧1` glide to the whole board. The camera is kept per board while the view lives.
- **Following the file:** the view watches the board's folder, and reads the file every 5 seconds too. A change from outside (an agent's write) shows at once and the camera stays where it is; until the person moves the camera, it frames the board again. A file that can't be read now keeps the last board and says why; a broken file is drawn again as soon as it parses.
- **Renaming:** the band's title writes the board under the new name's file in the same folder and removes the old one, refusing a name already taken.

## Built from

- **`recipes/canvas.ts`** (`canvas-view`, in `VIEWS` after `workflows-view`): `addView` puts the view after `workflows` with its tile (`shapes`); `modKeys` binds `cmd-=` and `cmd-+` to `zoom-in` and `cmd--` to `zoom-out`. `mod.json` is `{ "place": "none", "focusable": true }`.
- **`mods/canvas/`:** `main.js` picks one of four roles by `props.role`: `bar`, `body`, and the popups it opens on itself, `list` and `new`, which take their boards and repositories in their props. The view is one class built from parts: `data.js`, the repositories and the boards; `bar.js`, the band and renaming; `list.js` and `new-popup.js`, the popups; `body.js`, opening a board, following its file, the scene and its layers; `board.js`, the layers (nodes, edges with their arrowheads and labels, the zoom bar and minimap); `pointer.js`, the presses and the pan; `keys.js`, the keys and `nextCommand`; `state.js`, `canvas.view`. `logic.js` is pure: the format (`parseCanvas`, `checkCanvas`, `serializeCanvas`), the board's geometry (`sceneOf`, `edgeRoute`, `arrowHead`, `groupMembers`, `nodeAt`), shapes, and the list (`boardsOf`, `listGroups`, `newBoardFile`).
- **The board engine** in `lib/canvas/` ([`lib/AGENTS.md`](../../lib/AGENTS.md)), shared with Workflows: the camera, zoom, glide and minimap, pans, the document that follows the file, the grid, painted paths and polygons. `lib/paths.js` helps.
- **`herdr`:** `exec` (`git`), `readTextFile`, `writeTextFile`, `watchFolder`, `fs/promises` (`readdir`, `exists`, `mkdir`, `unlink`), `spaces`, `panes`, `focused`, `openOverlay`, `closeOverlay`, `notify`, `theme`, `settings`, `shared` and `setShared` (`canvas.view`), `nextCommand`, `window`, `checking`, `props`, and `localStorage` for the minimap.
- **It runs** `git` in the spaces' folders and reads and writes `.canvas` files there. It reaches no network.

## Watch out

- JSON Canvas has one card for text: a rectangle shape is a text node with its text centred, and the view reads the `styleAttributes` keys (`shape`, `border`, `textAlign`) that other editors write. Other shapes in those keys (pill, parallelogram) are drawn as cards.
- The view draws only the nodes within 160px of what shows, and an edge when one of its ends does or its box crosses the view; a 300-node board makes its scene in well under 20 ms.
- `paint_path` fills a polygon, so an ellipse is a 48-sided one. A painted shape is drawn in the board's own pixels: divide pointer positions by `settings().zoom`.
- A file card's path is relative to the repository's root, as JSON Canvas paths are relative to the vault; one outside a repository is relative to the board's folder.
- Only local spaces count: `writeTextFile` and `watchFolder` work here only. A popup starts no git read: its boards come in its props.

## Done when

- `bun run apply-layout` installs `nuoh-canvas`, the view after `workflows` and its tile on the rail, `ctrl-cmd-3` with no extra in front; `herdr-app status` lists no errors.
- With no `.canvas` in the spaces' repositories the board shows "No canvases yet"; `New canvas` › `Create` writes `.nuoh/canvas/<name>.canvas` with `{ "nodes": [], "edges": [] }` and shows it.
- A board with a group, a note, an ellipse, a diamond, a file, a link and labelled arrows draws each as above; a file another editor wrote comes back the same after a save.
- An agent's write to the open board shows within a second, the camera where the person left it.
- "flow.canvas can't be drawn" names the first problem of a file that isn't JSON Canvas.
