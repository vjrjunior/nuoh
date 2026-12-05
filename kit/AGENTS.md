# kit/

`kit.js` is the UI kit every mod in this repo draws with: its tokens (`CONTROL`, `TEXT`, `RADIUS`, `ICON_SIZE`, `CARD_HEADER`, `MENU_ITEM`), its components and the SVG icons in `icons/`. `file-icons.js` gives the file type icons in `file-icons/`, apart from `kit.js` so only the mods that draw them carry their table. Its exports are the list of components, and the gallery, `mods/kit/main.js`, draws every one of them and every icon. The extras' mods draw with it too: an extra has no kit of its own.

## Rules

- Colors come from `theme()` by name, never hex. A component takes the theme as `t` and uses its names (`t.muted`); a translucent color is a theme color plus an alpha byte, as `statusChip` does with `t[status] + "1F"`. The only hex is in `lib/space-colors.js` (the avatars' palette), `file-icons/` (the file type icons, drawn in their own colors with `image()`) and the layout nodes in `recipes/frame.ts` ([`recipes/AGENTS.md`](../recipes/AGENTS.md)).
- Icons are SVG files, never font glyphs. `tests/kit.test.ts` fails on `✓ ● ○ ↗ ▸ ▾ ↻ ← ✕ ■ □` or a lone `"!"` in the kit and the mods it lists, and on any hex in `kit.js`.
- The kit is the code of the design system, the Design system page of the sketch in the main checkout's `docs/sketches/herdr-ui.fig`. Every component a mod draws that the design system has lives here, named after it (Button is `button`, Menu item `menuItem`, the Pane's tile `paneTile`), with the design system's sizes, corners and colors, even when only one mod uses it. Where the two differ, the kit moves to the design system. A mod lays the kit's components out and draws none of its own. A new component also goes in the gallery, `mods/kit/main.js`.
- A dot inside a ring (the active worktree's node, the current step) is the `center-dot` icon in the ring's own box, at the same place and size. A smaller box of its own, or one centered by flex, rounds to other pixels than the ring at a fractional app zoom and sits off its center.
- The canvas parts drawn on the board (`nodeShell`, `nodeField`, `nodeResult`, `historyStrip`, `templateChip`, `nodeButton`, `branchRow`, `nodeCheck`, `agentPicker`, `port`, `edgeBadge`, `nodeHead`, `triggerLine`, `nodeSegment`, `nodeToggle`, `spacePicker`, `groupBox`, `stickyNote`, and the Canvas view's `boardCard`, `fileCard`, `imageCard`, `linkCard` and `edgeLabel`) take the zoom as a last argument, `z`, and scale their sizes, text and icons by it; a port's hit area stops shrinking below 22px so it stays grabbable. The bars, the minimap, the node and selection toolbars, the lock notice and the menus stay at screen size.
- `boardColor` turns a JSON Canvas color into the theme's: `"1"` red is `ansi1`, `"3"` yellow `ansi3`, `"4"` green `ansi2`, `"5"` cyan `ansi6`, `"6"` purple `ansi5`, and `"2"` orange, which has no ANSI slot, the mix of `ansi1` and `ansi3`; a `#rrggbb` color is drawn as written. `shapeLook` gives a painted shape's fill and line from it. `textareaField(state, t, { bare: true })` is a card's text edited in place, in the card's own size, line height and padding. `boardToolbar` is the Canvas view's selection bar (no color and the six, the shape, Duplicate, Delete) and `cornerHandle` its resize grip; `canvasBar` takes its tools as `tools`, and `search: false` and `add: false` drop Search and Add node.
- The sidebar draws with `agentRow` (and its `agentAvatar`), `spaceRow`, `worktreeRow` and `folderBand`, the rail with `railTile`: the design system's Agent row, Space row, Worktree row, Folder band and Rail tile. Their heights are `AGENT_ROW`, `SPACE_ROW`, `WORKTREE_ROW`, `FOLDER_BAND` and `RAIL_TILE`, and `TREE_RAIL` places a worktree's rail and text. They paint their hover themselves; the mod adds the events. A run's worktree line in Workflows is `runWorktree`.
- `button` takes a `variant` (`primary`, `secondary`, `tinted`, `ghost`, `danger`) and a `size` (`sm` 22px, `md` 28px, `lg` 34px); `iconButton` is a `ghost` (`md` 28px, `sm` 22px, `xs` 18px) or `bordered` (34px on `surface`); `chip` takes a `tone` (`blocked`, `working`, `done`, `accent`, or a neutral gray) and a `size` (`sm` 18px, `md` 24px with a dot). `segment` and `segmentGroup` take a `size` too (`md` 28px, `sm` 22px, for a 32px header), and `codeBlock` is a fenced code card whose body is `codeHeight(lines)` tall.

## Importing

- A mod imports the kit as `../../kit/kit.js`, and the file type icons as `../../kit/file-icons.js`, by no other path: the generator refuses another path to a `kit/` module, rewrites the import to `./<name>.js` and copies the module, and the kit modules it imports as `./<name>.js`, into the installed mod. A mod can't have a file named like one of them.
- Icon paths come from `KIT = { name: "kit" }`. The generator prefixes the name, so the icons are read from `mods/nuoh-kit/icons/` and the type icons from `mods/nuoh-kit/file-icons/`, where they are installed once. An extra's mods use these too: an extra has no kit or icons of its own.
- A layout whose mods use the kit must include the `kit` recipe: the generator refuses otherwise. A copy of one of Herdr's mods imports it the same way, through a recipe that patches the import in: the generator handles a repo mod's imports as it reads the mod, and a copy's after the recipes run ([`recipes/AGENTS.md`](../recipes/AGENTS.md#patching-a-copy-of-herdrs-mods)).
- `scripts/test-panel.ts` gives the test panel its own `kit.js` with `KIT` pointed at `nuoh-kit`, so the panel draws its icons only once the layout is applied.

## Icons

- Every name in `ICONS` has a file in `icons/` and every file a name. Each is a 24 by 24 `viewBox` drawn in `currentColor`, with no `<title>`.
- Most are Lucide icons and keep their `@license` comment; their license is `icons/LICENSE-lucide`. `github.svg`, `clickup.svg`, `cursor.svg` and `zed.svg` are brand marks from Simple Icons under CC0, which needs no license file. An icon taken from another source brings its license file into `icons/`.

## File type icons

- `fileIcon(path, { dir, open, light })` returns the path of a file's or folder's type icon, for `image()`, which keeps its colors: a rule for the path's last two parts beats the language a file's path gives, which beats its name, which beats the language its name gives, which beats its longest extension; a light appearance looks in the light tables first ([`mods/files/RECIPE.md`](../mods/files/RECIPE.md)). `menuItem` takes it as `image`, in place of `icon`.
- `icon-rules.js` is the resolver, with `LANGUAGE_RULES` (a path or name pattern and the language it gives). `file-icons/` and `file-icon-table.js` come from `bun run file-icons` ([`scripts/AGENTS.md`](../scripts/AGENTS.md#file-icons-file-iconsts)), which reads the rules for the languages to keep; the SVGs keep their license, `file-icons/LICENSE-material-icon-theme`. Never edit those two by hand.

## Gallery

`nuoh-kit` shows every component and icon: `herdr-app do pane.split --direction right --mod nuoh-kit` opens it beside the focused terminal.
