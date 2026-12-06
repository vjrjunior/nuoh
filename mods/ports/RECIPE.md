# Ports

A panel beside the panes that lists every program on this computer that listens on a TCP port, with the pane that started it. A dev server left running holds its port, and finding the pane it came from used to mean `lsof` and `ps` by hand: here each row says the port, the program, how long it has run, the pane (or `No pane runs it`) and its folder, a click on the row goes to that pane, and Stop ends it with a second click.

![Ports](preview.png)

## What you see

- **The button,** `Ports` with the kit's `radio` icon, in the tab bar's panel group right after Graph, drawn like Files, Changes and Graph as the kit's `segment`: 28px with 8px corners, the icon at 14px in `muted`, on `foreground + "14"` in `foreground` while the panel shows Ports and on `foreground + "0A"` under the pointer; `Ports` in its tooltip, and beside the icon at 12.5px under `Settings › Look › Panel names`.
- **The panel,** in `panel-body` like Files and drawn as every panel is ([`mods/pane-header/RECIPE.md`](../pane-header/RECIPE.md)): the kit's 42px `paneHeader` with a 24px tile holding `radio`, `Ports`, `<n> listening` as a neutral `chip`, `This computer` in `dim`, and 28px ghost `refresh-cw` (`Read the ports again`) and `x` (`Close`, which hides the panel); then the list on `background` with 13px bottom corners, flush to the card's line.
- **A row** per process, 12.5px, with 6px above and below and 5px corners: on its first line the ports (`:5173  :24678`, semibold, up to 150px), the program in `muted` and its age on the right in `dim` 11px (`now`, `5m`, `3h`, `2d`); on the second, 12px, the `terminal` icon and where it runs, `<space> › <pane>` in the foreground (the pane's name, a named tab, a telling title, then the program, as the Agents list names an agent), or `No pane runs it` in `dim`; on the third its working folder in `dim` 11px with `~` for home. Its tooltip is the whole command line.
- **Stop** sits at the row's right: the kit's two-click button (`confirmButton`), 22px, `Stop` with the `square` icon. Armed it reads `Send SIGTERM` on the `blocked` tint, and the row adds a line in `blocked`: `Click again to send SIGTERM to node, pid 4312`. While the signal goes it shows the spinning loader.
- **After a stop** the row may carry a line in `working`: `Still running after SIGTERM` (the button is then `Force stop` with `zap`, armed `Send SIGKILL`), `Still running after SIGKILL`, `It changed since the list was read, so nothing was sent`, or `Couldn't send SIGTERM: <why>`.
- **Empty and failing:** `Nothing listens` (`radio`) when no process listens; `Couldn't read the ports` (`circle-alert`) with `lsof`'s message when the first read fails; a later failure keeps the last list under a `blocked` line `Couldn't read the ports: <why>`. Before the first read: `Reading the ports…`.

## How it behaves

- **Order:** rows that a pane runs come first, then the rest, each group by its lowest port. A process listening on IPv4 and IPv6, or on several addresses, is one row with each port once.
- **One row for processes that share sockets:** a server that forks its workers after it opens its ports (nginx's master and workers) has every process holding the same listening sockets. Processes that hold any of the same sockets are one row, for the one among them whose parent isn't in the group (the master), else the oldest; its row lists all their ports, and Stop signals that process, which ends its workers as it would from a terminal. Two processes on the same port with sockets of their own (`SO_REUSEPORT`) stay two rows.
- **The program's name:** the process name `lsof` gives, except when the terminal that runs the process names it: a process that is the terminal's own or runs in front of it (`foreground.pid` when `terminals()` gives it, else the terminal's process or its direct child) takes the terminal's `program.name`, as Herdr names it (`Claude Code`, `Vite`), unless that program is a shell. A name that is only a version (Claude Code sets its process title to `2.1.337`) gives way to the first word of the command line, without its folder (`claude`).
- **Which pane:** from the listening process it walks up the parent processes, up to 64, until one is the `pid` of a live terminal of this computer in `terminals()`. That terminal's pane in `panes()` is the row's pane; a terminal without a pane (a helper started with `hc run`) gives the pane of the terminal that started it, through `parent`. Launchd, a daemon or another app's process has none: `No pane runs it`.
- **A click** on a row with a pane runs `pane.focus { pane }`, which brings its space and tab. A row without one takes no click.
- **Stop:** the first click arms the button for 4 seconds; a second click within them confirms, and the timeout, a press anywhere else or arming another row disarms it. Confirming reads the process's start time again (`ps -o lstart=`) and sends `kill -TERM` only if the pid still shows the start the list read; otherwise nothing is sent. It then checks every half second, up to 3 seconds: a process gone (or its pid now another's) is done and the list reads again; one still there is offered SIGKILL the same way, with the same check before the signal.
- **Polling:** every 4 seconds, and at once when the panel comes into view, only while the `ports` block shows (the panel open on Ports, in the shown view) and `window().visible` is not false. Hidden, the timer reads nothing. Refresh reads at once; a read asked for during another runs right after it.
- Agents have no status here: a listener an agent started shows under the agent's pane like any other.

## Built from

- `recipes/ports.ts`, in `OWN` right after `git-graph-panel`, copies `mods/ports/` as `nuoh-ports` and puts `{ "id": "ports", "type": "block", "content": { "mod": "ports" } }` last in `panel-body`. In Herdr's `tabs` it adds `.child(panelButton("ports", "Ports", "radio"))` right after Graph's button (a kit icon's name: `nuoh-frame` draws `panelButton` as the kit's `segment`), and turns the per-space restore check `enabled.includes(stored)` into `[...enabled, "ports"].includes(stored)`, so a space that last showed Ports shows it again. `nuoh-cards` closes the panel group after it and makes `panel` a card.
- `logic.js` is pure: the lsof, ps and cwd parsers (each socket known by `lsof`'s device, or its inode where every socket shares a device, as on Linux), `mergeShared` (the processes that hold the same sockets, as one), `programName` and `shownName` (the name a row shows), `ownerOf` (the parent walk, with how many steps it took), `paneOf` and `paneLabel`, `listening` and `shownRows` (the rows and their order), `blockShown` (whether a block is in view: not hidden, and the active child of each stack), `scan(io, terminals, now)` and `signal(io, row, name)` through an `io` with `run` and `sleep`, and `afterSignal` (what the row offers next). `main.js` is the view, with `exec` as the `io`.
- The kit's `confirmButton`, `iconButton`, `emptyState` and `icon`; `lib/agent-title.js`, `lib/paths.js` (`shortFolder`), `lib/time.js` (`shortAgo`).
- `herdr`: `exec`, `terminals`, `panes`, `spaces`, `layout`, `window`, `home`, `run` (`pane.focus`), `checking`, `theme`.
- Programs, each with an 8-second timeout, on this computer only: `lsof -nP -iTCP -sTCP:LISTEN -Fpcdin`, then for the listeners `ps -axo pid=,ppid=,etime=,lstart=`, `lsof -a -p <pids> -d cwd -Fpn` and `ps -o pid=,args= -p <pids>`; for a stop `ps -o lstart= -p <pid>` and `kill -TERM` or `kill -KILL`. It reaches no network and reads no files.

## Watch out

- **This computer only.** Spaces on other machines run their servers there, and their terminals' addresses carry the machine (`vps/t3`): they are left out of the walk, and a port on another machine isn't listed.
- **Only the person's own processes** show their folders and can be stopped: `lsof` lists what it may see, and `kill` on another user's process fails with `Operation not permitted`, which the row says.
- **The start time is `ps`'s `lstart`,** to the second, compared as text. A pid reused within the same second by a new process would pass the check; that is the limit of what `ps` gives.
- **The age comes from `etime`** at the last read and moves only as the list reads again, every 4 seconds while shown.
- A process that ignores SIGTERM and SIGKILL (stuck in the kernel) stays listed with `Still running after SIGKILL`; nothing more is tried.
- **A background server under an agent** (a dev server a Claude started) is two or more steps below the terminal, so it keeps its own process name (`node`), not the agent's; without `foreground` in `terminals()`, a server sent to the background of a shell (`server &`) is the shell's direct child and takes the terminal's program name if that isn't the shell.
- **A merged row's Stop** reaches the workers only through the master: a master that ignores SIGTERM leaves them up until Force stop.
- The panel lists macOS's own listeners too (ControlCenter on 5000 and 7000, `rapportd`), as `No pane runs it`, below the rows in panes.
- `herdr-app check` runs `init` with `checking()` true: no timer starts and nothing is read.

## Done when

- `herdr-app check` passes on `nuoh-ports` and `nuoh-tabs`, and `bun test` passes (`tests/ports.test.ts`, `tests/ports-view.test.ts`, the `ports` block in `tests/recipes.test.ts`, the two-click button in `tests/kit.test.ts`).
- After apply, the tab bar shows `Ports` after Graph; clicking it opens the panel on the list, and clicking it again closes it.
- A dev server started in a pane (`python3 -m http.server 8765`) shows as `:8765` with `<space> › <pane>` and the folder it runs in, within 4 seconds; clicking its row focuses that pane, from another space too.
- Stop shows `Send SIGTERM` and the line naming the pid; a second click ends the server and its row goes. Waiting 4 seconds after the first click puts `Stop` back without sending anything.
- A server that traps SIGTERM (`trap '' TERM`) is offered `Force stop`, which ends it.
- A Claude in a pane that listens on a port reads `Claude Code`, not its version; nginx's master and workers are one row with `:80  :443`, and Stop on it ends them all.
- With the panel closed, or the window hidden, `lsof` runs no more.
