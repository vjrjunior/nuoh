# lib/

What more than one mod needs. Every module is pure (no `herdr` import) and draws nothing, except `open-markdown.js` and `open-canvas.js`, which run commands, and the board engine in `canvas/`.

| Module | Holds | Used by |
|---|---|---|
| `agent-since.js` | `ageOf` (an agent's age: Herdr's `since`, else the stamp), `track` (stamps when each agent's state began, `done` and `idle` as one, forgetting gone agents after 30 days), `settled`, `readChanged`, `loadChanged` and `saveChanged` (the stamps kept in `localStorage`) | Agents list, rail |
| `agent-title.js` | `cleanTitle` (strips the marks an agent puts before its title), `tellingTitle` (turns away a path or `user@host`), `agentTitle` (a pane's name, a named tab, a telling live title, then the program) | Agents list, pane header |
| `checkouts.js` | `parseWorktrees` (`git worktree list --porcelain`, the main checkout first), `checkoutOf` (the checkout a folder is in), `PLACES_KEY` and `readPlaces` (the folders Places keeps in shared `space.places`), `placeOf` (a space's folder: the kept one, else its first terminal's, else Herdr's), `keepPlaces` (keeps the first terminal's folder of each space without one, and the last 100 of closed spaces), `setPlace` | Places, Spaces tree, Move tab, Workflows, Canvas, the runner (`scripts/workflow-io.ts`) |
| `claude.js` | a Claude Code session: `OPTIONS` worth keeping, `LOADS_CODE` (options that load code), the config folder (`CONFIG_VAR`, `claudeFolder`, which is `~/.claude` for `null`; `configFolder`, `configInEnv`, `configInArgv` and `claudeConfig`, which read `CLAUDE_CONFIG_DIR` from a process's environment, else from a terminal's argv, `null` for the default; `findConfig`, which reads the environment through `{ read, exec }`; `withConfig` and `configPrefix`, which carry it into an argv or a typed command), `sessionsFolder`, `sessionFile` and `parseSession` (`<config>/sessions/<pid>.json`), `projectSlug`, `transcriptFile` and `findTranscript` (a session's transcript, in its own project first, then in any; the folder reads come in as `{ exists, readdir }`), `claudeInFront` and `shellInFront` (what runs in front of a terminal, from `hc get`'s `status.app` or a terminal's `app`; with nothing in front, neither, and Move tab's `atShell` counts that as its shell), `keepOptions`, `quote`, `resumeCommand`, `isShell` | Move tab, Comeback, Agent actions |
| `claude-stop.js` | a Claude stopped by its usage limit or a provider error: `lastError` (the transcript's last conversation entry, when it is an API error), `classify` and `resetFrom` (the kind and when it can continue), `clock`, `stopLine` and `stopNotice` (how it reads), `STOPS_KEY` | Comeback, Agents list |
| `ink.js` | `isLight` (whether dark text reads better on a `#rrggbb` color), `mixColor`, `inkOn(background, t)` (the theme with `foreground`, `muted`, `dim` and `hover` turned to read on a program's color, or `t` without one) | pane header; `recipes/frame.ts` writes it into nuoh's copy of `tabs` |
| `machines.js` | `parseMachines` (`hc machine ls --json`, without short-lived machines), `isRebuilt`, `loginCommand`, `stopsOnLogout`, `connectSteps` (forget and add again), `machineNote` and `machineGroups` (this computer, then each other machine, with its spaces and what it needs) | Spaces tree, top bar |
| `move-keys.js` | `MOVE_DRAG` and `MOVE_REQUEST`, the shared keys a tab drag and a move request travel in | Move tab, Spaces tree, `recipes/move-tab.ts` |
| `layout-tree.js` | `findNode`, `sidebarPx`, `isNarrow` (the sidebar under 160px) | Agents list, rail, Spaces tree, top bar |
| `open-markdown.js` | `openMarkdown(file, { pane, line, anchor })`: normalizes the path, writes `markdown.request` and runs `nuoh-markdown.show` when the focused tab shows a viewer and no other pane of it is zoomed, else splits a viewer right of the pane | Files, Markdown viewer and picker, Workflows |
| `open-canvas.js` | `openCanvas(file)`: normalizes the path, writes `canvas.request` and selects the Canvas view, which shows the board and keeps it in its list as recent | Files, the Canvas view's link handler |
| `paths.js` | `nameOf` (a path's last part), `folderOf`, `normalPath` (an absolute path without `.`, `..` or doubled slashes), `shortFolder` and `expandHome` (`~` for the home folder, both ways), `MARKDOWN_FILE`, `CANVAS_FILE` | Files, Markdown viewer, pane header, Spaces tree, Move tab, Comeback, Agent actions, Workflows, the Workflow worker, `claude.js`, `workflow.js`, `scripts/` |
| `time.js` | `shortAgo` ("now", "5m", "3h", "2d") and `longAgo` ("just now", "5m ago") | Agents list, Workflows |
| `urgency.js` | `URGENCY` (blocked, done, working, idle), `RANK`, `mostUrgent` | Agents list, rail, Spaces tree |
| `space-colors.js` | the six avatar colors, `LETTER`, `paint`, `spaceColor`, `avatarLook` | Spaces tree, Agents list, top bar, Workflows |
| `schedule.js` | a trigger's slots: `checkSchedule`, `nextSlot`, `dueSlots`, `decide` (fire, missed, the next armed slot), `describe`, `slotLabel` | `workflow-check.js`, the Workflow worker, the Workflows view |
| `workflow.js` | a workflow's model, pure: the format (`KINDS`, `TRIGGERS`, `OUTPUTS`), its names and keys, the graph (`graphOf`), conditions and templates (`evaluate`, `TEMPLATE`, `fill`), what a step gives and takes, an agent's message and answer (`agentMessage`, `readAnswer`), the folder's list (`workflowList`) and `webhookSecret`; its exports name the rest | the runner (`scripts/workflow*.ts`), the Workflows view, the Workflow worker, `workflow-check.js`, `workflow-run.js` |
| `workflow-check.js` | the format's checks: `checkWorkflow` (with `ALLOWED`, each kind's fields), `parseWorkflow`, `refProblem` and `warnings` | the runner, the Workflows view, the Workflow worker |
| `workflow-run.js` | a run's state, pure: its records (`latest`, `current`, `epochOf`), what its templates read (`scopeOf`), the steps ready (`readyNodes`, `activeIn`), the loops' passes (`loopsTaken`, `loopsExhausted`, `takeLoop`), a step's inputs (`nodeInputs`), the results that stay fresh (`staleNodes`, `reuseFor`), what waits (`waitingAt`) and how a run reads (`runSummary`, `runStatus`, `FINAL`) | the runner, the Workflows view |

## The board engine: `canvas/`

What the Workflows view and the Canvas view share to draw and change a board: `geometry.js` and `history.js` are pure; `paint.js` draws with `gpui-kit`, and the three mixins read `herdr`.

| Module | Holds |
|---|---|
| `geometry.js` | the camera (`toScreen`, `toWorld`, `zoomAt` between `ZOOM.min` and `ZOOM.max`, `fit` with `FIT_MARGIN`, `centerBox`), where a menu fits (`menuSpot`), connections as segments (`screenSegments`, `samples`, `distanceTo`, `midpoint`, `nearestRoute` within `EDGE_HIT`), the marquee (`rectOf`, `touching`), `boxAround`, the alignment guides (`guides` within `GUIDE_PX`), the glide (`ease`, `lerpCamera`), the dot grid (`gridLines` on `GRID`), the minimap (`minimapOf`, `fromMinimap`, `MAP`), and what the view shows (`visibleRect`, `overlapping`) |
| `history.js` | the undo stack: `history`, `record` (one step per `key`, so typing in one field is one step), `undo` and `redo`, the last `HISTORY` |
| `paint.js` | `paintPaths` (segments grouped by look, painted with `window.paint_path`; the `running` group pulses), `paintPolygons` (closed polygons in one fill or line), `gridLayer` and `overLayer` (the marquee and the guides, with ids under a prefix) |
| `camera.js` | `withCamera`: `initCamera(mapKey)`, the camera per document, `local` (window pixels to the board's), wheel, pinch, `zoomBy`, `fitView`, `glideTo` and `shownCamera` (280 ms), the minimap toggle kept in `localStorage`, `setTool`, and `animate`, which redraws every `frameMs()` only while something moves |
| `pointer.js` | `withPointer`: `select` and `selected` (`sel = { node, edge, nodes, notes }`), pans (`pressPan`, `startPan`, `movePan`), the marquee (`startMarquee`, `moveMarquee`), drags that start after `MOVE_PX` and snap to the guides (`startDrag`, `moveDrag`, `dragging`). The view orders them in its own `moved` and answers `marqueeHits(rect, scene)` and `dragBoxes(scene)` |
| `document.js` | `newDoc` and `withDocument`: the open file as `doc.model`, `commit` (one undo step, saved `SAVE_MS` later with `writeTextFile(path, text, base)`), `save`, a change from outside taken as an undoable change or held as `doc.conflict` while one of yours waits (`takeText`, `keepMine`, `takeFile`), `undo` and `redo`. The view answers `textOf`, `modelOf`, `placed`, `pathOf` and `fileLabel`, and may answer `refuses`, `afterChange`, `outsideTaken`, `wrote` and `pruneSelection` |

The mixins take `this.lastScene` as the view's last scene, with `name`, `box`, `camera` and `places`.

`space-colors.js` is one of the three places allowed to hold hex colors ([`kit/AGENTS.md`](../kit/AGENTS.md)).

## Importing

- Herdr refuses an import from outside a mod's folder. A mod imports a module as `../../lib/<name>.js`; `installLib` in `scripts/generate-layout.ts` rewrites the import to `./<name>.js` and copies the module, and each module it imports as `./<name>.js`, next to the mod's own files. A module in a folder, `../../lib/canvas/<name>.js`, is installed as `canvas-<name>.js`, and its siblings with it.
- A module imports a sibling only as `./<name>.js`, and nothing from `../`: the modules in `canvas/` import only each other.
- A mod can't have a file named like a module it takes from `lib/`: the generator refuses. A module found nowhere fails with the folders it looked in.
- Only this repo's mods and an extra's get `lib/`; copies of Herdr's mods can't.
- An extra can have its own `lib/`. Its mods take a module from there when it has one and from this repo's otherwise, siblings included; this repo's mods only ever take from this repo's `lib/`.

## Tests

`tests/lib.test.ts` (with `agent-since.js`, `checkouts.js`, `claude.js`, `ink.js`, `machines.js`, `paths.js`, `time.js` and `urgency.js`), `tests/agent-title.test.ts`, `tests/claude-stop.test.ts`, `tests/open-markdown.test.ts`, `tests/open-canvas.test.ts`, `tests/schedule.test.ts`, `tests/workflow.test.ts` (with `workflow-check.js` and `workflow-run.js`) and `tests/canvas-engine.test.ts` (with `canvas/geometry.js`) test these modules; `canvas/history.js` is tested in `tests/workflows-editor.test.ts`, and the mixins through the Workflows and Canvas views' tests.
