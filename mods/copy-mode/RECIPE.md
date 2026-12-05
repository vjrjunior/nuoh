# Copy mode

Select and copy terminal text without the mouse. Press `ctrl-cmd-c`, or pick `Copy mode` in a terminal's right-click menu, and a thin bar opens under the top band: the keys move Herdr's own selection through the terminal's screen and history, `v` or `V` stretch it, `y` copies it and closes. The program in the terminal never sees the keys.

![Copy mode](preview.png)

## What you see

- **The bar,** a 600 x 40px popup at the window's top, 54px down, on `popover`, 12px in on each side, its items 14px apart and centred: the kit's `chip` in `accent` saying what the keys do now (`Copy` while the selection is one cell, `Select` after `v`, `Lines` after `V`), then one `keyHint` per key group at `TEXT.md` in the terminal's font: `hjkl move`, `w b word`, `0 $ line`, `v V select` in `muted`, `y copy` in `accent`, `/ find` in `muted` and `esc` in `dim`.
- **The selection** is Herdr's own, drawn by the terminal in its selection color: one cell at the program's cursor when the bar opens, then the cell the keys moved to, or the range from where `v` or `V` was pressed. The view follows its moving end into the history.
- **With no terminal focused** the bar says `Focus a terminal first.` in `dim` and lists no keys.
- **A toast** `Copied` (info, 1.5 s) after `y`.

## How it behaves

- **Opening:** the bar takes the terminal from its props (the menu passes the right-clicked one, and focuses it first) or `focused().terminal`, runs `terminal.select { terminal, at: "cursor" }` and takes the keyboard, again 300 ms later in case the popup's opening took it back.
- **Moving:** `h` `j` `k` `l` and the arrows move a cell; `w` and `b` go to the start of the next and the previous word (letters, digits and `_`), across lines; `0` and `$` to the line's first cell and its last one that isn't blank; `u` and `d` 20 rows up and down; `g` and `G` to the history's first row and its last. Rows come from `terminalRows(terminal, row, 1)`, one at a time; a wide character counts two columns, as the terminal's cells do. Each move runs `terminal.select { terminal, at, to, mode }`: `at` and `to` are the same cell until `v` or `V`, then `at` is where it was pressed.
- **Selecting:** `v` anchors a range of cells, `V` a range of whole lines (`mode: "line"`); pressing the same one again drops the anchor and the selection is one cell again.
- **Leaving:** `y` runs `terminal.copy`, posts the toast and closes, keeping the text selected; `/` closes and runs `terminal.search`, Herdr's find bar for that terminal; `Esc` closes. Closing any other way than `y` or `/` runs `terminal.clear_selection` on that terminal.
- **Shift:** GPUI sends shifted letters with `shift` set and shifted symbols as the symbol, so `keyOf` reads `shift` with `g`, `v` and `4` as `G`, `V` and `$`, and takes any other key as it comes.

## Built from

- `mods/copy-mode/`: `main.js` the bar (`View`, `track_focus`, `on_key_down`), `logic.js` the moves (`move`, `selection`, `keyOf`, `lineText`, `lastCol`, `clampTo`) with no imports, and `mod.json`: `{ "place": "none", "title": "Copy mode", "overlay": { "kind": "popup", "at": "top", "offset": 54, "width": 600, "height": 40 } }`, which is how `mod.open` places it.
- `recipes/copy-mode.ts` copies it as `nuoh-copy-mode`, binds `ctrl-cmd-c` to `mod.open:nuoh-copy-mode` in `layout:nuoh`, and adds `["Copy mode", "copy-mode", { terminal }]` to the top of Herdr's terminal menu (`nuoh-menu`), with the `files` icon; picking it runs `pane.focus { terminal }` and `mod.open`.
- The kit's `chip` and `keyHint`.
- `herdr`: `terminalRows`, `terminals()` (`selection.end`), `focused()`, `run` (`terminal.select`, `terminal.copy`, `terminal.search`, `terminal.clear_selection`, `pane.focus`), `notify`, `closeOverlay`, `settings().font`.

## Watch out

- `mod.json`'s `overlay.at` knows only `top`, so the bar opens under the top band, not at the pane's foot, and over the pane header's first row.
- `terminalRows` needs the terminal's view attached: a terminal the window doesn't show gives `null`, and the keys move nothing.
- Rows count from the oldest retained history, so a position stays put while output arrives, unless history is pruned or the window resizes and reflows.
- `terminal.copy` copies the focused terminal's selection: the bar copies the right one only because the menu focuses the terminal before opening it.
- `ctrl-cmd-c` is free in Herdr's `global` keys and in terminals; plain `ctrl-c` stays the program's.

## Done when

- `ctrl-cmd-c` in a shell opens the bar with `Copy`, and the cursor's cell is selected.
- `j` `w` `$` move the selection; `v` then `w` stretches it and the chip says `Select`; `V` then `j` selects two whole lines and it says `Lines`.
- `y` copies what is selected (paste it elsewhere), shows `Copied` and closes, leaving the text selected.
- `Esc` closes and clears the selection; `/` opens Herdr's find bar in that terminal.
- Right-clicking a terminal that isn't focused and picking `Copy mode` selects in that terminal.
