# recipes/

A recipe is `{ name, mods, apply }` (`recipe.ts`). `mods` names what it copies: `from: "mods"` or `from: "frame"` for Herdr's shipped mods and screens, `from: "repo"` for a folder of this repo's `mods/` (or an extra's). `apply(context)` edits the copies' files, the layout (a copy of `skeleton.json`), `replacements` and `keys`. `scripts/generate-layout.ts` reads each source once, runs the recipes in order, and installs every copy as `nuoh-<name>`; [`scripts/AGENTS.md`](../scripts/AGENTS.md) covers what apply does next.

## Order

`recipesWith` in `order.ts` runs `OWN`, `rail`, `VIEWS`, the extras, `rail-keys`, `nuoh-frame`, `nuoh-cards`, `nuoh-options`. A new recipe goes in `OWN`, or in `VIEWS` when it adds a view of this repo's to the rail. Each one gets the copies and the tree as the recipes before it left them:

- `OWN` sees the tree of `skeleton.json`: `sidebar` with `sidebar-lists` (`spaces`, `agents`), and `work` with `tabs` and `work-body` (`sheet`, a column holding only `main`, and `panel` with `panel-body`: `files`, `changes`), on Herdr's retained `spaces`, `agents`, `tabs`, `files`, `changes` and `pane` mods. The build never reads Herdr's `layouts/main.json`: Herdr redesigns its own layout from release to release, and the ids nuoh builds on stay here.
- `rail` moves the root's `children`, `divider`, `gap`, `padding` and `resizable` into `workspace`, the first child of the `views` stack, beside the `rail` block. Every id inside keeps its name.
- `VIEWS` (`workflows-view`, `canvas-view`) puts this repo's views after `workspace` in the stack and after its tile on the rail. Its recipes get `repo` and `bun` in the context, for mods that run this repo's scripts.
- The extras find Herdr's blocks inside `workspace`. A view, this repo's or an extra's, goes in with `addView(layout, { id, label, icon, props }, place)` from `rail.ts`: a column of a 46px bar and a body, each the `id` mod with its `role`, in the `views` stack, and its tile (`icon` is a kit icon's name) on the rail, both at `place`: `"last"` (the default), `"first"`, which makes it the first view, or `{ after: "<id>" }`.
- `rail-keys` gives each view `ctrl-cmd-<n>` in the rail's order, bound to `layout.select` on `views`. It fails on a view the stack doesn't have and on more than 9 views.
- `nuoh-frame` (`frame.ts`) wraps `rail` in `rail-column` under a 46px band, opens the sidebar with `space-title`, moves `tabs` into `work-top` beside `machine`, and draws the pane frame's corners and lines. A missing id fails it.
- `nuoh-cards` (`cards.ts`) makes `spaces`, `agents` and every child of `work-body` but `sheet` a card, so a block an extra puts there becomes one too, swaps `agents` for `agent-list`, and gives panes their fill, veil and `pane-header`.
- `nuoh-options` (`options.ts`) names the layout `nuoh` for Settings (root `title`) and declares its options for Settings › Look (root `options`), each an export of `options.ts`: `pane_gaps` sets `sheet` and `main` through Herdr's `set`; the others are read by the mods with `layoutOptions()`. An option's `set` names only ids the tree has once, and the default value has no `set`, so it is the tree as the recipes leave it.

## Names

- Every copy is installed as `nuoh-<name>` (`PREFIX` and `LAYOUT` in `recipe.ts`). In the copies' code the generator rewrites `mod: "<name>"` and `{ name: "<name>" }`, in double quotes, when `<name>` has a copy; in the layout, every `mod` and `terminal_menu`. It refuses a copied mod's name that an `openOverlay` `mod:` or a `mod.open` `name:` writes in single quotes or backticks.
- Code that names a mod keeps the name in such a constant, so commands get the prefix too: `MARKDOWN = { name: "markdown" }` and `` run(`${MARKDOWN.name}.show`) `` in `lib/open-markdown.js` become `nuoh-markdown.show`.
- The prefix stays: without it the copies would take the names of Herdr's own `files`, `menu` and `tabs` in `mods/`, and `palette` in `frame/`.
- `sync` is added by the generator, not a recipe, with its floating block (`finishLayout`). `scripts/test-panel.ts` installs `tools/test-panel` as `nuoh-test-panel` outside apply. `mods/git-graph` is adopted code, copied as `nuoh-git-graph` with its `LICENSE` (the generator copies a repo mod's `LICENSE`); change it only through recipes, as `git-graph-panel` (its icons, and its 15-second re-read only while the `graph` block shows) and `nuoh-cards` do. The one edit inside `mods/git-graph` is `CHECK = false` in `update.js`, which keeps it from asking for new releases.

## Patching a copy of Herdr's mods

- `exact(copy, from, to, expected = 1)` fails unless `from` appears exactly `expected` times across the copy's files; `pattern(copies, regex, to, minimum)` fails under `minimum` matches. A failure names the recipe and installs nothing, so an anchor that a Herdr update changes keeps the old build running.
- Recipes share copies: `tabs` goes through `git-graph-panel`, `ports` (which adds its button after Graph's, since `nuoh-cards` anchors on Herdr's `.when(w?.buttons,`), `move-tab`, the extras, `nuoh-frame` and `nuoh-cards`; `menu` through `spaces-tree`, `markdown`, `move-tab`, `copy-mode` and `agent-actions` (`grep -n 'copies\.' recipes/*.ts`). Anchor on Herdr's own text that no recipe before yours rewrites.
- A new anchor also goes in the fake copy in `tests/herdr-home.ts`. Each recipe that anchors on Herdr's text has a test in `tests/recipes.test.ts`, "a … that changed fails the recipe", that overrides the file and expects `recipe <name>:`; it must still fail on your recipe's own anchor.
- A `from: "repo"` mod gets the kit and `lib/` while the generator reads it, before any recipe runs. A copy of Herdr's mods gets the kit after the recipes: an import of `../../kit/kit.js` (or another kit module) that a recipe patches in is rewritten and the module installed beside the copy, with the rules and errors a repo mod gets ([`kit/AGENTS.md`](../kit/AGENTS.md#importing)), and a copy without one comes out as the recipes left it. Put the import beside the copy's own imports at the top of its file.

## Keys

The `layout:nuoh` section of `keys.json` is rebuilt on every apply, so a key edited there by hand comes back: change it in the recipe. For each `global` key whose action is in `replacements` (`replacements["app.palette"] = "palette"`), the section binds that key to `mod.open:nuoh-palette`. The recipes' `keys` go on top: a string is a mod to open (`keys["cmd-shift-o"] = "markdown"`), `{ mod, command }` a mod's own command, prefixed (`{ mod: "rail", command: "waiting" }` is `nuoh-rail.waiting`), and any other object an app command as written. A copy's `mod.json` `palette` entries that run its own `<name>.<command>` get the prefix too.

A key that Herdr binds globally but a mod needs while it has the keyboard goes in `modKeys`: `modKeys.workflows = { "cmd-d": "duplicate" }` writes a `mod:nuoh-workflows` section with `"cmd-d": "nuoh-workflows.duplicate"`, which wins over `global` only while that mod has the keyboard, and the mod gets `duplicate` from `nextCommand()`. Apply records these sections with the layout's, so they leave `keys.json` with it.

## The layout tree

- A worker that runs without showing (`sync`, `comeback`, the `move-tab` worker, the `workflow-worker`) is a floating block whose mod renders an empty `div()`, added with `addWorker(layout, id, content)` from `rail.ts`. A `hidden: true` block never starts its mod.
- Layout nodes take a theme name or `#rrggbb[aa]`, and a theme name carries no alpha, so `frame.ts` holds the window's gradient and its lines in hex (`#181818`, `#0D0D0D`, `#FFFFFF12`, `#FFC799B3`, `#00000000`). It is the one place besides `lib/space-colors.js` and `kit/file-icons/` where hex is allowed.
- The cards' limits (a node's `radius` doesn't clip its mod; the pane frame has no inset; a pane's `corners` need a square frame without `shadow` on a `main` whose solid `background` is their `outside`, and stop at 13px) are in [`mods/pane-header/RECIPE.md`](../mods/pane-header/RECIPE.md) › Watch out.
- A copy of Herdr's mods can't import `lib/`: when one needs a module's code, the recipe writes the functions in by their source (`${inkOn}`), each self-contained, as `frame.ts` does for `lib/ink.js` in `tabs`. A function's source is Bun's transpiled text, which inlines some constants and not others, so `worktree-links.ts` declares every constant of `lib/worktree-links.js` beside its functions in `worktree`.
- `nuoh-cards` opens the panel group after `+` and closes it at Herdr's `.when(w?.buttons,`, so whatever an extra adds between them lands in the group. `nuoh-frame` rewrites every `.bg(on ? t.selected : t.chrome)`, an extra's button included, and declares `showPanelNames` near the top of `render`: an extra's button in the group shows its name beside its icon while it is true (`.when(showPanelNames, el => el.child("Name"))`), as Files, Changes and Graph do under `Settings › Look › Panel names`.

## Extras

What belongs to one person (their editor, a mod for their team's workflow) stays out of this repo, in `~/.config/vjr-herdr/config.json` (`VJR_HERDR_CONFIG` names another file), read by `scripts/config.ts` on every apply. Without the file the layout is this repo's.

- `editor`, `{ name, argv }`, reaches recipes as `context.editor`; `markdown` and `files` write it into their copies' `EDITOR`.
- `extras` lists folders, each a path or `{ path, options }` (`~` is the home folder). An extra has `recipes/index.ts` exporting `recipes`, its mods in `mods/<name>/` (`from: "repo"` reads them there), and maybe its own `lib/` ([`lib/AGENTS.md`](../lib/AGENTS.md)). Its recipes get its `options` as `context.options`.
- An extra can add comment targets for a workflow's Comment step in `workflows/targets.json`: `{ "<name>": { "label": "Tasks", "icon": "<kit icon>", "argv": ["bun", "scripts/comment.ts", "{{on}}"] } }`. The runner runs the argv in the extra's folder, `bun` as the Bun that runs the workflow and `{{on}}` as what the step comments on, with the comment's text on stdin, for at most 60 s; the last line it prints is the step's result, usually the comment's link. `github` is taken. `workflow paths` lists them for the Workflows view.
- An extra can add templates for New workflow in `workflows/templates/*.json`: whole workflows, listed after this repo's `templates/workflows/` as `<extra folder>/<name>` and marked "extra".
- A recipe name already taken fails the build. An extra that doesn't load stops apply before it installs anything, and the message names the folder. `tests/fixtures/extra` is a minimal one.
