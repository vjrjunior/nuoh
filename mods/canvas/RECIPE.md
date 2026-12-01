# Canvas

A view on the rail, after Workflows, for the `.canvas` files of the spaces' repositories: you draw notes, shapes, arrows with labels, frames, file cards and link cards on a board you pan and zoom, and move, resize, connect, color and edit them. A board is a [JSON Canvas](https://jsoncanvas.org/spec/1.0/) 1.0 file in the repository, an open format, so an agent reads and writes it by hand and the view follows the file live.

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
- **`canvasBar`** at the bottom: Select `V`, Hand `H`, Note `N`, Text `T`, Shape `R` (its icon is the shape it draws: a square, a circle or a diamond), Arrow `A`, Frame `F` (`frame`), File `I` (`file-text`) and Link `L`. **`zoomBar`** at the bottom left: zoom out, the percentage (a click fits), zoom in, Fit and the minimap, which shows each node in its color.
- **Around the selection:** for one card, a `port` at the middle of each side to pull an arrow from, and a `cornerHandle` at each corner; above the selection, `boardToolbar`: no color and the six colors, for a text card the shape (rectangle, ellipse, diamond), `Duplicate` and `Delete`, which turns red on hover. The marquee and the alignment guides while dragging, a dashed accent curve while an arrow is pulled, and the outline of what a tool is drawing.
- **Notices,** top left: "The file changed outside while you were editing." with `Keep mine` and `Take the file's`; a failed save.
- **The list,** a popup like the Workflows switcher: one group per checkout ("nuoh · repository", "nuoh · feat-canvas" for a worktree, then "recent"), each canvas with its path, the shown one lit, and `New canvas` at the bottom.
- **New canvas,** a popup: the name, the repositories to put it in (the shown space's first), and `Create`, which writes `.nuoh/canvas/<name>.canvas` there.
- **Without a canvas:** "No canvases yet" with `New canvas`. **A file that isn't JSON Canvas:** "flow.canvas can't be drawn" and its first problem ('node "a" has an unknown type "sticker"').

## How it behaves

- **Which boards:** every minute while the window shows, and after a board is made or renamed, the view asks git in each local space's folders (where its terminals are now, and where new ones start) for the repository (`rev-parse --show-toplevel --git-common-dir`), then lists `git ls-files -z --cached --others --exclude-standard -- '*.canvas'` and reads `.nuoh/canvas/`, which it lists even when git ignores it. The first board shows until one is picked; the pick is shared as `canvas.view`.
- **Moving around:** pan with two fingers, the middle button, Hand, or Space and drag; zoom around the pointer with Cmd-scroll, a pinch, `⌘=` and `⌘-`, from 25% to 200%. Fit, the percentage and `⇧1` glide to the whole board. The camera is kept per board while the view lives.
- **Drawing:** Note, Text, Shape and Frame draw where you drag, or their own size where you click (a 260 by 140 note, a 480 by 320 frame), then go back to Select and let you type: a note, a shape or bare text opens its Markdown, a frame its label. `R` again cycles the shape between rectangle, ellipse and diamond. File asks for a file with the system's picker and keeps its path from the repository's root; Link asks for the address in the card. A double-click on the empty board adds a note.
- **Selecting and moving:** a click, a marquee (a frame only when it is all inside), Shift to add, `⌘A` for all. A drag moves the selection after 4px, snaps to 8px and to a guide when an edge or a centre lines up, and a frame takes the cards inside it along. A corner resizes one card, down to 40 by 24.
- **Connecting:** pull from a side's handle, or with Arrow from anywhere on a card, onto another card: the edge leaves that side and enters the target's side nearest the pointer, with an arrow at its end. Into the open, it makes a note there, connected, and opens it. Back onto its own card it does nothing.
- **Changing:** a double-click edits a card's Markdown, a frame's label or an arrow's label (Escape or a click outside keeps it), opens a file card (a board in this view, a Markdown file in the viewer beside the Workspace's focused pane, anything else with `open`) or a link card in the browser. Enter does the same for the selected card. `⌫` deletes the selection and the arrows on it, `⌘D` duplicates it 32px down and right with the arrows between its cards. The toolbar's colors and shapes apply to everything selected.
- **Undo and saving:** `⌘Z` and `⇧⌘Z` go through the last 100 changes. 400ms after a change the file is written with `writeTextFile(path, text, expected)`, two-space JSON with `nodes` then `edges`; new nodes and edges get short ids (`n7`, `e3`) and keep the format's usual key order, and every key the view doesn't know stays as it was, in its order, so a board another editor wrote keeps what it wrote. A frame goes first in `nodes`, under the rest.
- **Following the file:** the view watches the board's folder, and reads the file every 5 seconds too. A change from outside (an agent's write) is taken as an undoable change and the camera stays where it is; with a change of yours still waiting, it asks `Keep mine` or `Take the file's`, and nothing else changes until it is answered; until the person moves the camera, it frames the board again. A file that can't be read now keeps the last board and says why; a broken file is drawn again as soon as it parses.
- **Renaming:** the band's title writes the board under the new name's file in the same folder and removes the old one, refusing a name already taken.

## Built from

- **`recipes/canvas.ts`** (`canvas-view`, in `VIEWS` after `workflows-view`): `addView` puts the view after `workflows` with its tile (`shapes`); `modKeys` binds `cmd-d` to `duplicate`, `cmd-a` to `select-all`, `cmd-=` and `cmd-+` to `zoom-in` and `cmd--` to `zoom-out`. `mod.json` is `{ "place": "none", "focusable": true }`.
- **`mods/canvas/`:** `main.js` picks one of four roles by `props.role`: `bar`, `body`, and the popups it opens on itself, `list` and `new`, which take their boards and repositories in their props. The view is one class built from parts: `data.js`, the repositories and the boards; `bar.js`, the band and renaming; `list.js` and `new-popup.js`, the popups; `body.js`, opening a board, following its file, the scene and its layers; `board.js`, the layers (nodes, edges with their arrowheads and labels, the zoom bar and minimap); `pointer.js`, presses, drags, the marquee, resizing, pulled arrows and the shapes a tool draws; `edit.js`, the tools, the edits, the text and label fields, the handles and the toolbars; `keys.js`, the keys and `nextCommand`; `state.js`, `canvas.view`. `logic.js` is pure: the format (`parseCanvas`, `checkCanvas`, `serializeCanvas`), the board's geometry (`sceneOf`, `edgeRoute`, `arrowHead`, `groupMembers`, `nodeAt`), shapes, the edits (`addNode`, `moveNodes`, `resizeNode`, `connect`, `removeItems`, `duplicateItems`, `setColor`, `setShape`), and the list (`boardsOf`, `listGroups`, `newBoardFile`).
- **The board engine** in `lib/canvas/` ([`lib/AGENTS.md`](../../lib/AGENTS.md)), shared with Workflows: the camera, zoom, glide and minimap, pans, drags with guides, the marquee, the selection, undo, saving with conflicts, the grid, painted paths and polygons. `lib/paths.js` and `lib/open-markdown.js` help.
- **`herdr`:** `exec` (`git`, `open`), `pickFiles`, `run` (`layout.select`), `readTextFile`, `writeTextFile`, `watchFolder`, `fs/promises` (`readdir`, `exists`, `mkdir`, `unlink`), `spaces`, `panes`, `focused`, `openOverlay`, `closeOverlay`, `notify`, `theme`, `settings`, `shared` and `setShared` (`canvas.view`), `nextCommand`, `window`, `checking`, `props`, and `localStorage` for the minimap.
- **It runs** `git` in the spaces' folders and `open` for a file or a link card, and reads and writes `.canvas` files there. It reaches no network itself.

## Watch out

- JSON Canvas has one card for text: a rectangle shape is a text node with its text centred, and the view reads the `styleAttributes` keys (`shape`, `border`, `textAlign`) that other editors write. Other shapes in those keys (pill, parallelogram) are drawn as cards.
- The view draws only the nodes within 160px of what shows, and an edge when one of its ends does or its box crosses the view; a 300-node board makes its scene in well under 20 ms.
- `paint_path` fills a polygon, so an ellipse is a 48-sided one. A painted shape is drawn in the board's own pixels: divide pointer positions by `settings().zoom`.
- A file card's path is relative to the repository's root, as JSON Canvas paths are relative to the vault; one outside a repository is relative to the board's folder.
- Only local spaces count: `writeTextFile` and `watchFolder` work here only. A popup starts no git read: its boards come in its props.
- A text field is made once, in `init`, and reused: the body has one `TextareaState` for a card's Markdown and one `InputState` for a label or an address. Herdr's global `cmd-d` and `cmd-a` never reach `on_key_down`, hence `modKeys`.
- There is no free stroke: JSON Canvas has no paths, and a node type of our own would break the file in other editors ([`TODOS.md`](../../TODOS.md) › Canvas).

## Done when

- `bun run apply-layout` installs `nuoh-canvas`, the view after `workflows` and its tile on the rail, `ctrl-cmd-3` with no extra in front; `herdr-app status` lists no errors.
- With no `.canvas` in the spaces' repositories the board shows "No canvases yet"; `New canvas` › `Create` writes `.nuoh/canvas/<name>.canvas` with `{ "nodes": [], "edges": [] }` and shows it.
- A board with a group, a note, an ellipse, a diamond, a file, a link and labelled arrows draws each as above; a file another editor wrote comes back the same after a save.
- Note, Shape (an ellipse after one more `R`), Frame and an arrow pulled from a handle onto another card each write their node or edge to the file within half a second, and `⌘Z` takes the last one back.
- A drag moves a frame with the cards inside it, snapped to 8px; a corner resizes a card.
- An agent's write to the open board shows within a second, the camera where the person left it; with a change of the person's waiting, `Keep mine` and `Take the file's` show.
- "flow.canvas can't be drawn" names the first problem of a file that isn't JSON Canvas.
