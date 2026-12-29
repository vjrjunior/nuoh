# Go to

`cmd-p` goes to any agent, tab or space, and opens on the agent that has waited longest, with what it asks and the end of its screen. It can be approved or interrupted there, without leaving the current tab. It takes the place of Herdr's own picker.

![Go to](preview.png)

## What you see

- **The popup,** 640px wide at the top of the window, 40px down, on `popover`, 6px in, its parts 6px apart: the kit's search `input` with `Go to an agent, tab or space…`, a 300px list, a 168px preview and a footer.
- **The list,** in sections with the kit's `sectionHead`: `NEEDS YOU` (in `blocked`), `DONE`, `WORKING`, `TABS` (those without an agent) and `IDLE`, folded; then `New tab`, `New space` and `New space on <machine>` for each machine that answers. An agent is the kit's `agentRow`: its title, status chip and time, with `space · program` under it. A tab is a 30px row, `space › tab`, with the space's dot.
- **The preview,** on `background`: the agent's question in 13px medium, at most two lines (`Approve Bash: git push`, `Asks you to choose`, `Waits for you`, `Finished`), and the last 8 lines of its screen that say something, in the terminal's font.
- **The footer:** the keys in `dim`, and for an agent that waits, `Interrupt ⌘.` and `Approve ⌘↵`.

## How it behaves

- **It opens** on the blocked agent that has waited longest, else the one finished longest ago, else the tab the person is in.
- **Typing** filters by words in any order over the title, space, tab, program and machine, the idle agents and the actions included. `Nothing matches` when none does.
- **Enter** or a click opens the row: the agent's pane, a peek for a helper without one, the tab, or the new tab or space through [Places](../places/RECIPE.md). From another view of the rail it returns to the Workspace. Enter never answers an agent.
- **`cmd-enter`** or `Approve` presses Enter in the agent's terminal, and **`cmd-.`** or `Interrupt` presses Escape (`ctrl` off macOS). The popup then moves to the next agent that needs the person, and closes after the last.
- **Approve shows** for a permission, or when the agent doesn't say what kind of wait it is. A question with options and a sign-in have only `Interrupt`; Enter goes to the agent to choose.
- **Before a key is sent,** the request and the screen are read again. If either changed, or the screen can't be read, nothing is sent and the footer says so. Times that tick don't count as a change.
- **Up and Down** choose, `ctrl-d` closes the selected row's tab, Escape closes the popup. The list follows the agents as they change, with the selection kept on its row.

## Built from

- `mods/go-to/rows.js`, pure: the sections and the filter (`rowsOf`), the helpers that wait without a pane (`helpersOf`), the selection (`firstKey`, `moveKey`, `keepKey`, `nextToAnswer`) and the rows to draw (`windowOf`).
- `mods/go-to/ask.js`, pure: the request (`requestOf`), its words (`questionOf`), the end of the screen (`tailOf`), when Approve is offered (`canApprove`) and the answer (`answer`), which gets its reads and its key press handed in.
- `mods/go-to/main.js` draws with the kit's `agentRow`, `agentAvatar`, `menuItem`, `sectionHead`, `answerButtons`, `keyHint` and `input`. It runs `hc read` for the preview and `hc keys` for an answer, both of which reach a tab that isn't shown and another machine.
- `lib/waiting.js` orders the agents that wait, shared with the rail's `cmd-shift-j`; `lib/agent-title.js` names the rows.
- `recipes/go-to.ts` puts it in place of `mod.open:picker` and in the palette's entry.

## Watch out

- The popup draws only the rows that show: with dozens of spaces, drawing all of them passes Herdr's render limit. Every row's height is fixed in `rows.js` (`HEIGHT`), so change it with the kit's.
- The screen is read 100 ms after the selection settles, and a late read is dropped: a preview never belongs to another agent.
- An agent's `msg` reaches Herdr only when it is base64 in the report; without one, the preview has its general words.
- `cmd-enter` comes through the field's `submit` event, with `secondary` set.

## Done when

- `bun run apply-layout` installs `nuoh-go-to`, and `herdr-app status` shows no errors.
- `cmd-p` opens on the agent that has waited longest, with its question and screen.
- `cmd-enter` approves a permission in a tab that isn't shown and moves to the next one; `cmd-.` interrupts.
- A question with options shows no Approve, and Enter goes to it.
- Typing part of a tab's name and Enter goes to it; `New space` opens Places.
- Escape closes the popup and the agent still waits.
