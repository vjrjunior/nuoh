# Agent actions

What a person does with an agent from its menus. Right-click a terminal that runs Claude Code and pick `Claude session…`: a popup copies the conversation's ID, copies the command that resumes it, or forks it into a new tab in the same folder, keeping the options the Claude started with. Right-click a tab and pick `Review with…`: a popup lists the agents installed, and a click opens a `Review` tab in the same folder where that agent is already asked to review the branch against its base. It reads only Claude's own session files and git, and needs no hooks.

![Agent actions](preview.png)

## What you see

- **The menu item:** `Claude session…` with Herdr's `terminal` icon, after `Open Markdown…` and just above `Close pane` in the right-click menu of a terminal whose program is Claude Code. A terminal running anything else, or a Claude on another machine, doesn't get it.
- **The popup,** 300 x 184px at the pointer on `popover`, 5px padding and 2px gaps: a `CLAUDE SESSION` heading (the kit's `heading`), then three of the kit's `menuItem`s, each with its description in `unknown` at `TEXT.md` under the label, at most 40 characters:
  - **Copy session ID** (`copy`), its line the ID;
  - **Copy resume command** (`terminal`), its line the command from `claude --resume`, cut with `…`;
  - **Fork into new tab** (`git-fork`), its line `In <folder>` (`~` for the home folder, the folder's last parts after `…/` when long), or `No permission prompts, like this one` when the Claude runs with `--dangerously-skip-permissions` or `--permission-mode bypassPermissions`.
- **Dim items:** before the Claude has been sent a message, the resume and the fork are the kit's disabled `menuItem` (label and icon in `dim`, no hover), with `Send it a message first` as their line. A folder no shell can take dims the resume with `Its folder can't be typed in a shell`.
- **Notes,** in `muted` at `TEXT.md`, in place of the items: `Reading the session…`, `Claude isn't running in this terminal anymore.`, `Couldn't find this Claude's session file.` and `Claude on another machine isn't supported yet.`
- **The toast** `Copied` (success, 2 s), with what was copied as its body.
- **The tab's item:** `Review with…` with Herdr's `git-branch` icon, right after `Move to…` and above `Close` in a tab's right-click menu.
- **The review popup,** 300 x 320px at the pointer, built as the session's: a `REVIEW WITH` heading, then a `menuItem` per installed agent, in `knownAgents()`'s order, with its icon from `programs.json` (tinted or in its own colors) and the line `Review <branch> against <base>`, or `Already in this tab` for an agent that runs in one of the tab's panes; it stays in the list. The list scrolls past 288px. Notes: `Reading the branch…`, `Nothing to review against <base>`, `Nothing to review: this tab isn't in a git repository.`, `Nothing to review: no main or master to compare with.`, `Couldn't check the installed agents.` and `No agent is installed.`

## How it behaves

- **Answering from the menu:** a terminal whose agent reports `blocked` opens its menu with `Approve` (`check.svg`) and `Interrupt` (`x.svg`) on top, which run `terminal.send_key` with `enter` and `escape` on the right-clicked terminal, in its own keyboard mode.
- **Opening:** the item opens the popup with the right-clicked `{ terminal, pane }`. The popup takes the keyboard: ↑ ↓ move the selection over the items that can run, wrapping, starting on the first; Enter runs it; Escape closes.
- **The session:** the popup reads the terminal with `hc get <address> --json` and checks that Claude is in front (`claudeInFront`); its `foreground.pid` names `~/.claude/sessions/<pid>.json`, which gives the conversation's `sessionId` and the folder it started in. A transcript under `~/.claude/projects/`, in its own project first, means a message was sent.
- **The options kept** are Move tab's: `OPTIONS` and `LOADS_CODE` in `lib/claude.js` (the model, the permission mode, `--add-dir`, `--settings`, `--mcp-config`, …), with relative paths resolved against the session's folder; the prompt the Claude started with and any other argument are left out.
- **Copy session ID** and **Copy resume command** write to the clipboard (`cd <folder> && claude --resume <id> <options>`, quoted for a shell), post the toast and close.
- **Fork into new tab** runs `tab.new { space, folder, argv: ["claude", "--resume", <id>, "--fork-session", ...options] }` without `--name`, so the fork doesn't take the original's name, and closes. The space is the right-clicked pane's, else the terminal's `herdr.space` label. The new tab shows at once, and the original keeps running.
- **The branch to review** is the one checked out in the tab's folder: its focused terminal's, else its first terminal's, else the space's folder; a detached HEAD goes by its short commit. One `sh` runs git there, on the space's machine: the branch, `HEAD`, the count of `git status --porcelain` lines, and each base that exists among `origin/HEAD` (`git symbolic-ref --short refs/remotes/origin/HEAD`), `origin/main`, `origin/master`, `main` and `master`, with its `merge-base` with `HEAD`.
- **The base** is the first of those whose merge-base isn't `HEAD` itself, so a base at the branch's tip, or ahead of it, is passed over; when none is, the first that exists, and then only uncommitted changes are worth a review. With no commits and no changes there is nothing to review.
- **The agents** are `knownAgents({ on: machine })`'s installed ones with a `run`; the others are left out. A click runs `tab.new { space, folder, argv: agent.run, task, name: "Review" }`, which shows the tab, and closes. The task: `Review the changes on <branch> against <base>: git diff <base>...HEAD, plus the uncommitted changes in git status. Don't change any file. List the problems you find, most severe first, each with its file and line.` The rounds of review stay with the person.

## Built from

- `recipes/agent-actions.ts` copies `mods/agent-actions/` and Herdr's `menu` (`nuoh-menu`, which the Spaces tree, Markdown and Move tab patch too). In the pane case it adds `["Claude session…", "agent-session", { terminal, pane }]` before `Close pane` when `term?.program?.key === "claude"` and the address has no machine; in the tab case `["Review with…", "agent-review", { tab, space }]` before `Close`, so after Move tab's `Move to…`. Before the menu's own `run` it opens them with `openOverlay({ mod: "agent-actions", kind: "popup", width: 300, height: 184 or 320, props: { ...it[2], action: "session" or "review" } })`, and gives them `mods/workspace-chrome/terminal.svg` and `git-branch.svg`.
- `mods/agent-actions/`: `main.js` picks the popup from `props().action`, starts nothing in a check, and marks the popup done in Herdr's `close()`; `session.js` and `review.js` are the popups; `io.js` reads the terminal (`exec("hc", ["get", …])`), the session file (`readTextFile`), the transcript (`findTranscript` over `fs/promises`), the repository (`exec("sh", ["-c", REPO_STATE], { cwd, on })`) and the agents (`knownAgents`); `logic.js` holds the items, the fork's argv, the descriptions, the fork's space, the git script and its parser (`REPO_STATE`, `parseRepoState`), the base (`chooseBase`, `reviewOf`), the task, the rows and the tab's folder. The kit's `menuItem` draws an agent's icon from its `program`. `lib/claude.js` gives `claudeInFront`, `parseSession`, `sessionFile`, `findTranscript`, `keepOptions`, `quote` and `resumeCommand`, shared with Move tab and Comeback; the kit gives `heading` and `menuItem`.
- It runs `hc get`, `sh` and `git` (read only: `rev-parse`, `status`, `symbolic-ref`, `merge-base`), asks the shell which agents are installed (`knownAgents`), reads `~/.claude/sessions/` and `~/.claude/projects/`, calls `tab.new`, `notify` and `closeOverlay`, and never reaches the network.

## Watch out

- `terminals()` has no `foreground`, so the menu shows the item by the terminal's `program.key`; the popup checks again with `hc get`, which does.
- A Claude started with `CLAUDE_CONFIG_DIR` keeps its session files elsewhere, and the popup says it found none. Codex has a session of its own (`codex fork <id>`) that the item doesn't offer.
- The popup's height is fixed when it opens: three items with a line each. A description longer than one line is cut, not wrapped, so the items stay 48px.
- `--fork-session` needs a transcript; before the first message there is nothing to resume or fork, which is why those items are dim.
- The base is read when the popup opens, not fetched: a stale `origin/main` gives a review against what was last fetched.

## Done when

- `herdr-app check` passes on `nuoh-agent-actions`.
- Right-clicking a Claude shows `Claude session…` above `Close pane`; a shell doesn't.
- In a Claude that was sent a message, `Copy session ID` puts the ID on the clipboard with a `Copied` toast, `Copy resume command` a command that resumes it when pasted in a shell, and `Fork into new tab` opens a tab in the same space and folder where the conversation goes on, while the original keeps its own.
- In a Claude that was sent nothing, the resume and the fork are dim and say `Send it a message first`.
- On a tab in a worktree with a commit, `Review with…` lists the installed agents, the one already running there marked `Already in this tab`; a click opens a `Review` tab in that folder where the agent starts on the review of `git diff <base>...HEAD`. On a tab of `main` with nothing changed it says `Nothing to review against origin/main`.
