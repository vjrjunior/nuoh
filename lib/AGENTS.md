# lib/

What more than one mod needs and no window shows. Every module is pure (no `herdr` import) except `open-markdown.js`, which runs commands.

| Module | Holds | Used by |
|---|---|---|
| `agent-since.js` | `track` (stamps when each agent's state began, `done` and `idle` as one, forgetting gone agents after 30 days), `settled`, `readChanged`, `loadChanged` and `saveChanged` (the stamps kept in `localStorage`) | Agents list, rail |
| `agent-title.js` | `cleanTitle` (strips the marks an agent puts before its title), `tellingTitle` (turns away a path or `user@host`), `agentTitle` (a pane's name, a named tab, a telling live title, then the program) | Agents list, pane header |
| `checkouts.js` | `parseWorktrees` (`git worktree list --porcelain`, the main checkout first), `checkoutOf` (the checkout a folder is in), `placeOf` (where a space is now) | Spaces tree, Move tab |
| `claude.js` | a Claude Code session: `OPTIONS` worth keeping, `LOADS_CODE` (options that load code), `parseSession` (`~/.claude/sessions/<pid>.json`), `keepOptions`, `quote`, `resumeCommand`, `isShell` | Move tab, Comeback |
| `layout-tree.js` | `findNode`, `sidebarPx`, `isNarrow` (the sidebar under 160px) | Agents list, rail, Spaces tree, top bar |
| `open-markdown.js` | `openMarkdown(file, { pane })`: writes `markdown.request` and runs `nuoh-markdown.show` when the focused tab shows a viewer and no other pane of it is zoomed, else splits a viewer right of the pane | Files, Markdown viewer and picker |
| `paths.js` | `nameOf` (a path's last part), `folderOf`, `shortFolder` and `expandHome` (`~` for the home folder, both ways), `MARKDOWN_FILE` | Files, Markdown viewer, pane header, Spaces tree, Move tab, Comeback, Workflows, the Workflow worker, `claude.js`, `workflow.js`, `scripts/` |
| `time.js` | `shortAgo` ("now", "5m", "3h", "2d") and `longAgo` ("just now", "5m ago") | Agents list, Workflows |
| `urgency.js` | `URGENCY` (blocked, done, working, idle), `RANK`, `mostUrgent` | Agents list, rail, Spaces tree |
| `space-colors.js` | the six avatar colors, `LETTER`, `paint`, `spaceColor`, `avatarLook` | Spaces tree, Agents list, top bar |
| `schedule.js` | a trigger's slots: `checkSchedule`, `nextSlot`, `dueSlots`, `decide` (fire, missed, the next armed slot), `describe`, `slotLabel` | `workflow.js`, the Workflow worker, the Workflows view |
| `workflow.js` | a workflow graph: `checkWorkflow`, `parseWorkflow`, `warnings`, `resolveInputs`; the workflows in a folder (`workflowList`); a webhook's `webhookSecret`; a run's `runStatus` (`STARTING_MS`, `stillStarting`); the `TEMPLATE` regex, the runner's `RUN_LABEL` and the shared `TRIGGERS_KEY`; its key (`isWorkflowKey`, `isRepoKey`, `folderOfKey`, `repoKey`, `runBase`, `parseRunId`); the triggers (`TRIGGERS`, `ENTRIES`, `isTrigger`, `isEntry`) and outputs (`OUTPUTS`, `isOutput`, `commentPath`); `graphOf` (order, loops), `ancestors`, `reach`, `agentRoot`; `fill`, `evaluate`; typed answers (`readAnswer`, `agentMessage`, `retryMessage`); a run's `current`, `readyNodes`, `activeIn`, `loopsTaken`, `takeLoop`, `nodeInputs`, `staleNodes`, `reuseFor`, `scopeOf`, `runSummary` | the workflow runner (`scripts/workflow.ts`), the Workflows view, the Workflow worker |

`space-colors.js` is one of the three places allowed to hold hex colors ([`kit/AGENTS.md`](../kit/AGENTS.md)).

## Importing

- Herdr refuses an import from outside a mod's folder. A mod imports a module as `../../lib/<name>.js`; `installLib` in `scripts/generate-layout.ts` rewrites the import to `./<name>.js` and copies the module, and each module it imports as `./<name>.js`, next to the mod's own files.
- A module imports a sibling only as `./<name>.js`, and nothing from `../`.
- A mod can't have a file named like a module it takes from `lib/`: the generator refuses. A module found nowhere fails with the folders it looked in.
- Only this repo's mods and an extra's get `lib/`; copies of Herdr's mods can't.
- An extra can have its own `lib/`. Its mods take a module from there when it has one and from this repo's otherwise, siblings included; this repo's mods only ever take from this repo's `lib/`.

## Tests

`tests/lib.test.ts` (with `agent-since.js`, `paths.js`, `time.js` and `urgency.js`), `tests/agent-title.test.ts`, `tests/open-markdown.test.ts`, `tests/schedule.test.ts` and `tests/workflow.test.ts` test these modules.
