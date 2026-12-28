# Go to file

Open a file of the repository by typing some of its name, or by clicking its path in a terminal. `cmd-o` opens a popup over the focused pane's repository: the files opened lately show first, a few letters find any other, `:12` at the end goes to a line and Enter opens it. A Cmd-click on `src/app.ts:42:7` in a terminal opens that file in the configured editor, at that line and column.

![Go to file](preview.png)

## What you see

- **The popup,** 560px wide at the top of the window, 40px down, at most 420px tall, on `popover`, 6px in, its parts 6px apart: the kit's search `input` with `Go to a file…`, a 320px list, and a footer in `TEXT.sm` and `dim`: `↵ open`, `↑↓ choose`, `esc close`.
- **A row** is the kit's `menuItem`: the file's type icon, its name, and its folder in the repository on the right. The chosen row is lit.
- **Nothing typed:** the heading `RECENT` and the files opened lately, the last one first.
- **A line of `dim` text** in place of the rows: `Listing the files…`, `Type some of a file's name. The ones you open show here.`, `No file matches`, `Couldn't list the files here` or `No folder to look in`.
- **The Cmd-click** draws nothing of its own: the editor comes forward. An editor that doesn't start gives the toast `Couldn't open <editor>`.

## How it behaves

- **Which repository:** the focused pane's, on the machine its space is on, from its top; outside a repository, the pane's folder, six levels down and at most 20,000 files, without `node_modules`. Ignored files aren't listed.
- **Typing** lists at most 100 files: the ones opened lately that hold every word, then the names that start with the first word, then the names that hold it, then the paths that hold it, then the paths that hold each word's letters in order (`gp main` finds `git-panel/main.js`), the first letter at the start of a word and the others not too far apart. Shorter paths come first.
- **A line:** `app.ts:12` or `app.ts:12:5` finds `app.ts` and opens it there.
- **Keys:** ↑ and ↓ move the choice, around the ends, Enter opens it, Escape closes. A click opens a row.
- **Where it opens:** a Markdown file in the Markdown viewer at the line, a `.canvas` in the Canvas view, a picture or a document in its own app, any other file in the configured editor. Without an editor, or for a file on another machine, it shows in the Files panel at the line, read-only.
- **How the editor takes the line:** `zed` and `subl` get `path:line:column`; `code`, `cursor` and `windsurf` get `-g path:line:column`; any other gets the path alone.
- **Files opened lately** are the ones opened from the popup, the last 30 of each repository on each machine, for the last 50 repositories. A file that is gone isn't listed.
- **The Cmd-click** takes a path to a regular file on this computer when there is an editor. It leaves the rest to the next handler, and to Herdr after it: a folder, a missing file, a path on another machine, Markdown, a board, a picture, a document, and everything when no editor is configured.
- **The palette** has it too, as `Go to file…`.

## Built from

- `mods/go-to-file/`: `main.js` the popup, `logic.js` the files opened lately (`remember`, `recentIn`) and the list (`listFor`), `link.js` the Cmd-click (`handleLink`), and `mod.json` with the popup's place, the palette entry and the link rule (any `file`).
- `lib/find-files.js`: the listing (`ALL_FILES`, `git ls-files` or `find`), the ranking (`matches`) and the line (`readTarget`), shared with the Files filter; `lib/open-file.js`: where a file opens and how the editor takes a line.
- `recipes/go-to-file.ts` installs it as `nuoh-go-to-file`, writes the local config's `editor` over `const EDITOR = null;`, binds `cmd-o` and adds it to the layout's `link_handlers`.
- The kit's `input`, `menuItem` and `heading`, and `kit/file-icons.js`.
- Shared state: `go-to-file.recent`, the files opened lately by machine and repository, and `files.request`, which the Files panel takes.
- It runs `sh`, `git`, `find`, `test`, `open` and the editor. It never reaches the network.

## Watch out

- The list is ranked when the text or the files change, never in `render`. Herdr stops a script that runs too long, and 20,000 paths compared with `localeCompare` are enough: `matches` groups the paths by rank and length and sorts only the groups it shows.
- Herdr makes a link only of a path with a folder: a bare `app.ts:42` isn't one.
- An `.html` file is text, so a Cmd-click on a report opens its source in the editor, not the browser.
- `files.request` carries the pane's folder: the panel takes it once it follows that folder, also when it was closed and starts with it, and drops a request older than 10 s.
- `link.js` passes on what the Markdown viewer and the Canvas view take, so its place among the handlers doesn't matter.

## Done when

- `cmd-o` in a repository opens the popup; some letters list files, Enter opens one in the editor, and the next `cmd-o` shows it under `RECENT`.
- `RECIPE.md:20` opens the viewer at line 20, and `main.js:20` the editor at line 20.
- A Cmd-click on `lib/paths.js:12:3` in a terminal opens the editor at line 12, column 3; one on `lib/` does what Herdr does.
- Without `editor` in the local config, a text file opens in the Files panel at its line.
