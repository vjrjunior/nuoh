# Changes

Read what changed in a repository, stage it by hunk and commit, and leave notes on lines for the agent that wrote it. A side panel follows the focused pane's repository; `cmd-shift-r` opens the same review wide, side by side, in a tab named `Review`. Notes go to the agent in one message, or to a script that waits for them.

![Changes](preview.png)

## What you see

- **The panel,** top to bottom: the panes' 42px header (`Changes`, the file count, the folder and branch, `Open review` and an `x`); a filter bar with `Uncommitted` and `Branch`, the total `+n −n` and `2 of 7 viewed`; the files; the shown file's diff; the notes' bar when there are notes; the commit box in Uncommitted.
- **The files** come in groups, `Staged` and `Changes`, or `Changes since <base>` in Branch. A row has the status letter, the name and folder, the number of notes, a check when viewed, and `+n −n`.
- **The diff's head,** 36px: the path, `Open the file` and `Viewed`.
- **The diff,** in the terminal's font: added lines on a green tint, removed ones on a red one, the words that changed stronger, the code colored. Each hunk has a heading with its lines, its function and `Stage hunk` or `Unstage hunk`; the lines git left out are a row that opens them.
- **The Review tab** has the files at the left (they fold away) and the diff at the right, with `Split` and `Unified`. Split needs 900px; under that the diff is unified.
- **A note** is a card under its line: `Line 26` or `Lines 3–4`, its text and a bin. A sent one is faded with `Sent`; one whose code is gone sits at the top of the file with `Outdated`.
- **The box a note is written in** is docked under the diff, with `Cancel` and `Save note`.
- **The notes' bar:** the agent's name, which lists the others, `Clear sent`, and `Send 3 notes`. While a script waits it reads `An agent is waiting for your review`, with `Done`.

## How it behaves

- **Which repository:** the panel follows the focused pane, on its space's machine. The Review tab keeps the repository it was opened for, and there is one per repository: opening it again goes to it.
- **Branch** compares the working tree with the merge base of `HEAD` and the branch's base (`origin/HEAD`, `origin/main`, `origin/master`, `main` or `master`). It is for reading and noting: nothing is staged there. With no commits since the base it is off.
- **Staging a hunk** gives that hunk's own patch to `git apply --cached`. If the file changed since it was read, git refuses, nothing is staged, and the diff is read again. New, deleted and binary files are staged whole.
- **Committing** takes what is staged (`Commit staged`), or everything when nothing is (`Commit all`).
- **Viewed** goes to the next file, and the mark goes away when the file's content changes.
- **Writing a note:** click a line, or drag over several. Cmd-Enter saves, Escape closes the box and keeps the draft while the mod runs. A click on a card opens its note again. Notes belong to a repository and branch, show in the panel and the tab, and survive a restart.
- **A note follows its line** by the line's text, then by the lines around it. When neither tells, it is `Outdated`, and it is still sent, with the code it was written on.
- **Sending** is one message with each note's file, line, code and text. It goes to an agent working in the same checkout: the one picked in the list, else the one in the tab the person came from, else the latest used. An agent that waits for an answer isn't written to, since the notes would answer it. A sent note stays until its line changes or `Clear sent`.
- **`bun run review --changes [folder]`**, run by an agent, opens the Review tab when the person is in the agent's tab; from elsewhere the tab opens behind and a toast leads to it. `Done` hands the notes to the script. Closing the tab isn't `Done`.
- **Keys in the Review tab:** `j` and `k` change file, `n` and `p` go to the next and previous hunk, `v` marks viewed, `s` stages the hunk, `u` switches Split and Unified. The palette has `Review changes`.

## Built from

- `mods/changes/`: `main.js` the panel, the tab, the agents' popup and the invisible worker, by `props().role`; `git.js` every read and write; `diff.js` the patch and its rows; `syntax.js` the colors; `diff-view.js` the list that draws them; `logic.js` what is stored; `notes.js` anchors and the message; `send.js` the agents and `hc send`; `waits.js` the scripts waiting; `open.js` the tab; `agent-menu.js` the popup.
- `lib/repo-base.js` (the base), `lib/review.js` (the files a script waits on), `lib/open-file.js`, `lib/agent-title.js`.
- `recipes/changes.ts` installs it as `nuoh-changes` in the `changes` block, writes the local config's `editor`, adds the `changes-worker` block and binds `cmd-shift-r`.
- The kit's `diffLine`, `hunkHead`, `hunkGap`, `noteCard`, `chipButton`, `textareaField`, `segment` and pane header.
- Shared state: `changes.review` (viewed marks and notes, the last 50 branches), `changes.tabs` and `changes.agent`.
- It runs `git` on the space's machine, `hc send`, `kill -0` (is the waiting script alive), `herdr-app do` and the editor. It never reaches the network.

## Watch out

- A virtual list's rows hold no handlers. The list's container takes the press and `spotOf` finds the row from the pointer, the zoom and the scroll, so buttons inside a row are zones measured from its edge.
- Herdr stops a `render` that takes about 50 ms. Rows are arranged outside it, a frame spends at most 12 ms on colors, and a diff shows its first 3,000 lines.
- Code is colored line by line: a comment over several lines is colored only where it starts.
- `hc send --if` knows only `idle` and `working`, so a `done` agent is sent to without it.
- The panel and the tab have different props, so what they share is in shared state, written on a click and never while drawing.
- A script waits only on this computer; the rest works on a space of another machine, read every 10 s.

## Done when

- Editing a file shows it in the panel, and `Stage hunk` on one of two hunks leaves the other under `Changes`.
- `cmd-shift-r` opens the `Review` tab side by side; again, from another tab, it goes back to it.
- A note on a line reaches the agent with its file, line and code, and shows as `Sent`; adding a line above moves it down.
- `bun run review --changes` in a terminal prints the notes after `Done`, or `Review done: no notes.`
